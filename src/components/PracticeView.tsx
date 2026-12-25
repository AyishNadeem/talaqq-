import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  ListChecks,
  Mic,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LOOP_OPTIONS, RECITERS, SPEED_OPTIONS } from '../data/catalog';
import { getFirstLetterHint } from '../lib/arabicWords';
import { formatNextReviewLabel } from '../lib/srs';
import {
  getWordRuleGroups,
  parseTajweedWords,
  TAJWEED_RULE_MAP,
} from '../lib/tajweed';
import { useVoiceCheck } from '../lib/useVoiceCheck';
import type {
  FullCheckTarget,
  LessonNode,
  LoopOption,
  RecallGrade,
  RecallMode,
  ReviewRecord,
  SurahBundle,
  SurahMeta,
  TajweedRuleGroup,
  WeakWordRecord,
} from '../types/hifz';

interface PracticeViewProps {
  surahs: SurahMeta[];
  bundle: SurahBundle | null;
  loading: boolean;
  error: string | null;
  activeAyah: number;
  activeLesson: LessonNode | null;
  reciterId: string;
  recallMode: RecallMode;
  verseRecord?: ReviewRecord;
  isReviewSession: boolean;
  dueRemaining: number;
  lessonCompleteInfo: { title: string; xpEarned: number } | null;
  isPinned: boolean;
  weakWords: WeakWordRecord[];
  onTogglePin: (surahNumber: number) => void;
  onRecordWeakWord: (params: {
    surahNumber: number;
    ayahNumber: number;
    surahEnglishName: string;
    wordIndex: number;
    arabicWord: string;
    errorType: string;
  }) => void;
  onStartFullCheck: (target: FullCheckTarget) => void;
  onBackToPath: () => void;
  onSelectVerse: (surahNumber: number, ayahNumber: number) => void;
  onChangeReciter: (reciterId: string) => void;
  onChangeRecallMode: (mode: RecallMode) => void;
  onGradeVerse: (grade: RecallGrade, bonusXp?: number) => void;
  onExitReviewSession: () => void;
  onRetry: () => void;
}

const STEPS: Array<{
  step: 1 | 2 | 3;
  title: string;
  instruction: string;
  mode: RecallMode;
}> = [
  {
    step: 1,
    title: 'Listen',
    instruction: 'Listen along and notice the colored Tajweed marks.',
    mode: 'read',
  },
  {
    step: 2,
    title: 'Practice',
    instruction: 'Recite from memory. Tap any gray word if you need a peek.',
    mode: 'hidden',
  },
  {
    step: 3,
    title: 'Recite',
    instruction: 'Use the microphone for live Tilawa checking, or grade yourself.',
    mode: 'blank',
  },
];

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getStepNumber(mode: RecallMode): 1 | 2 | 3 {
  if (mode === 'read') return 1;
  if (mode === 'blank') return 3;
  return 2;
}

