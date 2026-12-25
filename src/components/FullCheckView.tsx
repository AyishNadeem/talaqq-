import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Mic,
  RotateCcw,
  Square,
} from 'lucide-react';
import { parseTajweedWords } from '../lib/tajweed';
import type { TargetWord } from '../lib/arabicMatcher';
import { useVoiceCheck } from '../lib/useVoiceCheck';
import type {
  FullCheckTarget,
  SurahBundle,
  TilawaIssue,
} from '../types/hifz';

interface FullCheckViewProps {
  target: FullCheckTarget;
  bundle: SurahBundle | null;
  loading: boolean;
  error: string | null;
  isPinned: boolean;
  onTogglePin: (surahNumber: number) => void;
  onRecordWeakWord: (params: {
    surahNumber: number;
    ayahNumber: number;
    surahEnglishName: string;
    wordIndex: number;
    arabicWord: string;
    errorType: string;
  }) => void;
  onAwardXp: (xp: number) => void;
  onRetry: () => void;
  onBack: () => void;
}

export function FullCheckView({
  target,
  bundle,
  loading,
  error,
  isPinned,
  onTogglePin,
  onRecordWeakWord,
  onAwardXp,
  onRetry,
  onBack,
}: FullCheckViewProps) {
  const [showTajweed, setShowTajweed] = useState(true);
  const [awardedSession, setAwardedSession] = useState(false);
  const tilawa = useVoiceCheck();
  const ayahRefs = useRef<Map<number, HTMLElement>>(new Map());

  // Only preload Tilawa if the user chose that engine
  useEffect(() => {
    if (tilawa.engine === 'tilawa') {
      tilawa.preload();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tilawa.engine]);

  const passageVerses = useMemo(() => {
    if (!bundle) return [];
    return bundle.verses.filter(
      (v) => v.numberInSurah >= target.fromAyah && v.numberInSurah <= target.toAyah
    );
  }, [bundle, target.fromAyah, target.toAyah]);

  const parsedByAyah = useMemo(() => {
    const map = new Map<
      number,
      { segmentsByWord: ReturnType<typeof parseTajweedWords>; plainWords: string[] }
    >();
    for (const v of passageVerses) {
      const segmentsByWord = parseTajweedWords(v.tajweedText || v.arabicText);
      const plainWords = segmentsByWord.map((segs) => segs.map((s) => s.text).join(''));
      map.set(v.numberInSurah, { segmentsByWord, plainWords });
    }
    return map;
  }, [passageVerses]);

  const totalWords = useMemo(() => {
    let total = 0;
    for (const entry of parsedByAyah.values()) {
      total += entry.plainWords.length;
    }
    return total;
  }, [parsedByAyah]);

  const reachedWords = useMemo(() => {
    let count = 0;
    for (const v of passageVerses) {
      const maxIdx = tilawa.reachedByAyah[v.numberInSurah];
      if (typeof maxIdx === 'number' && maxIdx >= 0) {
        const wordCount = parsedByAyah.get(v.numberInSurah)?.plainWords.length ?? 0;
        count += Math.min(wordCount, maxIdx + 1);
      }
    }
    return count;
  }, [passageVerses, tilawa.reachedByAyah, parsedByAyah]);

  const issueByAyahWord = useMemo(() => {
    const map = new Map<string, TilawaIssue>();
    for (const issue of tilawa.issues) {
      map.set(`${issue.ayah}:${issue.wordIndex}`, issue);
    }
    return map;
  }, [tilawa.issues]);

  // Gently auto-scroll to active ayah while listening
  useEffect(() => {
    if (tilawa.status !== 'listening' || !tilawa.activeLocation) return;
    const el = ayahRefs.current.get(tilawa.activeLocation.ayah);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [tilawa.status, tilawa.activeLocation?.ayah]);

  const scoreSummary = useMemo(() => {
    if (tilawa.status !== 'done') return null;
    const confirmedMemIssues = tilawa.issues.filter(
      (i) => i.kind === 'memorization' && i.state === 'confirmed'
    ).length;
    const allConfirmedIssues = tilawa.issues.filter((i) => i.state === 'confirmed').length;
    const denom = Math.max(1, reachedWords);
    const accuracyPct =
      reachedWords === 0
        ? 0
        : Math.max(0, Math.min(100, Math.round(((reachedWords - confirmedMemIssues) / denom) * 100)));
    const completionPct =
      totalWords > 0 ? Math.min(100, Math.round((reachedWords / totalWords) * 100)) : 0;
    const xp =
      reachedWords === 0
        ? 0
        : Math.max(5, Math.round((accuracyPct / 100) * 15) + (completionPct >= 90 ? 10 : 0));
    return {
      accuracyPct,
      completionPct,
      confirmedMemIssues,
      allConfirmedIssues,
      xp,
    };
  }, [tilawa.status, tilawa.issues, reachedWords, totalWords]);

  useEffect(() => {
    if (tilawa.status === 'done' && scoreSummary && scoreSummary.xp > 0 && !awardedSession) {
      setAwardedSession(true);
      onAwardXp(scoreSummary.xp);
    }
  }, [tilawa.status, scoreSummary, awardedSession, onAwardXp]);

  const targetWords = useMemo<TargetWord[]>(() => {
    const out: TargetWord[] = [];
    for (const v of passageVerses) {
      const entry = parsedByAyah.get(v.numberInSurah);
      if (!entry) continue;
      entry.plainWords.forEach((text, wordIndex) => {
        out.push({ ayah: v.numberInSurah, wordIndex, text });
      });
    }
    return out;
  }, [passageVerses, parsedByAyah]);

  const handleStart = () => {
    if (!bundle) return;
    setAwardedSession(false);
    tilawa.startCheck(target.surahNumber, target.fromAyah, target.toAyah, {
      targetWords,
      onIssueConfirmed: (issue) => {
        const arabicWord =
          parsedByAyah.get(issue.ayah)?.plainWords[issue.wordIndex] ?? '';
        onRecordWeakWord({
          surahNumber: issue.surah,
          ayahNumber: issue.ayah,
          surahEnglishName: bundle.meta.englishName,
          wordIndex: issue.wordIndex,
          arabicWord,
          errorType: issue.title,
        });
      },
    });
  };

  const progressPct =
    totalWords > 0 ? Math.min(100, Math.round((reachedWords / totalWords) * 100)) : 0;

  return (
    <div className="mx-auto max-w-4xl px-4 pb-24 pt-6 sm:px-6 lg:px-8">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center gap-4 pb-5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-[#E4E0D6] border-b-[3px] bg-[#FFFFFF] text-[#5A5D56] cursor-pointer hover:text-[#171916]"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-[#1D7A4E]">Full Recitation Check</p>
          <h1 className="truncate font-display text-2xl font-bold text-[#171916] sm:text-3xl">
            {bundle ? bundle.meta.englishName : target.title}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => onTogglePin(target.surahNumber)}
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
            isPinned
              ? 'border-[#1D7A4E] bg-[#EAF5EF] text-[#1D7A4E]'
              : 'border-[#E4E0D6] bg-[#FFFFFF] text-[#5A5D56] hover:border-[#1D7A4E]/40 hover:text-[#171916]'
          }`}
        >
          <Bookmark className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`} />
          {isPinned ? 'Pinned to Path' : 'Pin to Path'}
        </button>
      </div>

      {loading && (
        <div className="rounded-2xl border-2 border-[#E4E0D6] bg-[#FFFFFF] p-16 text-center">
          <p className="font-display text-2xl text-[#171916]">
            Loading verses and Tajweed…
          </p>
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

      {!loading && !error && bundle && (
        <div className="space-y-5">
          {/* Controls & Live Status Card */}
          <section className="sticky top-[68px] z-10 rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#171916]">
                  Verses {target.fromAyah}–{target.toAyah}{' '}
                  <span className="font-mono text-xs font-normal text-[#787A72] tabular-nums">
                    ({reachedWords}/{totalWords} words tracked)
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-[#5A5D56]">
                  {tilawa.status === 'listening'
                    ? tilawa.trackerState === 'locked'
                      ? 'Following your recitation across verses…'
                      : 'Listening — recite steadily from verse ' + target.fromAyah + '.'
                    : tilawa.engine === 'browser'
                      ? 'Using Browser Arabic voice (instant, no download).'
                      : tilawa.isReady
                        ? 'Offline Tajweed model ready.'
                        : tilawa.isPreloading
                          ? tilawa.loadLabel || `Preparing model… ${tilawa.loadPct}%`
                          : 'Recite straight through to track accuracy and save tricky words.'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowTajweed((v) => !v)}
                  className={`min-h-[42px] rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                    showTajweed
                      ? 'border-[#1D7A4E]/40 bg-[#EAF5EF] text-[#1D7A4E]'
                      : 'border-[#DDD8CE] bg-[#F9F8F5] text-[#5A5D56]'
                  }`}
                >
                  Tajweed: {showTajweed ? 'On' : 'Off'}
                </button>

                {tilawa.status === 'listening' ? (
                  <button
                    type="button"
                    onClick={tilawa.stopCheck}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border-b-[4px] border-[#992F24] bg-[#C84336] px-5 py-2 text-sm font-bold text-white cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    Stop &amp; Score
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStart}
                    disabled={tilawa.status === 'loading-model' || tilawa.status === 'stopping'}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border-b-[4px] border-[#155B3A] bg-[#1D7A4E] px-5 py-2 text-sm font-bold text-white cursor-pointer hover:bg-[#16643F] disabled:opacity-50"
                  >
                    <Mic className="h-4 w-4" />
                    {tilawa.status === 'done' ? 'Check Again' : 'Start Full Check'}
                  </button>
                )}
              </div>
            </div>

            {/* Clean Engine Toggle */}
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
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

            {/* Passage progress bar */}
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#EFECE5]">
              <div
                className="h-full rounded-full bg-[#1D7A4E] transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {tilawa.status === 'loading-model' && (
              <div className="mt-3 space-y-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EAE6DC]">
                  <div
                    className="h-full rounded-full bg-[#2563EB] transition-all duration-200"
                    style={{ width: `${tilawa.loadPct}%` }}
                  />
                </div>
                <p className="text-xs text-[#5A5D56] tabular-nums">{tilawa.loadLabel}</p>
              </div>
            )}

            {tilawa.status === 'listening' && (
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#EAE6DC]">
                <div
                  className="h-full rounded-full bg-[#1D7A4E] transition-all duration-75"
                  style={{ width: `${Math.max(4, tilawa.levelPct)}%` }}
                />
              </div>
            )}

            {tilawa.engine === 'browser' && tilawa.liveTranscript && (
              <p
                dir="rtl"
                className="mt-2.5 truncate rounded-xl bg-[#F6F4EE] px-3 py-1.5 font-arabic text-lg text-[#171916]"
              >
                {tilawa.liveTranscript}
              </p>
            )}

            {tilawa.errorMessage && (
              <p className="mt-3 rounded-xl bg-[#FDF2F2] px-4 py-2 text-xs text-[#992F24]">
                {tilawa.errorMessage}
              </p>
            )}
          </section>

          {/* Completion Score Card */}
          {scoreSummary && (
            <section className="rounded-2xl border-2 border-[#C8DFD3] bg-[#F2F8F5] p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-b-[4px] border-[#155B3A] bg-[#1D7A4E] text-white">
                    <Check className="h-7 w-7 stroke-[2.5]" />
                  </div>
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#171916]">
                      {reachedWords === 0
                        ? 'No verses tracked yet'
                        : `${scoreSummary.accuracyPct}% accuracy`}
                    </h2>
                    <p className="text-sm text-[#4A5048] tabular-nums">
                      {reachedWords}/{totalWords} words tracked ·{' '}
                      {tilawa.issues.length === 0
                        ? 'no mistakes flagged'
                        : `${tilawa.issues.length} note${tilawa.issues.length === 1 ? '' : 's'} flagged`}
                      {scoreSummary.xp > 0 ? ` · +${scoreSummary.xp} XP earned` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleStart}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-[#1D7A4E] bg-[#FFFFFF] px-4 py-2 text-xs font-bold text-[#1D7A4E] cursor-pointer hover:bg-[#EAF5EF]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Try Again
                  </button>
                  <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-4 py-2 text-xs font-bold text-white cursor-pointer hover:bg-[#16643F]"
                  >
                    Done
                  </button>
                </div>
              </div>

              {tilawa.issues.length > 0 && (
                <div className="mt-5 space-y-2 border-t border-[#C8DFD3] pt-4">
                  <p className="text-xs font-semibold text-[#155B3A]">
                    Flagged moments (confirmed ones are saved to Tricky Words in Review):
                  </p>
                  {tilawa.issues.map((issue) => {
                    const word = parsedByAyah.get(issue.ayah)?.plainWords[issue.wordIndex];
                    return (
                      <div
                        key={issue.id}
                        className={`rounded-xl border px-4 py-2.5 text-xs ${
                          issue.kind === 'memorization'
                            ? 'border-[#C84336]/30 bg-[#FDF2F2] text-[#7F241B]'
                            : 'border-[#D9681A]/30 bg-[#FEF6EE] text-[#8B410D]'
                        }`}
                      >
                        <p className="font-bold">
                          Verse {issue.ayah} · {issue.title}
                          {word && (
                            <span className="ml-2 font-arabic text-base font-normal">
                              {word}
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5">
                          {issue.tip}
                          {issue.maddNote ? ` (${issue.maddNote})` : ''}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Full Passage Verses */}
          <div className="space-y-4">
            {passageVerses.map((verse) => {
              const parsed = parsedByAyah.get(verse.numberInSurah);
              if (!parsed) return null;
              const isCurrentAyah =
                tilawa.status === 'listening' &&
                tilawa.activeLocation?.ayah === verse.numberInSurah;
              const maxReached = tilawa.reachedByAyah[verse.numberInSurah] ?? -1;

              return (
                <section
                  key={verse.reference}
                  ref={(node) => {
                    if (node) ayahRefs.current.set(verse.numberInSurah, node);
                    else ayahRefs.current.delete(verse.numberInSurah);
                  }}
                  className={`rounded-2xl border-2 border-b-[4px] bg-[#FFFFFF] px-5 py-6 transition-colors sm:px-8 ${
                    isCurrentAyah ? 'border-[#1D7A4E]' : 'border-[#E4E0D6]'
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between text-xs text-[#787A72]">
                    <span className="font-mono tabular-nums">
                      Verse {verse.numberInSurah}
                    </span>
                    {maxReached >= parsed.plainWords.length - 1 && (
                      <span className="font-semibold text-[#1D7A4E]">Reached</span>
                    )}
                  </div>

                  <div
                    dir="rtl"
                    className="flex flex-wrap justify-start gap-x-2.5 gap-y-3 font-arabic text-[2rem] leading-[2.1] text-[#171916] sm:text-[2.35rem]"
                  >
                    {parsed.segmentsByWord.map((segments, idx) => {
                      const wordIssue = issueByAyahWord.get(`${verse.numberInSurah}:${idx}`);
                      const isActiveWord =
                        isCurrentAyah && tilawa.activeLocation?.wordIndex === idx;
                      const isPassed =
                        maxReached >= 0 && idx <= maxReached && !wordIssue;

                      const wordBg = wordIssue
                        ? wordIssue.kind === 'memorization'
                          ? 'bg-[#C84336]/14 underline decoration-[#C84336] decoration-2 underline-offset-8'
                          : 'bg-[#D9681A]/14 underline decoration-[#D9681A] decoration-2 underline-offset-8'
                        : isActiveWord
                          ? 'bg-[#1D7A4E]/18 ring-2 ring-[#1D7A4E]'
                          : isPassed
                            ? 'bg-[#1D7A4E]/8'
                            : '';

                      return (
                        <span
                          key={`${verse.reference}-${idx}`}
                          title={
                            wordIssue ? `${wordIssue.title}: ${wordIssue.tip}` : undefined
                          }
                          className={`rounded-lg px-1 transition-colors ${wordBg}`}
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
                        </span>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
