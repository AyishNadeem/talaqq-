import { useCallback, useEffect, useRef, useState } from 'react';
import type { TilawaSession } from '@tilawa/core';
import type { Microphone, Tilawa } from '@tilawa/core/web';
import { describeTilawaError } from '../data/catalog';
import { alignSpokenToTarget, type TargetWord } from './arabicMatcher';
import type { TilawaIssue } from '../types/hifz';

export type VoiceEngine = 'browser' | 'tilawa';

export type VoiceCheckStatus =
  | 'idle'
  | 'loading-model'
  | 'listening'
  | 'stopping'
  | 'done'
  | 'error';

export interface ActiveLocation {
  surah: number;
  ayah: number;
  wordIndex: number; // 0-based
}

export interface StartVoiceCheckOptions {
  targetWords?: TargetWord[];
  onIssueConfirmed?: (issue: TilawaIssue) => void;
}

// TypeScript interfaces for Web Speech API
interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}
interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternative;
}
interface SpeechRecognitionResultList {
  length: number;
  [index: number]: SpeechRecognitionResult;
}
interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}
interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}
interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isBrowserSpeechSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

const ENGINE_STORAGE_KEY = 'hifzflow.voiceEngine';

function loadSavedEngine(): VoiceEngine {
  try {
    const saved = window.localStorage.getItem(ENGINE_STORAGE_KEY);
    if (saved === 'tilawa' || saved === 'browser') return saved;
  } catch {
    // Ignore storage errors
  }
  return isBrowserSpeechSupported() ? 'browser' : 'tilawa';
}

// Match installed onnxruntime-web version on jsDelivr (avoids 404 on tilawa.dev/v6/runtime/ort/1.31.1/)
const ORT_WASM_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';

let sharedTilawaPromise: Promise<Tilawa> | null = null;
let sharedTilawaInstance: Tilawa | null = null;
let sharedPreloading = false;