export function PracticeView({
  surahs,
  bundle,
  loading,
  error,
  activeAyah,
  activeLesson,
  reciterId,
  recallMode,
  verseRecord,
  isReviewSession,
  dueRemaining,
  lessonCompleteInfo,
  isPinned,
  weakWords,
  onTogglePin,
  onRecordWeakWord,
  onStartFullCheck,
  onBackToPath,
  onSelectVerse,
  onChangeReciter,
  onChangeRecallMode,
  onGradeVerse,
  onExitReviewSession,
  onRetry,
}: PracticeViewProps) {
  const [revealedWords, setRevealedWords] = useState<Set<number>>(new Set());
  const [peekedCount, setPeekedCount] = useState(0);
  const [blankRevealed, setBlankRevealed] = useState(false);
  const [showTajweed, setShowTajweed] = useState(true);
  const [activeRuleTip, setActiveRuleTip] = useState<TajweedRuleGroup | null>(null);
  const [showTranslation, setShowTranslation] = useState(true);
  const [showTranslit, setShowTranslit] = useState(false);

  // Live voice checker (Browser Arabic Speech by default, optional Offline Tajweed)
  const tilawa = useVoiceCheck();

  // Audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loopTarget, setLoopTarget] = useState<LoopOption>(3);
  const [loopDone, setLoopDone] = useState(0);
  const [speed, setSpeed] = useState<(typeof SPEED_OPTIONS)[number]>(1);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);
  const recordedPeeksRef = useRef<Set<string>>(new Set());

  const currentVerse = useMemo(() => {
    if (!bundle) return null;
    return (
      bundle.verses.find((v) => v.numberInSurah === activeAyah) ??
      bundle.verses[0] ??
      null
    );
  }, [bundle, activeAyah]);

  const activeReciter = useMemo(
    () => RECITERS.find((r) => r.id === reciterId) ?? RECITERS[0],
    [reciterId]
  );

  const tajweedWords = useMemo(
    () =>
      currentVerse ? parseTajweedWords(currentVerse.tajweedText || currentVerse.arabicText) : [],
    [currentVerse]
  );

  const plainWords = useMemo(
    () =>
      tajweedWords.map((segs) => segs.map((s) => s.text).join('')),
    [tajweedWords]
  );

  const rulesInVerse = useMemo(() => {
    const found = new Set<TajweedRuleGroup>();
    for (const w of tajweedWords) {
      for (const g of getWordRuleGroups(w)) {
        found.add(g);
      }
    }
    return Array.from(found)
      .map((g) => TAJWEED_RULE_MAP.get(g))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
  }, [tajweedWords]);

  const issueByWord = useMemo(() => {
    const map = new Map<number, (typeof tilawa.issues)[number]>();
    for (const issue of tilawa.issues) {
      if (!currentVerse || issue.ayah === currentVerse.numberInSurah) {
        map.set(issue.wordIndex, issue);
      }
    }
    return map;
  }, [tilawa.issues, currentVerse]);

  const weakWordIndices = useMemo(() => {
    const set = new Set<number>();
    if (!bundle || !currentVerse) return set;
    for (const w of weakWords) {
      if (
        !w.resolved &&
        w.surahNumber === bundle.meta.number &&
        w.ayahNumber === currentVerse.numberInSurah
      ) {
        set.add(w.wordIndex);
      }
    }
    return set;
  }, [weakWords, bundle, currentVerse]);

  const currentStep = getStepNumber(recallMode);
  const currentStepInfo = STEPS[currentStep - 1];

  // Preload Tilawa only if user explicitly selected the offline Tajweed engine
  useEffect(() => {
    if (currentStep === 1 && tilawa.engine === 'tilawa') {
      tilawa.preload();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, tilawa.engine]);

  // Reset per-verse state & stop mic safely when switching verse/mode
  useEffect(() => {
    setRevealedWords(new Set());
    setPeekedCount(0);
    recordedPeeksRef.current.clear();
    setBlankRevealed(false);
    setActiveRuleTip(null);
    setLoopDone(0);
    setCurrentTime(0);
    setDuration(0);
    setAudioError(false);
    setIsPlaying(false);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (tilawa.status === 'listening') {
      tilawa.stopCheck();
    } else {
      tilawa.resetCheck();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentVerse?.reference, recallMode]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed, currentVerse?.audioUrl]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = isMuted;
  }, [isMuted, currentVerse?.audioUrl]);

  useEffect(() => {
    if (!lastFeedback) return;
    const timer = window.setTimeout(() => setLastFeedback(null), 2400);
    return () => window.clearTimeout(timer);
  }, [lastFeedback]);

  const handleTogglePlay = () => {
    const el = audioRef.current;
    if (!el || !currentVerse?.audioUrl) return;
    if (tilawa.status === 'listening') {
      tilawa.stopCheck();
    }
    setAudioError(false);
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      el.playbackRate = speed;
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          setIsPlaying(false);
          setAudioError(true);
        });
    }
  };

  const handleRestartAudio = () => {
    const el = audioRef.current;
    if (!el || !currentVerse?.audioUrl) return;
    el.currentTime = 0;
    setCurrentTime(0);
    setLoopDone(0);
    el.playbackRate = speed;
    el.play()
      .then(() => setIsPlaying(true))
      .catch(() => setAudioError(true));
  };

  const handleSeek = (value: number) => {
    const el = audioRef.current;
    if (!el || !Number.isFinite(value)) return;
    el.currentTime = value;
    setCurrentTime(value);
  };

  const handleAudioEnded = () => {
    const nextDone = loopDone + 1;
    if (loopTarget === 0 || nextDone < loopTarget) {
      setLoopDone(nextDone);
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch(() => setIsPlaying(false));
      }
      return;
    }
    setLoopDone(0);
    if (
      autoAdvance &&
      bundle &&
      currentVerse &&
      currentVerse.numberInSurah < bundle.meta.numberOfAyahs
    ) {
      onSelectVerse(bundle.meta.number, currentVerse.numberInSurah + 1);
      window.setTimeout(() => {
        if (audioRef.current) {
          audioRef.current.playbackRate = speed;
          audioRef.current
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
        }
      }, 240);
    } else {
      setIsPlaying(false);
      setCurrentTime(0);
    }
  };

  const handleStartMicCheck = () => {
    if (!bundle || !currentVerse) return;
    if (audioRef.current && isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
    setBlankRevealed(true); // Show live word tracking with Tilawa!
    const targetWords = plainWords.map((text, wordIndex) => ({
      ayah: currentVerse.numberInSurah,
      wordIndex,
      text,
    }));
    tilawa.startCheck(
      bundle.meta.number,
      currentVerse.numberInSurah,
      currentVerse.numberInSurah,
      {
        targetWords,
        onIssueConfirmed: (issue) => {
          onRecordWeakWord({
            surahNumber: issue.surah,
            ayahNumber: issue.ayah,
            surahEnglishName: bundle.meta.englishName,
            wordIndex: issue.wordIndex,
            arabicWord: plainWords[issue.wordIndex] ?? '',
            errorType: issue.title,
          });
        },
      }
    );
  };

  const handleWordClick = (index: number) => {
    if (recallMode === 'read') {
      const groups = getWordRuleGroups(tajweedWords[index] ?? []);
      if (groups.length > 0 && showTajweed) {
        setActiveRuleTip((prev) => (prev === groups[0] ? null : groups[0]));
      }
      return;
    }
    setRevealedWords((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else {
        next.add(index);
        setPeekedCount((c) => c + 1);
        if (bundle && currentVerse) {
          const peekKey = `${bundle.meta.number}:${currentVerse.numberInSurah}:${index}`;
          if (!recordedPeeksRef.current.has(peekKey)) {
            recordedPeeksRef.current.add(peekKey);
            onRecordWeakWord({
              surahNumber: bundle.meta.number,
              ayahNumber: currentVerse.numberInSurah,
              surahEnglishName: bundle.meta.englishName,
              wordIndex: index,
              arabicWord: plainWords[index] ?? '',
              errorType: 'Peeked during practice',
            });
          }
        }
      }
      return next;
    });
  };

  const handleGrade = (grade: RecallGrade) => {
    const cleanMicBonus =
      tilawa.status === 'done' && tilawa.reachedWordIndex >= 0 && tilawa.issues.length === 0
        ? 5
        : 0;
    const label =
      grade === 'missed'
        ? 'No worries — we will bring this verse back soon.'
        : grade === 'hard'
          ? 'Saved for tomorrow (+6 XP).'
          : cleanMicBonus > 0
            ? 'Perfect recitation (+15 XP)!'
            : 'Well done (+10 XP)!';
    setLastFeedback(label);
    onGradeVerse(grade, cleanMicBonus);
    if (!isReviewSession) {
      onChangeRecallMode(grade === 'good' ? 'read' : 'hidden');
    }
  };

  const lessonProgressPct = useMemo(() => {
    if (activeLesson) {
      const total = Math.max(1, activeLesson.toAyah - activeLesson.fromAyah + 1);
      const done = Math.max(0, activeAyah - activeLesson.fromAyah);
      const stepBoost = (currentStep - 1) / 3;
      return Math.min(100, Math.round(((done + stepBoost) / total) * 100));
    }
    if (!bundle || !currentVerse) return 0;
    return Math.round((currentVerse.numberInSurah / bundle.meta.numberOfAyahs) * 100);
  }, [activeLesson, activeAyah, currentStep, bundle, currentVerse]);

  const audioProgressPct =
    duration > 0 ? Math.min(100, Math.round((currentTime / duration) * 100)) : 0;

  if (lessonCompleteInfo) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center sm:px-6">
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl border-b-[5px] border-[#155B3A] bg-[#1D7A4E] text-white">
          <Check className="h-10 w-10 stroke-[2.75]" />
        </div>
        <h1 className="mt-6 font-display text-4xl font-bold text-[#171916]">
          Lesson complete!
        </h1>
        <p className="mt-2 text-base text-[#5A5D56]">
          You finished <strong>{lessonCompleteInfo.title}</strong> and earned{' '}
          <strong className="text-[#1D7A4E] tabular-nums">
            +{lessonCompleteInfo.xpEarned} XP
          </strong>
          .
        </p>
        <button
          type="button"
          onClick={onBackToPath}
          className="mt-8 inline-flex min-h-[52px] items-center gap-2 rounded-xl border-b-[4px] border-[#155B3A] bg-[#1D7A4E] px-8 py-3 text-base font-semibold text-white cursor-pointer transition-colors hover:bg-[#16643F] active:translate-y-[2px]"
        >
          Back to Path
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-24 pt-6 sm:px-6 lg:px-8">
      {/* Duolingo-style compact lesson top bar */}
      <div className="flex items-center gap-4 pb-5">
        <button
          type="button"
          onClick={onBackToPath}
          aria-label="Back to learning path"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-[#E4E0D6] border-b-[3px] bg-[#FFFFFF] text-[#5A5D56] cursor-pointer hover:text-[#171916]"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <div className="h-3.5 flex-1 overflow-hidden rounded-full bg-[#E8E4DA]">
          <div
            className="h-full rounded-full bg-[#1D7A4E] transition-all duration-300"
            style={{ width: `${Math.max(6, lessonProgressPct)}%` }}
          />
        </div>

        <span className="font-mono text-xs font-medium text-[#5A5D56] tabular-nums whitespace-nowrap shrink-0">
          {bundle && currentVerse
            ? `${currentVerse.reference}`
            : ''}
        </span>
      </div>

      {/* Review Session Banner */}
      {isReviewSession && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-[#D48A18]/40 bg-[#FDF5E6] px-4 py-2.5 text-sm">
          <p className="text-[#8A5605]">
            <strong>Daily Review</strong> · <span className="tabular-nums">{dueRemaining}</span> verse{dueRemaining === 1 ? '' : 's'} left
          </p>
          <button
            type="button"
            onClick={onExitReviewSession}
            className="text-xs font-bold text-[#9A6008] cursor-pointer hover:underline"
          >
            Exit
          </button>
        </div>
      )}

      {/* Optional Chapter / Verse Switcher when not locked to a lesson */}
      {!activeLesson && surahs.length > 0 && bundle && currentVerse && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <select
            aria-label="Choose chapter"
            value={bundle.meta.number}
            onChange={(e) => {
              onChangeRecallMode('read');
              onSelectVerse(Number(e.target.value), 1);
            }}
            className="min-h-[42px] flex-1 min-w-[200px] rounded-xl border-2 border-[#E4E0D6] bg-[#FFFFFF] px-3.5 py-2 text-sm font-medium text-[#171916] cursor-pointer focus:border-[#1D7A4E] focus:outline-none"
          >
            {surahs.map((s) => (
              <option key={s.number} value={s.number}>
                {s.number}. {s.englishName} ({s.numberOfAyahs} verses)
              </option>
            ))}
          </select>

          <select
            aria-label="Choose verse"
            value={currentVerse.numberInSurah}
            onChange={(e) => {
              onChangeRecallMode('read');
              onSelectVerse(bundle.meta.number, Number(e.target.value));
            }}
            className="min-h-[42px] rounded-xl border-2 border-[#E4E0D6] bg-[#FFFFFF] px-3.5 py-2 font-mono text-xs text-[#171916] tabular-nums cursor-pointer focus:border-[#1D7A4E] focus:outline-none"
          >
            {bundle.verses.map((v) => (
              <option key={v.reference} value={v.numberInSurah}>
                Verse {v.numberInSurah} / {bundle.meta.numberOfAyahs}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading && (
        <div className="rounded-2xl border-2 border-[#E4E0D6] bg-[#FFFFFF] p-16 text-center">
          <p className="font-display text-2xl text-[#171916]">Loading verse, Tajweed &amp; audio…</p>
        </div>
      )}

      {!loading && error && (
        <div className="rounded-2xl border-2 border-[#E4E0D6] bg-[#FFFFFF] p-10 text-center">
          <p className="font-display text-xl text-[#171916]">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 min-h-[44px] rounded-xl border-b-[4px] border-[#155B3A] bg-[#1D7A4E] px-6 py-2 text-sm font-semibold text-white cursor-pointer"
          >
            Try Again
          </button>
        </div>
      )}

      {!loading && !error && bundle && currentVerse && (
        <div className="space-y-5">
          {/* Guided 3-Step Selector */}
          <nav
            aria-label="Lesson steps"
            className="grid grid-cols-3 gap-2 rounded-2xl border-2 border-[#E4E0D6] bg-[#FFFFFF] p-1.5"
          >
            {STEPS.map((s) => {
              const isActive = currentStep === s.step;
              const isDone = currentStep > s.step;
              return (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => onChangeRecallMode(s.mode)}
                  className={`flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-2 py-1.5 text-xs font-semibold cursor-pointer transition-colors sm:text-sm ${
                    isActive
                      ? 'bg-[#1D7A4E] text-white'
                      : isDone
                        ? 'bg-[#EAF5EF] text-[#1D7A4E]'
                        : 'text-[#5A5D56] hover:bg-[#F3F1EC]'
                  }`}
                >
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold shrink-0 tabular-nums ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : isDone
                          ? 'bg-[#1D7A4E]/15 text-[#1D7A4E]'
                          : 'bg-[#E8E4DA] text-[#5A5D56]'
                    }`}
                  >
                    {isDone ? <Check className="h-3 w-3" /> : s.step}
                  </span>
                  <span className="whitespace-nowrap">{s.title}</span>
                </button>
              );
            })}
          </nav>

          {/* 1-Line Plain Instruction */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm">
            <p className="text-[#2D302B]">
              <strong className="font-bold text-[#171916]">
                Step {currentStep}:
              </strong>{' '}
              {lastFeedback ? (
                <span className="font-semibold text-[#1D7A4E]">{lastFeedback}</span>
              ) : (
                currentStepInfo.instruction
              )}
            </p>
            <span className="text-xs text-[#787A72]">
              {activeLesson ? activeLesson.title : bundle.meta.englishName} ·{' '}
              {formatNextReviewLabel(verseRecord)}
            </span>
          </div>

          {/* Primary Arabic + Tajweed Card */}
          <section className="rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] px-6 py-7 sm:px-9 sm:py-8">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#5A5D56]">
                {bundle.meta.englishName} · Verse {currentVerse.numberInSurah}
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onTogglePin(bundle.meta.number)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                    isPinned
                      ? 'border-[#1D7A4E]/40 bg-[#EAF5EF] text-[#1D7A4E]'
                      : 'border-[#DDD8CE] bg-[#F9F8F5] text-[#5A5D56] hover:text-[#171916]'
                  }`}
                >
                  <Bookmark className={`h-3 w-3 ${isPinned ? 'fill-current' : ''}`} />
                  {isPinned ? 'Pinned' : 'Pin'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onStartFullCheck({
                      surahNumber: bundle.meta.number,
                      fromAyah: activeLesson ? activeLesson.fromAyah : 1,
                      toAyah: activeLesson ? activeLesson.toAyah : bundle.meta.numberOfAyahs,
                      title: activeLesson ? activeLesson.title : bundle.meta.englishName,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DDD8CE] bg-[#F9F8F5] px-2.5 py-1 text-xs font-semibold text-[#5A5D56] cursor-pointer transition-colors hover:border-[#1D7A4E]/40 hover:text-[#1D7A4E]"
                >
                  <ListChecks className="h-3.5 w-3.5" />
                  {activeLesson ? 'Check lesson' : 'Full check'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowTajweed((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                    showTajweed
                      ? 'border-[#1D7A4E]/40 bg-[#EAF5EF] text-[#1D7A4E]'
                      : 'border-[#DDD8CE] bg-[#F9F8F5] text-[#5A5D56]'
                  }`}
                >
                  Tajweed: {showTajweed ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            {recallMode === 'blank' && !blankRevealed ? (
              <div className="my-8 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#D6D2C7] bg-[#F9F8F5] px-6 py-10 text-center">
                <p className="font-display text-2xl font-bold text-[#171916]">
                  Ready to recite verse {currentVerse.numberInSurah}?
                </p>
                <p className="mt-2 max-w-sm text-sm text-[#5A5D56]">
                  Tap the green microphone button to check your recitation live as you speak, or reveal the verse to check yourself.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleStartMicCheck}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border-b-[4px] border-[#155B3A] bg-[#1D7A4E] px-6 py-2.5 text-sm font-bold text-white cursor-pointer hover:bg-[#16643F]"
                  >
                    <Mic className="h-4 w-4" />
                    Start Mic Check
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlankRevealed(true)}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] px-5 py-2.5 text-sm font-semibold text-[#171916] cursor-pointer hover:bg-[#F3F1EC]"
                  >
                    <Eye className="h-4 w-4" />
                    Show Verse
                  </button>
                </div>
              </div>
            ) : (
              <div
                dir="rtl"
                className="my-8 flex flex-wrap justify-center gap-x-3 gap-y-4 font-arabic text-[2.25rem] leading-[2.15] text-[#171916] sm:text-[2.75rem]"
              >
                {tajweedWords.map((segments, idx) => {
                  const isManuallyRevealed = revealedWords.has(idx);
                  const isHidden =
                    (recallMode === 'hidden' && !isManuallyRevealed) ||
                    (recallMode === 'hints' && !isManuallyRevealed);

                  const wordIssue = issueByWord.get(idx);
                  const isWeakWord = weakWordIndices.has(idx);
                  const isTilawaActive =
                    tilawa.status === 'listening' &&
                    tilawa.activeLocation?.ayah === currentVerse.numberInSurah &&
                    tilawa.activeLocation?.wordIndex === idx;
                  const maxReachedHere = tilawa.reachedByAyah[currentVerse.numberInSurah] ?? -1;
                  const isTilawaPassed =
                    (tilawa.status === 'listening' || tilawa.status === 'done') &&
                    maxReachedHere >= 0 &&
                    idx <= maxReachedHere &&
                    !wordIssue;

                  if (isHidden) {
                    return (
                      <button
                        key={`${currentVerse.reference}-${idx}`}
                        type="button"
                        onClick={() => handleWordClick(idx)}
                        aria-label={`Reveal word ${idx + 1}`}
                        className={`min-h-[48px] min-w-[3.4rem] rounded-xl border-2 px-3 py-1 text-center cursor-pointer transition-colors ${
                          recallMode === 'hints'
                            ? 'border-[#E0DBD0] bg-[#F3F1EC] text-[#5A5D56] hover:border-[#1D7A4E]'
                            : isWeakWord
                              ? 'border-[#D48A18]/60 bg-[#FDF5E6] text-transparent select-none hover:bg-[#FAEBD0]'
                              : 'border-[#D6D2C7] bg-[#EAE6DC] text-transparent select-none hover:bg-[#E1DDD2]'
                        }`}
                      >
                        {recallMode === 'hints' ? getFirstLetterHint(plainWords[idx]) : plainWords[idx]}
                      </button>
                    );
                  }

                  const wordBg = wordIssue
                    ? wordIssue.kind === 'memorization'
                      ? 'bg-[#C84336]/14 underline decoration-[#C84336] decoration-2 underline-offset-8'
                      : 'bg-[#D9681A]/14 underline decoration-[#D9681A] decoration-2 underline-offset-8'
                    : isTilawaActive
                      ? 'bg-[#1D7A4E]/18 ring-2 ring-[#1D7A4E]'
                      : isTilawaPassed
                        ? 'bg-[#1D7A4E]/10'
                        : isWeakWord && recallMode === 'read'
                          ? 'bg-[#FDF5E6] underline decoration-dashed decoration-[#D48A18] decoration-2 underline-offset-8'
                          : isManuallyRevealed && recallMode !== 'read' && recallMode !== 'blank'
                            ? 'bg-[#D48A18]/14'
                            : 'hover:bg-[#F3F1EC]';

                  return (
                    <button
                      key={`${currentVerse.reference}-${idx}`}
                      type="button"
                      onClick={() => handleWordClick(idx)}
                      title={
                        wordIssue
                          ? `${wordIssue.title}: ${wordIssue.tip}`
                          : isWeakWord
                            ? 'Tricky word — saved in Review'
                            : recallMode === 'read' && showTajweed
                              ? 'Tap to see Tajweed rule'
                              : 'Tap to hide'
                      }
                      className={`rounded-xl px-1.5 transition-colors cursor-pointer ${wordBg}`}
                    >
                      {segments.map((seg, sIdx) => (
                        <span
                          key={sIdx}
                          style={
                            showTajweed && seg.color
                              ? { color: seg.color }
                              : undefined
                          }
                        >
                          {seg.text}
                        </span>
                      ))}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Color-coded Tajweed rule chips present in this exact verse */}
            {showTajweed && rulesInVerse.length > 0 && (recallMode === 'read' || blankRevealed) && (
              <div className="mb-5 border-t border-[#F0EDE5] pt-4">
                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs">
                  {rulesInVerse.map((rule) => {
                    const active = activeRuleTip === rule.group;
                    return (
                      <button
                        key={rule.group}
                        type="button"
                        onClick={() =>
                          setActiveRuleTip((prev) => (prev === rule.group ? null : rule.group))
                        }
                        className={`inline-flex items-center gap-1.5 cursor-pointer transition-opacity ${
                          active ? 'font-bold text-[#171916] underline underline-offset-4' : 'text-[#5A5D56] hover:text-[#171916]'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: rule.color }}
                          aria-hidden="true"
                        />
                        {rule.name.split(' ')[0]}
                      </button>
                    );
                  })}
                </div>
                {activeRuleTip && TAJWEED_RULE_MAP.get(activeRuleTip) && (
                  <p className="mx-auto mt-3 max-w-xl rounded-xl bg-[#F6F4EE] px-4 py-2.5 text-center text-xs leading-relaxed text-[#2D302B]">
                    <strong style={{ color: TAJWEED_RULE_MAP.get(activeRuleTip)!.color }}>
                      {TAJWEED_RULE_MAP.get(activeRuleTip)!.name}:
                    </strong>{' '}
                    {TAJWEED_RULE_MAP.get(activeRuleTip)!.shortTip}
                  </p>
                )}
              </div>
            )}

            {(showTranslit || showTranslation) && (
              <div className="mb-5 space-y-2 text-center">
                {showTranslit && currentVerse.transliteration && (
                  <p className="text-sm italic text-[#5A5D56]">
                    {currentVerse.transliteration}
                  </p>
                )}
                {showTranslation && currentVerse.translation && (
                  <p className="mx-auto max-w-2xl text-[15.5px] leading-relaxed text-[#2D302B]">
                    {currentVerse.translation}
                  </p>
                )}
              </div>
            )}

            {/* Quiet footer helpers */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F0EDE5] pt-3.5 text-xs text-[#787A72]">
              <div className="flex flex-wrap items-center gap-4">
                {currentStep === 2 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeRecallMode(recallMode === 'hints' ? 'hidden' : 'hints')
                      }
                      className="font-semibold text-[#D9681A] cursor-pointer hover:underline"
                    >
                      {recallMode === 'hints' ? 'Hide letters' : 'Show first letters'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (revealedWords.size === plainWords.length) {
                          setRevealedWords(new Set());
                        } else {
                          setRevealedWords(new Set(plainWords.map((_, i) => i)));
                        }
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-[#1D7A4E] cursor-pointer hover:underline"
                    >
                      {revealedWords.size === plainWords.length ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Hide all
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Show all
                        </>
                      )}
                    </button>
                  </>
                )}
                {peekedCount > 0 && currentStep === 2 && (
                  <span className="tabular-nums">{peekedCount} peeked</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setShowTranslit((v) => !v)}
                  className="cursor-pointer hover:text-[#171916]"
                >
                  {showTranslit ? 'Hide pronunciation' : 'Pronunciation'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowTranslation((v) => !v)}
                  className="cursor-pointer hover:text-[#171916]"
                >
                  {showTranslation ? 'Hide English' : 'English'}
                </button>
              </div>
            </div>
          </section>

          {/* Dedicated Audio Player Frame (shown on Steps 1 & 2, or compactly on Step 3) */}
          <section
            aria-label="Audio recitation player"
            className="rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] p-5"
          >
            {currentVerse.audioUrl && (
              <audio
                ref={audioRef}
                src={currentVerse.audioUrl}
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
                onEnded={handleAudioEnded}
                onError={() => {
                  setIsPlaying(false);
                  setAudioError(true);
                }}
                preload="metadata"
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-[#171916]">{activeReciter.name}</p>
                <p className="text-xs text-[#787A72]">
                  {bundle.meta.englishName} · Verse {currentVerse.numberInSurah} · {activeReciter.style}
                </p>
              </div>
              <select
                aria-label="Choose reciter"
                value={reciterId}
                onChange={(e) => onChangeReciter(e.target.value)}
                className="min-h-[38px] rounded-xl border-2 border-[#E4E0D6] bg-[#F9F8F5] px-3 py-1 text-xs font-semibold text-[#171916] cursor-pointer focus:border-[#1D7A4E] focus:outline-none"
              >
                {RECITERS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-4">
              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 1}
                step={0.1}
                value={duration > 0 ? Math.min(currentTime, duration) : 0}
                onChange={(e) => handleSeek(Number(e.target.value))}
                disabled={!currentVerse.audioUrl || duration === 0}
                aria-label="Audio playback position"
                style={{
                  background: `linear-gradient(to right, #1D7A4E ${audioProgressPct}%, #EAE6DC ${audioProgressPct}%)`,
                }}
                className="h-2 w-full appearance-none rounded-full cursor-pointer accent-[#1D7A4E] disabled:opacity-50"
              />
              <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-[#787A72] tabular-nums">
                <span>{formatClock(currentTime)}</span>
                <span>
                  {isPlaying && loopTarget === 0
                    ? `Looping · pass ${loopDone + 1}`
                    : isPlaying && loopTarget > 1
                      ? `Repeat ${loopDone + 1} of ${loopTarget}`
                      : formatClock(duration)}
                </span>
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onSelectVerse(bundle.meta.number, Math.max(1, currentVerse.numberInSurah - 1))
                  }
                  disabled={currentVerse.numberInSurah <= 1}
                  aria-label="Previous verse"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#E4E0D6] border-b-[3px] bg-[#F9F8F5] text-[#171916] cursor-pointer disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  disabled={!currentVerse.audioUrl}
                  className="inline-flex h-10 min-w-[110px] items-center justify-center gap-2 rounded-xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-5 text-sm font-bold text-white cursor-pointer hover:bg-[#16643F] disabled:opacity-45"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelectVerse(
                      bundle.meta.number,
                      Math.min(bundle.meta.numberOfAyahs, currentVerse.numberInSurah + 1)
                    )
                  }
                  disabled={currentVerse.numberInSurah >= bundle.meta.numberOfAyahs}
                  aria-label="Next verse"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#E4E0D6] border-b-[3px] bg-[#F9F8F5] text-[#171916] cursor-pointer disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleRestartAudio}
                  disabled={!currentVerse.audioUrl}
                  aria-label="Replay verse"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#E4E0D6] bg-[#FFFFFF] text-[#5A5D56] cursor-pointer hover:text-[#171916] disabled:opacity-35"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#E4E0D6] bg-[#FFFFFF] text-[#5A5D56] cursor-pointer hover:text-[#171916]"
                >
                  {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="inline-flex items-center rounded-xl bg-[#F3F1EC] p-1">
                  <Repeat className="mx-1 h-3.5 w-3.5 text-[#787A72]" aria-hidden="true" />
                  {LOOP_OPTIONS.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => {
                        setLoopTarget(opt.value);
                        setLoopDone(0);
                      }}
                      className={`rounded-lg px-2 py-1 font-semibold cursor-pointer tabular-nums ${
                        loopTarget === opt.value
                          ? 'bg-[#FFFFFF] text-[#1D7A4E] shadow-xs'
                          : 'text-[#5A5D56]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="inline-flex items-center rounded-xl bg-[#F3F1EC] p-1">
                  {SPEED_OPTIONS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeed(sp)}
                      className={`rounded-lg px-2 py-1 font-mono font-medium cursor-pointer tabular-nums ${
                        speed === sp ? 'bg-[#171916] text-white' : 'text-[#5A5D56]'
                      }`}
                    >
                      {sp}×
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setAutoAdvance((v) => !v)}
                  className={`rounded-xl border-2 px-2.5 py-1 font-semibold cursor-pointer whitespace-nowrap ${
                    autoAdvance
                      ? 'border-[#1D7A4E] bg-[#EAF5EF] text-[#1D7A4E]'
                      : 'border-[#E4E0D6] bg-[#FFFFFF] text-[#5A5D56]'
                  }`}
                >
                  Auto-next
                </button>
              </div>
            </div>
            {audioError && (
              <p className="mt-2.5 text-xs text-[#C84336]">
                Audio could not play. Try switching reciters above.
              </p>
            )}
          </section>

          {/* Live Recitation Check Panel (Step 3) */}
          {currentStep === 3 && (
            <section className="rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#171916]">
                    Live Recitation Check
                  </h2>
                  <p className="text-xs text-[#5A5D56]">
                    {tilawa.engine === 'browser'
                      ? 'Uses your browser’s built-in Arabic speech recognition for instant word checking.'
                      : 'Uses the offline Tilawa model for word and Tajweed checking (downloads once).'}
                    {tilawa.isReady && tilawa.status === 'idle' && (
                      <span className="ml-1.5 font-semibold text-[#1D7A4E]">
                        Ready.
                      </span>
                    )}
                    {tilawa.isPreloading && tilawa.engine === 'tilawa' && tilawa.status === 'idle' && (
                      <span className="ml-1.5 text-[#787A72] tabular-nums">
                        Preparing model… {tilawa.loadPct}%
                      </span>
                    )}
                  </p>
                </div>

                {tilawa.status === 'listening' ? (
                  <button
                    type="button"
                    onClick={tilawa.stopCheck}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border-b-[4px] border-[#992F24] bg-[#C84336] px-5 py-2 text-sm font-bold text-white cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    Stop Check
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartMicCheck}
                    disabled={tilawa.status === 'loading-model' || tilawa.status === 'stopping'}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border-b-[4px] border-[#155B3A] bg-[#1D7A4E] px-5 py-2 text-sm font-bold text-white cursor-pointer hover:bg-[#16643F] disabled:opacity-50"
                  >
                    <Mic className="h-4 w-4" />
                    {tilawa.status === 'done' ? 'Check Again' : 'Start Mic Check'}
                  </button>
                )}
              </div>

              {/* Clean Voice Engine Switcher */}
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[#787A72]">Voice model:</span>
                <div className="inline-flex rounded-lg bg-[#F3F1EC] p-0.5">
                  <button
                    type="button"
                    disabled={tilawa.status === 'listening' || tilawa.status === 'loading-model'}
                    onClick={() => tilawa.setEngine('browser')}
                    className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer disabled:opacity-50 ${
                      tilawa.engine === 'browser'
                        ? 'bg-[#FFFFFF] text-[#1D7A4E] shadow-xs'
                        : 'text-[#5A5D56] hover:text-[#171916]'
                    }`}
                  >
                    Browser Arabic (Fast)
                  </button>
                  <button
                    type="button"
                    disabled={tilawa.status === 'listening' || tilawa.status === 'loading-model'}
                    onClick={() => tilawa.setEngine('tilawa')}
                    className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer disabled:opacity-50 ${
                      tilawa.engine === 'tilawa'
                        ? 'bg-[#FFFFFF] text-[#1D7A4E] shadow-xs'
                        : 'text-[#5A5D56] hover:text-[#171916]'
                    }`}
                  >
                    Tilawa (Tajweed)
                  </button>
                </div>
              </div>

              {/* Model download progress bar */}
              {tilawa.status === 'loading-model' && (
                <div className="mt-4 space-y-1.5">
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EAE6DC]">
                    <div
                      className="h-full rounded-full bg-[#2563EB] transition-all duration-200"
                      style={{ width: `${tilawa.loadPct}%` }}
                    />
                  </div>
                  <p className="text-xs text-[#5A5D56] tabular-nums">
                    {tilawa.loadLabel}
                  </p>
                </div>
              )}

              {/* Live audio level meter while listening */}
              {tilawa.status === 'listening' && (
                <div className="mt-4 space-y-2">
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EAE6DC]">
                    <div
                      className="h-full rounded-full bg-[#1D7A4E] transition-all duration-75"
                      style={{ width: `${Math.max(4, tilawa.levelPct)}%` }}
                    />
                  </div>
                  <p className="text-xs font-medium text-[#1D7A4E]">
                    {tilawa.trackerState === 'locked'
                      ? 'Following your recitation word by word…'
                      : 'Listening — begin reciting the verse clearly.'}
                  </p>
                </div>
              )}

              {/* Live heard Arabic transcript (Browser Speech mode) */}
              {tilawa.engine === 'browser' && tilawa.liveTranscript && (
                <div className="mt-3 rounded-xl bg-[#F6F4EE] px-4 py-2.5">
                  <p className="text-[11px] font-medium text-[#787A72]">Heard:</p>
                  <p dir="rtl" className="mt-0.5 font-arabic text-xl text-[#171916]">
                    {tilawa.liveTranscript}
                  </p>
                </div>
              )}

              {tilawa.errorMessage && (
                <p className="mt-3 rounded-xl bg-[#FDF2F2] px-4 py-2.5 text-xs text-[#992F24]">
                  {tilawa.errorMessage}
                </p>
              )}

              {/* Feedback Results */}
              {tilawa.issues.length > 0 && (
                <div className="mt-4 space-y-2">
                  {tilawa.issues.map((issue) => (
                    <div
                      key={issue.id}
                      className={`rounded-xl border px-4 py-3 text-xs ${
                        issue.kind === 'memorization'
                          ? 'border-[#C84336]/30 bg-[#FDF2F2] text-[#7F241B]'
                          : 'border-[#D9681A]/30 bg-[#FEF6EE] text-[#8B410D]'
                      }`}
                    >
                      <p className="font-bold">
                        {issue.title}
                        {plainWords[issue.wordIndex] && (
                          <span className="ml-2 font-arabic text-base font-normal">
                            {plainWords[issue.wordIndex]}
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5">
                        {issue.tip}
                        {issue.maddNote ? ` (${issue.maddNote})` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {tilawa.status === 'done' && tilawa.reachedWordIndex >= 0 && tilawa.issues.length === 0 && (
                <p className="mt-4 rounded-xl bg-[#EAF5EF] px-4 py-3 text-xs font-semibold text-[#155B3A]">
                  Clean recitation detected! Tap “Got it” below for +5 bonus XP.
                </p>
              )}
            </section>
          )}

          {/* Primary Next Action per Step */}
          {currentStep === 1 && (
            <button
              type="button"
              onClick={() => onChangeRecallMode('hidden')}
              className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl border-b-[4px] border-[#155B3A] bg-[#1D7A4E] px-7 py-3 text-base font-bold text-white cursor-pointer transition-colors hover:bg-[#16643F] active:translate-y-[2px]"
            >
              Next: Practice With Hidden Words
              <ArrowRight className="h-5 w-5" />
            </button>
          )}

          {currentStep === 2 && (
            <button
              type="button"
              onClick={() => onChangeRecallMode('blank')}
              className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl border-b-[4px] border-[#155B3A] bg-[#1D7A4E] px-7 py-3 text-base font-bold text-white cursor-pointer transition-colors hover:bg-[#16643F] active:translate-y-[2px]"
            >
              Next: Recite &amp; Check Yourself
              <ArrowRight className="h-5 w-5" />
            </button>
          )}

          {currentStep === 3 && (
            <section className="pt-1 text-center">
              <p className="text-sm font-semibold text-[#171916]">
                How did it go?
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => handleGrade('missed')}
                  className="min-h-[64px] rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] px-4 py-3 cursor-pointer hover:border-[#C84336] hover:bg-[#FDF2F2]"
                >
                  <span className="block text-sm font-bold text-[#C84336]">
                    Missed it
                  </span>
                  <span className="block text-xs text-[#787A72]">+3 XP · Retry soon</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleGrade('hard')}
                  className="min-h-[64px] rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] px-4 py-3 cursor-pointer hover:border-[#D48A18] hover:bg-[#FDF5E6]"
                >
                  <span className="block text-sm font-bold text-[#B36F0B]">
                    A bit hard
                  </span>
                  <span className="block text-xs text-[#787A72]">+6 XP · Tomorrow</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleGrade('good')}
                  className="min-h-[64px] rounded-2xl border-b-[4px] border-[#155B3A] bg-[#1D7A4E] px-4 py-3 text-white cursor-pointer hover:bg-[#16643F]"
                >
                  <span className="block text-sm font-bold">
                    Got it
                  </span>
                  <span className="block text-xs text-[#CFEADF]">
                    {tilawa.status === 'done' && tilawa.reachedWordIndex >= 0 && tilawa.issues.length === 0
                      ? '+15 XP · Next'
                      : '+10 XP · Next'}
                  </span>
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