export function useVoiceCheck() {
  const [engine, setEngineState] = useState<VoiceEngine>(loadSavedEngine);
  const [status, setStatus] = useState<VoiceCheckStatus>('idle');
  const [isPreloading, setIsPreloading] = useState<boolean>(sharedPreloading);
  const [isReady, setIsReady] = useState<boolean>(
    loadSavedEngine() === 'browser' ? isBrowserSpeechSupported() : Boolean(sharedTilawaInstance)
  );
  const [loadLabel, setLoadLabel] = useState('');
  const [loadPct, setLoadPct] = useState(sharedTilawaInstance ? 100 : 0);
  const [levelPct, setLevelPct] = useState(0);
  const [trackerState, setTrackerState] = useState<string>('acquiring');
  const [activeLocation, setActiveLocation] = useState<ActiveLocation | null>(null);
  const [reachedByAyah, setReachedByAyah] = useState<Record<number, number>>({});
  const [issues, setIssues] = useState<TilawaIssue[]>([]);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const browserSupported = isBrowserSpeechSupported();

  // Tilawa refs
  const micRef = useRef<Microphone | null>(null);
  const sessionRef = useRef<TilawaSession | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);

  // Browser SpeechRecognition + AudioContext level meter refs
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const wantListeningRef = useRef(false);
  const finalTranscriptRef = useRef('');
  const latestTranscriptRef = useRef('');
  const activeRunRef = useRef<{
    surah: number;
    fromAyah: number;
    toAyah: number;
    targetWords: TargetWord[];
    onIssueConfirmed?: (issue: TilawaIssue) => void;
  } | null>(null);

  const mountedRef = useRef(true);
  const reportedIssueIdsRef = useRef<Set<string>>(new Set());

  const setEngine = useCallback((next: VoiceEngine) => {
    setEngineState(next);
    try {
      window.localStorage.setItem(ENGINE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    setErrorMessage(null);
    if (next === 'browser') {
      setIsReady(isBrowserSpeechSupported());
    } else {
      setIsReady(Boolean(sharedTilawaInstance));
    }
  }, []);

  const stopLevelMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (mountedRef.current) setLevelPct(0);
  }, []);

  const startLevelMeter = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!wantListeningRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!wantListeningRef.current || !mountedRef.current) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        const pct = Math.min(100, Math.round(rms * 320));
        setLevelPct(pct);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // SpeechRecognition can still run even if level meter stream is denied/unavailable
    }
  }, []);

  const cleanupTilawaRefs = useCallback(() => {
    if (unsubRef.current) {
      unsubRef.current();
      unsubRef.current = null;
    }
    micRef.current = null;
    sessionRef.current = null;
  }, []);

  const ensureTilawa = useCallback(async (showLoadingState: boolean): Promise<Tilawa> => {
    if (sharedTilawaInstance) {
      if (mountedRef.current) {
        setIsReady(true);
        setIsPreloading(false);
        setLoadPct(100);
      }
      return sharedTilawaInstance;
    }

    const tilawaMod = await import('@tilawa/core/web');

    if (!sharedTilawaPromise) {
      sharedPreloading = true;
      if (mountedRef.current) {
        setIsPreloading(true);
        if (showLoadingState) {
          setStatus('loading-model');
          setLoadLabel('Downloading offline Tajweed model…');
          setLoadPct(5);
        }
      }

      sharedTilawaPromise = tilawaMod.createTilawa({
        telemetry: false,
        wasmPaths: ORT_WASM_CDN,
        threads: 1,
        onProgress: (p) => {
          const pct =
            p.total > 0 ? Math.min(100, Math.round((p.loaded / p.total) * 100)) : 20;
          if (!mountedRef.current) return;
          setLoadPct(pct);
          if (p.fromCache) {
            setLoadLabel('Loading cached voice model…');
          } else if (p.stage === 'reference') {
            setLoadLabel('Loading Qur’an reference…');
          } else if (p.stage === 'warmup') {
            setLoadLabel('Warming up voice engine…');
          } else {
            setLoadLabel(`Downloading voice model… ${pct}%`);
          }
        },
      });
    } else if (showLoadingState && mountedRef.current) {
      setStatus('loading-model');
      setLoadLabel('Finishing voice model setup…');
    }

    try {
      const instance = await sharedTilawaPromise;
      sharedTilawaInstance = instance;
      sharedPreloading = false;
      if (mountedRef.current) {
        setIsReady(true);
        setIsPreloading(false);
        setLoadPct(100);
        setLoadLabel('Offline Tajweed model ready');
      }
      return instance;
    } catch (err) {
      sharedTilawaPromise = null;
      sharedPreloading = false;
      if (mountedRef.current) {
        setIsPreloading(false);
      }
      throw err;
    }
  }, []);

  // Only preload Tilawa when the user explicitly selects the Tilawa engine
  const preload = useCallback(() => {
    if (engine === 'browser') {
      setIsReady(isBrowserSpeechSupported());
      return;
    }
    if (sharedTilawaInstance || sharedTilawaPromise) {
      if (sharedTilawaInstance) setIsReady(true);
      return;
    }
    ensureTilawa(false).catch(() => undefined);
  }, [engine, ensureTilawa]);

  const finalizeBrowserIssues = useCallback(() => {
    const run = activeRunRef.current;
    if (!run || run.targetWords.length === 0) return;
    const spoken = latestTranscriptRef.current.trim();
    if (!spoken) return;

    const aligned = alignSpokenToTarget(spoken, run.targetWords);
    const builtIssues: TilawaIssue[] = [];

    for (const skippedIdx of aligned.skippedTargetIndices) {
      const tw = run.targetWords[skippedIdx];
      const id = `browser-skip-${run.surah}-${tw.ayah}-${tw.wordIndex}`;
      const issue: TilawaIssue = {
        id,
        surah: run.surah,
        ayah: tw.ayah,
        wordIndex: tw.wordIndex,
        errorClass: 'omitted_word',
        title: 'Missed or unclear word',
        tip: 'Pause and pronounce this word clearly from memory, then recite the verse again.',
        kind: 'memorization',
        state: 'confirmed',
      };
      builtIssues.push(issue);
      if (!reportedIssueIdsRef.current.has(id)) {
        reportedIssueIdsRef.current.add(id);
        run.onIssueConfirmed?.(issue);
      }
    }

    if (mountedRef.current) {
      setIssues(builtIssues);
      setReachedByAyah(aligned.reachedByAyah);
    }
  }, []);

  const stopCheck = useCallback(async () => {
    wantListeningRef.current = false;
    stopLevelMeter();

    const rec = recognitionRef.current;
    if (rec) {
      recognitionRef.current = null;
      setStatus('stopping');
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
      finalizeBrowserIssues();
      if (mountedRef.current) {
        setStatus('done');
      }
      return;
    }

    const mic = micRef.current;
    const session = sessionRef.current;
    if (!mic && !session) {
      setStatus((prev) => (prev === 'listening' ? 'done' : prev));
      return;
    }
    setStatus('stopping');
    try {
      if (mic) await mic.stop();
      else if (session) await session.end();
    } catch {
      // Ignore teardown errors
    } finally {
      cleanupTilawaRefs();
      if (mountedRef.current) setStatus('done');
    }
  }, [cleanupTilawaRefs, finalizeBrowserIssues, stopLevelMeter]);

  const resetCheck = useCallback(() => {
    wantListeningRef.current = false;
    stopLevelMeter();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      recognitionRef.current = null;
    }
    setStatus('idle');
    setLevelPct(0);
    setTrackerState('acquiring');
    setActiveLocation(null);
    setReachedByAyah({});
    setIssues([]);
    setLiveTranscript('');
    setErrorMessage(null);
    finalTranscriptRef.current = '';
    latestTranscriptRef.current = '';
    reportedIssueIdsRef.current.clear();
  }, [stopLevelMeter]);

  const startBrowserCheck = useCallback(
    (
      surah: number,
      fromAyah: number,
      toAyah: number,
      options?: StartVoiceCheckOptions
    ) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setStatus('error');
        setErrorMessage(
          'Live Arabic speech recognition is not supported in this browser. Try Chrome, Edge, or Safari, or switch to the Offline Tajweed engine.'
        );
        return;
      }

      const targetWords = options?.targetWords ?? [];
      activeRunRef.current = {
        surah,
        fromAyah,
        toAyah,
        targetWords,
        onIssueConfirmed: options?.onIssueConfirmed,
      };
      finalTranscriptRef.current = '';
      latestTranscriptRef.current = '';
      wantListeningRef.current = true;
      setLiveTranscript('');
      setStatus('listening');
      setTrackerState('acquiring');

      const rec = new Ctor();
      rec.lang = 'ar-SA';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 2;

      rec.onresult = (event) => {
        if (!mountedRef.current) return;
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalTranscriptRef.current += ` ${text}`;
          } else {
            interim += ` ${text}`;
          }
        }
        const combined = `${finalTranscriptRef.current} ${interim}`.replace(/\s+/g, ' ').trim();
        latestTranscriptRef.current = combined;
        setLiveTranscript(combined);

        if (targetWords.length > 0 && combined) {
          const aligned = alignSpokenToTarget(combined, targetWords);
          if (aligned.activeTargetIndex !== null) {
            const active = targetWords[aligned.activeTargetIndex];
            setTrackerState('locked');
            setActiveLocation({
              surah,
              ayah: active.ayah,
              wordIndex: active.wordIndex,
            });
            setReachedByAyah(aligned.reachedByAyah);

            // Surface live skipped-word flags while reciting
            const liveSkipped: TilawaIssue[] = aligned.skippedTargetIndices.map((idx) => {
              const tw = targetWords[idx];
              return {
                id: `browser-skip-${surah}-${tw.ayah}-${tw.wordIndex}`,
                surah,
                ayah: tw.ayah,
                wordIndex: tw.wordIndex,
                errorClass: 'omitted_word',
                title: 'Missed or unclear word',
                tip: 'Pause and pronounce this word clearly from memory.',
                kind: 'memorization',
                state: 'due',
              };
            });
            setIssues(liveSkipped);
          }
        }
      };

      rec.onerror = (event) => {
        if (!mountedRef.current) return;
        if (event.error === 'no-speech' || event.error === 'aborted') {
          return;
        }
        wantListeningRef.current = false;
        stopLevelMeter();
        recognitionRef.current = null;
        setStatus('error');
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setErrorMessage('Microphone access was blocked. Allow microphone permission in your browser and try again.');
        } else if (event.error === 'network') {
          setErrorMessage('Speech service could not be reached. Check your connection or switch to Offline Tajweed.');
        } else {
          setErrorMessage('Voice check stopped unexpectedly. Tap Start Mic Check to try again.');
        }
      };

      rec.onend = () => {
        if (!mountedRef.current) return;
        if (wantListeningRef.current) {
          // Some browsers auto-stop SpeechRecognition after a pause — restart seamlessly
          try {
            rec.start();
            return;
          } catch {
            // Fall through to finalize
          }
        }
        stopLevelMeter();
        recognitionRef.current = null;
        finalizeBrowserIssues();
        setStatus((prev) => (prev === 'error' ? 'error' : 'done'));
      };

      recognitionRef.current = rec;
      try {
        rec.start();
        startLevelMeter();
      } catch {
        wantListeningRef.current = false;
        recognitionRef.current = null;
        setStatus('error');
        setErrorMessage('Could not start the microphone. Please check permissions and try again.');
      }
    },
    [finalizeBrowserIssues, startLevelMeter, stopLevelMeter]
  );

  const startTilawaCheck = useCallback(
    async (
      surah: number,
      fromAyah: number,
      toAyah: number,
      options?: StartVoiceCheckOptions
    ) => {
      let tilawaMod: typeof import('@tilawa/core/web');
      try {
        tilawaMod = await import('@tilawa/core/web');
      } catch {
        setStatus('error');
        setErrorMessage('Could not load the Tilawa voice module in this browser.');
        return;
      }

      let prepared: ReturnType<typeof tilawaMod.prepareMicrophone> | null = null;
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('Microphone access is not available in this browser.');
        }
        prepared = tilawaMod.prepareMicrophone();
      } catch (err) {
        setStatus('error');
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Please allow microphone access and try again.'
        );
        return;
      }

      try {
        const tilawa = await ensureTilawa(true);
        const session = tilawa.startMemorization(
          { surah, fromAyah, toAyah },
          { pronunciation: true }
        );
        sessionRef.current = session;

        unsubRef.current = session.subscribe((event) => {
          if (!mountedRef.current) return;

          if (event.type === 'position') {
            setTrackerState(event.state);
            const top = event.observed[0];
            if (
              top &&
              top.word.surah === surah &&
              top.word.ayah >= fromAyah &&
              top.word.ayah <= toAyah
            ) {
              const wordIdx = Math.max(0, top.word.word - 1);
              setActiveLocation({
                surah: top.word.surah,
                ayah: top.word.ayah,
                wordIndex: wordIdx,
              });
              setReachedByAyah((prev) => {
                const currentMax = prev[top.word.ayah] ?? -1;
                if (wordIdx <= currentMax) return prev;
                return { ...prev, [top.word.ayah]: wordIdx };
              });
            }
          } else if (event.type === 'checker') {
            if (
              event.location.surah !== surah ||
              event.location.ayah < fromAyah ||
              event.location.ayah > toAyah
            ) {
              return;
            }
            const info = describeTilawaError(event.errorClass);
            const wordIndex = Math.max(0, event.location.word - 1);

            if (event.state === 'confirmed' || (event.state === 'suspected' && event.due)) {
              const nextItem: TilawaIssue = {
                id: event.id,
                surah: event.location.surah,
                ayah: event.location.ayah,
                wordIndex,
                errorClass: event.errorClass,
                title: info.title,
                tip: info.tip,
                kind: info.kind,
                state: event.state === 'confirmed' ? 'confirmed' : 'due',
                maddNote: event.madd
                  ? `Held ${event.madd.held.toFixed(1)} counts (expected ${event.madd.expected.min}–${event.madd.expected.max})`
                  : undefined,
              };
              setIssues((prev) => {
                const idx = prev.findIndex((item) => item.id === event.id);
                if (idx >= 0) {
                  const copy = [...prev];
                  copy[idx] = nextItem;
                  return copy;
                }
                return [...prev, nextItem];
              });

              if (
                event.state === 'confirmed' &&
                !reportedIssueIdsRef.current.has(event.id)
              ) {
                reportedIssueIdsRef.current.add(event.id);
                options?.onIssueConfirmed?.(nextItem);
              }
            } else if (event.state === 'resolved' || event.state === 'uncertain') {
              setIssues((prev) => prev.filter((item) => item.id !== event.id));
            }
          }
        });

        setStatus('listening');
        const mic = await tilawa.listen(session, {
          prepared,
          onLevel: (db) => {
            if (!mountedRef.current) return;
            const normalized = Math.max(0, Math.min(100, Math.round(((db + 58) / 52) * 100)));
            setLevelPct(normalized);
          },
          onError: () => {
            if (mountedRef.current) {
              setErrorMessage('Recitation check stopped unexpectedly. Please try again.');
            }
          },
        });
        micRef.current = mic;
      } catch (err) {
        prepared?.release();
        cleanupTilawaRefs();
        setStatus('error');
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not start the Tilawa microphone check.';
        setErrorMessage(
          /fetch|network|cors|wasm/i.test(msg)
            ? 'Could not load the Offline Tajweed model right now. Switch back to Browser Arabic Voice above for instant checking.'
            : msg
        );
      }
    },
    [cleanupTilawaRefs, ensureTilawa]
  );

  const startCheck = useCallback(
    async (
      surah: number,
      fromAyah: number,
      toAyah: number = fromAyah,
      options?: StartVoiceCheckOptions
    ) => {
      setErrorMessage(null);
      setIssues([]);
      setLiveTranscript('');
      setActiveLocation(null);
      setReachedByAyah({});
      setTrackerState('acquiring');
      setLevelPct(0);
      reportedIssueIdsRef.current.clear();

      if (engine === 'browser') {
        startBrowserCheck(surah, fromAyah, toAyah, options);
      } else {
        await startTilawaCheck(surah, fromAyah, toAyah, options);
      }
    },
    [engine, startBrowserCheck, startTilawaCheck]
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      wantListeningRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => undefined);
      }
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      if (micRef.current) {
        micRef.current.stop().catch(() => undefined);
      }
      if (unsubRef.current) {
        unsubRef.current();
      }
    };
  }, []);

  const activeWordIndex = activeLocation ? activeLocation.wordIndex : null;
  const reachedWordIndex = activeLocation
    ? (reachedByAyah[activeLocation.ayah] ?? -1)
    : Object.values(reachedByAyah)[0] ?? -1;

  return {
    engine,
    setEngine,
    browserSupported,
    status,
    isPreloading,
    isReady,
    loadLabel,
    loadPct,
    levelPct,
    trackerState,
    activeLocation,
    reachedByAyah,
    activeWordIndex,
    reachedWordIndex,
    issues,
    liveTranscript,
    errorMessage,
    preload,
    startCheck,
    stopCheck,
    resetCheck,
  };
}
