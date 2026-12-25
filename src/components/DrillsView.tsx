import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Eye,
  Flame,
  Infinity as InfinityIcon,
  Lightbulb,
  RotateCcw,
  Volume2,
  X,
} from 'lucide-react';
import { ESSENTIAL_SURAH_NUMBERS } from '../data/catalog';
import { getFirstLetterHint } from '../lib/arabicWords';
import {
  DIFFICULTY_LABELS,
  generateBatch,
  generateNextQuestion,
  getDifficultyTier,
  QUESTION_KIND_LABELS,
  type DrillMode,
  type DrillQuestion,
  type QuestionKind,
} from '../lib/drillGenerator';
import { fetchSurahBundle } from '../lib/quranApi';
import type { SurahBundle, SurahMeta, WeakWordRecord } from '../types/hifz';

type RoundLength = 5 | 10 | 'endless';

interface DrillsViewProps {
  surahs: SurahMeta[];
  pinnedSurahs: number[];
  reciterId: string;
  weakWords?: WeakWordRecord[];
  onAwardXp: (xp: number) => void;
  onRecordWeakWord: (params: {
    surahNumber: number;
    ayahNumber: number;
    surahEnglishName: string;
    wordIndex: number;
    arabicWord: string;
    errorType: string;
  }) => void;
}

const MODE_OPTIONS: Array<{ id: DrillMode; label: string }> = [
  { id: 'mix', label: 'Mix All' },
  { id: 'order', label: 'Order' },
  { id: 'blank', label: 'Blanks' },
  { id: 'listen', label: 'Listen' },
  { id: 'meaning', label: 'Meaning' },
  { id: 'tajweed', label: 'Tajweed' },
  { id: 'next', label: 'Next' },
  { id: 'recall', label: 'Recall' },
];

const LENGTH_OPTIONS: Array<{ value: RoundLength; label: string }> = [
  { value: 5, label: '5' },
  { value: 10, label: '10' },
  { value: 'endless', label: 'Endless' },
];

export function DrillsView({
  surahs,
  pinnedSurahs,
  reciterId,
  weakWords = [],
  onAwardXp,
  onRecordWeakWord,
}: DrillsViewProps) {
  const defaultSurahOptions = useMemo(() => {
    const preferred = Array.from(new Set([...pinnedSurahs, ...ESSENTIAL_SURAH_NUMBERS]));
    return preferred
      .map((num) => surahs.find((s) => s.number === num))
      .filter((s): s is SurahMeta => Boolean(s));
  }, [surahs, pinnedSurahs]);

  const [selectedSurah, setSelectedSurah] = useState<number>(1);
  const [focusAyah, setFocusAyah] = useState<number | null>(null);
  const [mode, setMode] = useState<DrillMode>('mix');
  const [roundLength, setRoundLength] = useState<RoundLength>(5);

  const [bundle, setBundle] = useState<SurahBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Session state
  const [currentQ, setCurrentQ] = useState<DrillQuestion | null>(null);
  const [queue, setQueue] = useState<DrillQuestion[]>([]);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [xpEarned, setXpEarned] = useState(0);
  const [finished, setFinished] = useState(false);
  const [kindStats, setKindStats] = useState<
    Partial<Record<QuestionKind, { correct: number; total: number }>>
  >({});

  // Anti-repetition memory
  const recentSignaturesRef = useRef<string[]>([]);
  const lastKindRef = useRef<QuestionKind | null>(null);
  const kindMissCountsRef = useRef<Partial<Record<QuestionKind, number>>>({});

  // Per-question interaction state
  const [pickedTiles, setPickedTiles] = useState<Array<{ id: string; text: string }>>([]);
  const [blankAnswers, setBlankAnswers] = useState<Record<number, string>>({});
  const [activeBlankPos, setActiveBlankPos] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [revealedRecall, setRevealedRecall] = useState(false);
  const [hintUsed, setHintUsed] = useState(false);
  const [eliminatedChoices, setEliminatedChoices] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<'correct' | 'wrong' | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const resetQuestionUI = useCallback(() => {
    audioRef.current?.pause();
    setPickedTiles([]);
    setBlankAnswers({});
    setActiveBlankPos(0);
    setSelectedChoice(null);
    setRevealedRecall(false);
    setHintUsed(false);
    setEliminatedChoices(new Set());
    setResult(null);
  }, []);

  const resetSessionStats = useCallback(() => {
    setAnsweredCount(0);
    setCorrectCount(0);
    setStreak(0);
    setBestStreak(0);
    setXpEarned(0);
    setFinished(false);
    setKindStats({});
    recentSignaturesRef.current = [];
    lastKindRef.current = null;
    kindMissCountsRef.current = {};
  }, []);

  const buildSingleNext = useCallback(
    (data: SurahBundle, currentStreak: number, targetAyah: number | null, drillMode: DrillMode) => {
      const q = generateNextQuestion({
        surahNumber: data.meta.number,
        surahEnglishName: data.meta.englishName,
        verses: data.verses,
        mode: drillMode,
        focusAyah: targetAyah,
        streak: currentStreak,
        recentSignatures: recentSignaturesRef.current,
        lastKind: lastKindRef.current,
        kindMissCounts: kindMissCountsRef.current,
        weakWords,
      });
      if (q) {
        recentSignaturesRef.current = [...recentSignaturesRef.current.slice(-16), q.signature];
        lastKindRef.current = q.kind;
      }
      return q;
    },
    [weakWords]
  );

  const startSession = useCallback(
    (
      data: SurahBundle,
      drillMode: DrillMode,
      targetAyah: number | null,
      length: RoundLength
    ) => {
      resetQuestionUI();
      resetSessionStats();

      if (length === 'endless') {
        setQueue([]);
        const first = generateNextQuestion({
          surahNumber: data.meta.number,
          surahEnglishName: data.meta.englishName,
          verses: data.verses,
          mode: drillMode,
          focusAyah: targetAyah,
          streak: 0,
          recentSignatures: [],
          lastKind: null,
          kindMissCounts: {},
          weakWords,
        });
        if (first) {
          recentSignaturesRef.current = [first.signature];
          lastKindRef.current = first.kind;
        }
        setCurrentQ(first);
      } else {
        const batch = generateBatch(
          {
            surahNumber: data.meta.number,
            surahEnglishName: data.meta.englishName,
            verses: data.verses,
            mode: drillMode,
            focusAyah: targetAyah,
            streak: 0,
            kindMissCounts: {},
            weakWords,
          },
          length
        );
        setCurrentQ(batch[0] ?? null);
        setQueue(batch.slice(1));
      }
    },
    [resetQuestionUI, resetSessionStats, weakWords]
  );

  // Fetch chapter bundle whenever selected chapter or reciter changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchSurahBundle(selectedSurah, reciterId)
      .then((data) => {
        if (cancelled) return;
        setBundle(data);
        const validAyah =
          focusAyah && focusAyah <= data.meta.numberOfAyahs ? focusAyah : null;
        if (validAyah !== focusAyah) setFocusAyah(validAyah);
        startSession(data, mode, validAyah, roundLength);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load chapter for drills.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Restart session when surah or reciter changes; mode/ayah/length handled separately below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSurah, reciterId]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  const handleRestartWith = (
    nextMode: DrillMode,
    nextAyah: number | null,
    nextLength: RoundLength
  ) => {
    setMode(nextMode);
    setFocusAyah(nextAyah);
    setRoundLength(nextLength);
    if (bundle) {
      startSession(bundle, nextMode, nextAyah, nextLength);
    }
  };

  const playQuestionAudio = () => {
    if (!currentQ?.audioUrl || !audioRef.current) return;
    audioRef.current.currentTime = 0;
    audioRef.current.play().catch(() => undefined);
  };

  const recordOutcome = (
    isCorrect: boolean,
    wrongWord?: { index: number; text: string; type: string }
  ) => {
    if (!currentQ) return;
    setResult(isCorrect ? 'correct' : 'wrong');
    setAnsweredCount((c) => c + 1);
    setKindStats((prev) => {
      const cur = prev[currentQ.kind] ?? { correct: 0, total: 0 };
      return {
        ...prev,
        [currentQ.kind]: {
          correct: cur.correct + (isCorrect ? 1 : 0),
          total: cur.total + 1,
        },
      };
    });

    if (isCorrect) {
      const nextStreak = streak + 1;
      const bonus = nextStreak >= 5 ? 3 : 2;
      setCorrectCount((c) => c + 1);
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setXpEarned((x) => x + bonus);
      onAwardXp(bonus);
    } else {
      setStreak(0);
      kindMissCountsRef.current = {
        ...kindMissCountsRef.current,
        [currentQ.kind]: (kindMissCountsRef.current[currentQ.kind] ?? 0) + 1,
      };
      if (wrongWord) {
        onRecordWeakWord({
          surahNumber: currentQ.surahNumber,
          ayahNumber: currentQ.ayahNumber,
          surahEnglishName: currentQ.surahEnglishName,
          wordIndex: wrongWord.index,
          arabicWord: wrongWord.text,
          errorType: wrongWord.type,
        });
      }
    }
  };

  const handleCheckOrder = () => {
    if (!currentQ?.orderedWords || result) return;
    const expected = currentQ.orderedWords;
    const isCorrect =
      pickedTiles.length === expected.length &&
      pickedTiles.every((t, idx) => t.text === expected[idx]);
    const mismatchIdx = pickedTiles.findIndex((t, idx) => t.text !== expected[idx]);
    recordOutcome(
      isCorrect,
      !isCorrect && mismatchIdx >= 0
        ? {
            index: (currentQ.sliceOffset ?? 0) + mismatchIdx,
            text: expected[mismatchIdx] ?? '',
            type: 'Missed in Word Order',
          }
        : undefined
    );
  };

  const handlePickBlank = (word: string) => {
    if (!currentQ?.orderedWords || !currentQ.blankIndices || result) return;
    const slotIdx = currentQ.blankIndices[activeBlankPos];
    if (slotIdx === undefined) return;

    const updatedAnswers = { ...blankAnswers, [slotIdx]: word };
    setBlankAnswers(updatedAnswers);

    if (activeBlankPos + 1 < currentQ.blankIndices.length) {
      setActiveBlankPos((p) => p + 1);
      setEliminatedChoices(new Set());
      setHintUsed(false);
      return;
    }

    // All blank slots filled — grade them together
    const firstWrongSlot = currentQ.blankIndices.find(
      (idx) => updatedAnswers[idx] !== currentQ.orderedWords?.[idx]
    );
    const isCorrect = firstWrongSlot === undefined;
    recordOutcome(
      isCorrect,
      !isCorrect
        ? {
            index: firstWrongSlot,
            text: currentQ.orderedWords[firstWrongSlot] ?? '',
            type: 'Missed in Fill Blank',
          }
        : undefined
    );
  };

  const handlePickChoice = (choiceId: string) => {
    if (!currentQ?.correctChoiceId || result) return;
    setSelectedChoice(choiceId);
    const isCorrect = choiceId === currentQ.correctChoiceId;
    const wrongWord =
      !isCorrect && currentQ.kind === 'listen' && currentQ.orderedWords && currentQ.blankIndices
        ? {
            index: currentQ.blankIndices[0],
            text: currentQ.orderedWords[currentQ.blankIndices[0]] ?? '',
            type: 'Missed in Listen Drill',
          }
        : undefined;
    recordOutcome(isCorrect, wrongWord);
  };

  const handleUseHint = () => {
    if (!currentQ || result || hintUsed) return;
    setHintUsed(true);

    // For multiple choice or blank questions, gently eliminate 1 wrong option
    if (currentQ.kind === 'blank' && currentQ.blankIndices && currentQ.orderedWords) {
      const slotIdx = currentQ.blankIndices[activeBlankPos];
      const answer = currentQ.orderedWords[slotIdx];
      const opts = currentQ.blankChoicesBySlot?.[slotIdx] ?? [];
      const wrong = opts.find((o) => o !== answer);
      if (wrong) {
        setEliminatedChoices(new Set([wrong]));
      }
      return;
    }

    if (currentQ.choices && currentQ.correctChoiceId) {
      const wrong = currentQ.choices.find((c) => c.id !== currentQ.correctChoiceId);
      if (wrong) {
        setEliminatedChoices(new Set([wrong.id]));
      }
    }
  };

  const handleFinishSession = () => {
    audioRef.current?.pause();
    const finishBonus = answeredCount > 0 ? 5 : 0;
    if (finishBonus > 0) {
      setXpEarned((x) => x + finishBonus);
      onAwardXp(finishBonus);
    }
    setFinished(true);
  };

  const handleAdvance = () => {
    if (!bundle) return;
    if (roundLength === 'endless') {
      resetQuestionUI();
      const next = buildSingleNext(bundle, streak, focusAyah, mode);
      setCurrentQ(next);
      return;
    }

    if (queue.length === 0) {
      handleFinishSession();
      return;
    }

    resetQuestionUI();
    setCurrentQ(queue[0]);
    setQueue((prev) => prev.slice(1));
  };

  const availableTiles = useMemo(() => {
    if (!currentQ?.shuffledTiles) return [];
    const usedIds = new Set(pickedTiles.map((t) => t.id));
    return currentQ.shuffledTiles.filter((t) => !usedIds.has(t.id));
  }, [currentQ, pickedTiles]);

  const activeBlankSlot = currentQ?.blankIndices?.[activeBlankPos];
  const difficulty = getDifficultyTier(streak);
  const accuracyPct =
    answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
  const progressPct =
    roundLength === 'endless'
      ? Math.min(100, 12 + (streak % 10) * 9)
      : Math.round((answeredCount / roundLength) * 100);

  const nextOrderHint =
    currentQ?.kind === 'order' && currentQ.orderedWords && hintUsed
      ? getFirstLetterHint(currentQ.orderedWords[pickedTiles.length] ?? '')
      : null;

  const canShowHint =
    Boolean(currentQ) &&
    !result &&
    !hintUsed &&
    (currentQ?.kind === 'order' ||
      currentQ?.kind === 'blank' ||
      currentQ?.kind === 'listen' ||
      currentQ?.kind === 'meaning' ||
      currentQ?.kind === 'tajweed' ||
      currentQ?.kind === 'next');

  return (
    <section className="mx-auto max-w-3xl px-4 pb-24 pt-6 sm:px-6 sm:pt-8 lg:px-8">
      {currentQ?.audioUrl && (
        <audio ref={audioRef} src={currentQ.audioUrl} preload="metadata" />
      )}

      <div className="border-b border-[#DDD8CE] pb-5">
        <p className="text-xs font-semibold text-[#1D7A4E]">Quick Drills</p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#171916] [text-wrap:balance] sm:text-4xl">
          Practice every ayah deeply.
        </h1>
        <p className="mt-1.5 text-sm text-[#585A54]">
          Seven adaptive drill formats — word order, multi-blanks, audio, meaning, Tajweed rules, verse chains, and active recall.
        </p>
      </div>

      {/* Mode Selector Bar */}
      <div className="mt-5 space-y-3">
        <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-[#EFECE6] p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {MODE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleRestartWith(opt.id, focusAyah, roundLength)}
              className={`min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                mode === opt.id
                  ? 'bg-[#FFFFFF] text-[#1D7A4E] shadow-xs'
                  : 'text-[#5A5D56] hover:text-[#171916]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Chapter + Single Ayah Focus + Round Length / Endless */}
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Choose chapter for drills"
            value={selectedSurah}
            onChange={(e) => {
              setFocusAyah(null);
              setSelectedSurah(Number(e.target.value));
            }}
            className="min-h-[38px] max-w-[200px] flex-1 rounded-xl border border-[#DDD8CE] bg-[#FFFFFF] px-3 py-1 text-xs font-semibold text-[#171916] cursor-pointer focus:border-[#1D7A4E] focus:outline-none sm:flex-none"
          >
            {(defaultSurahOptions.length > 0 ? defaultSurahOptions : surahs.slice(0, 15)).map(
              (s) => (
                <option key={s.number} value={s.number}>
                  {s.number}. {s.englishName}
                </option>
              )
            )}
            {surahs.length > 0 && (
              <optgroup label="All chapters">
                {surahs.map((s) => (
                  <option key={`all-${s.number}`} value={s.number}>
                    {s.number}. {s.englishName}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          <select
            aria-label="Focus on a single ayah or entire chapter"
            value={focusAyah ?? 'all'}
            onChange={(e) => {
              const val = e.target.value;
              handleRestartWith(mode, val === 'all' ? null : Number(val), roundLength);
            }}
            disabled={!bundle}
            className="min-h-[38px] rounded-xl border border-[#DDD8CE] bg-[#FFFFFF] px-3 py-1 text-xs font-semibold text-[#171916] cursor-pointer focus:border-[#1D7A4E] focus:outline-none disabled:opacity-50"
          >
            <option value="all">
              All verses{bundle ? ` (1–${bundle.meta.numberOfAyahs})` : ''}
            </option>
            {bundle?.verses.map((v) => (
              <option key={v.reference} value={v.numberInSurah}>
                Ayah {v.numberInSurah} only
              </option>
            ))}
          </select>

          <div className="ml-auto inline-flex items-center rounded-xl bg-[#EFECE6] p-0.5">
            {LENGTH_OPTIONS.map((opt) => (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => handleRestartWith(mode, focusAyah, opt.value)}
                className={`inline-flex min-h-[34px] items-center gap-1 rounded-[10px] px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  roundLength === opt.value
                    ? 'bg-[#FFFFFF] text-[#171916] shadow-xs'
                    : 'text-[#5A5D56] hover:text-[#171916]'
                }`}
              >
                {opt.value === 'endless' && <InfinityIcon className="h-3.5 w-3.5" aria-hidden="true" />}
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading && (
        <div className="mt-6 rounded-2xl border border-[#E4E0D6] bg-[#FFFFFF] p-14 text-center">
          <p className="font-display text-xl text-[#171916]">Preparing your drills…</p>
        </div>
      )}

      {!loading && error && (
        <div className="mt-6 rounded-2xl border border-[#E4E0D6] bg-[#FFFFFF] p-10 text-center">
          <p className="text-sm text-[#992F24]">{error}</p>
          <button
            type="button"
            onClick={() => {
              if (bundle) startSession(bundle, mode, focusAyah, roundLength);
            }}
            className="mt-4 min-h-[42px] rounded-xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-5 py-2 text-xs font-bold text-white cursor-pointer"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Session Summary */}
      {!loading && !error && finished && (
        <div className="mt-7 rounded-2xl border border-[#C8DFD3] bg-[#F2F8F5] p-7 sm:p-10">
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border-b-[4px] border-[#155B3A] bg-[#1D7A4E] text-white">
              <Check className="h-7 w-7 stroke-[2.5]" aria-hidden="true" />
            </div>
            <h2 className="mt-4 font-display text-3xl font-bold text-[#171916]">
              {correctCount}/{answeredCount} correct ({accuracyPct}%)
            </h2>
            <p className="mt-1.5 text-sm text-[#4A5048] tabular-nums">
              +{xpEarned} XP · Best streak {bestStreak} ·{' '}
              {bundle?.meta.englishName ?? `Chapter ${selectedSurah}`}
              {focusAyah !== null ? ` · Ayah ${focusAyah}` : ''}
            </p>
          </div>

          {Object.keys(kindStats).length > 0 && (
            <div className="mx-auto mt-6 max-w-md divide-y divide-[#D6E6DC] rounded-xl border border-[#D6E6DC] bg-[#FFFFFF] px-4 py-1">
              {(Object.entries(kindStats) as Array<[QuestionKind, { correct: number; total: number }]>).map(
                ([kind, stat]) => {
                  const pct = Math.round((stat.correct / stat.total) * 100);
                  return (
                    <div
                      key={kind}
                      className="flex items-center justify-between py-2.5 text-xs"
                    >
                      <span className="font-semibold text-[#171916]">
                        {QUESTION_KIND_LABELS[kind]}
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          pct >= 80
                            ? 'text-[#1D7A4E]'
                            : pct >= 50
                              ? 'text-[#9A6008]'
                              : 'text-[#9E3B2E]'
                        }`}
                      >
                        {stat.correct}/{stat.total} ({pct}%)
                      </span>
                    </div>
                  );
                }
              )}
            </div>
          )}

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => bundle && startSession(bundle, mode, focusAyah, roundLength)}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-6 py-2.5 text-sm font-bold text-white cursor-pointer hover:bg-[#16643F]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              New Round
            </button>
            {roundLength !== 'endless' && (
              <button
                type="button"
                onClick={() => handleRestartWith(mode, focusAyah, 'endless')}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#1D7A4E] bg-[#FFFFFF] px-5 py-2.5 text-sm font-semibold text-[#1D7A4E] cursor-pointer hover:bg-[#EAF5EF]"
              >
                <InfinityIcon className="h-4 w-4" aria-hidden="true" />
                Go Endless
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Drill Card */}
      {!loading && !error && !finished && currentQ && (
        <div className="mt-6 space-y-4">
          {/* Progress, Streak & Difficulty Metadata Row */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="h-2.5 min-w-[120px] flex-1 overflow-hidden rounded-full bg-[#E8E4DA]">
              <div
                className="h-full rounded-full bg-[#1D7A4E] transition-[width] duration-300"
                style={{ width: `${Math.max(5, progressPct)}%` }}
              />
            </div>

            <div className="flex items-center gap-3 text-xs text-[#5A5D56] tabular-nums">
              <span className="font-mono font-medium">
                {roundLength === 'endless'
                  ? `#${answeredCount + 1}`
                  : `${Math.min(answeredCount + 1, roundLength)}/${roundLength}`}
              </span>
              {streak > 0 && (
                <span className="inline-flex items-center gap-1 font-semibold text-[#B55414]">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  {streak}
                </span>
              )}
              <span className="text-[#787A72]">{DIFFICULTY_LABELS[difficulty]}</span>
              {roundLength === 'endless' && answeredCount > 0 && (
                <button
                  type="button"
                  onClick={handleFinishSession}
                  className="font-semibold text-[#1D7A4E] cursor-pointer hover:underline"
                >
                  Finish
                </button>
              )}
            </div>
          </div>

          <section className="rounded-2xl border border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] p-5 sm:p-8">
            {/* Clean Unboxed Question Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#787A72]">
              <p className="font-medium text-[#1D7A4E]">
                {QUESTION_KIND_LABELS[currentQ.kind]}
                <span className="mx-1.5 text-[#C5C1B6]" aria-hidden="true">
                  ·
                </span>
                <span className="font-normal text-[#5A5D56]">{currentQ.variantLabel}</span>
              </p>

              <div className="flex items-center gap-2.5">
                <span className="font-mono tabular-nums">
                  {currentQ.kind === 'listen' && !result
                    ? currentQ.surahEnglishName
                    : `${currentQ.surahEnglishName} · ${currentQ.ayahNumber}`}
                </span>
                {currentQ.audioUrl && currentQ.kind !== 'listen' && (
                  <button
                    type="button"
                    onClick={playQuestionAudio}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#DDD8CE] bg-[#F9F8F5] px-2.5 py-1 font-semibold text-[#171916] cursor-pointer hover:border-[#1D7A4E]/45 hover:text-[#1D7A4E]"
                  >
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Listen
                  </button>
                )}
              </div>
            </div>

            <h2 className="mt-2 text-base font-semibold text-[#171916] sm:text-lg">
              {currentQ.promptLabel}
            </h2>

            {/* 1. WORD ORDER (Full Verse or Phrase Slice) */}
            {currentQ.kind === 'order' && currentQ.orderedWords && (
              <div className="mt-5">
                <div
                  dir="rtl"
                  className="flex min-h-[82px] flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#D6D2C7] bg-[#F9F8F5] p-4"
                >
                  {pickedTiles.length === 0 ? (
                    <span className="text-xs text-[#8E9087]">
                      Tap the words below in right-to-left order
                    </span>
                  ) : (
                    pickedTiles.map((tile) => (
                      <button
                        key={tile.id}
                        type="button"
                        disabled={Boolean(result)}
                        onClick={() =>
                          setPickedTiles((prev) => prev.filter((t) => t.id !== tile.id))
                        }
                        className="rounded-xl border border-[#1D7A4E]/40 border-b-[3px] bg-[#EAF5EF] px-3.5 py-1.5 font-arabic text-2xl text-[#171916] cursor-pointer disabled:cursor-default"
                      >
                        {tile.text}
                      </button>
                    ))
                  )}
                </div>

                {nextOrderHint && (
                  <p className="mt-3 text-center text-xs text-[#5A5D56]">
                    Next word starts with{' '}
                    <span dir="rtl" className="font-arabic text-lg font-bold text-[#1D7A4E]">
                      {nextOrderHint}
                    </span>
                  </p>
                )}

                <div dir="rtl" className="mt-5 flex flex-wrap justify-center gap-2">
                  {availableTiles.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={Boolean(result)}
                      onClick={() => setPickedTiles((prev) => [...prev, tile])}
                      className="rounded-xl border border-[#DDD8CE] border-b-[3px] bg-[#FFFFFF] px-3.5 py-1.5 font-arabic text-2xl text-[#171916] cursor-pointer hover:border-[#1D7A4E] active:translate-y-[1px] disabled:opacity-50"
                    >
                      {tile.text}
                    </button>
                  ))}
                </div>

                {!result && (
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    {canShowHint && (
                      <button
                        type="button"
                        onClick={handleUseHint}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DDD8CE] bg-[#F9F8F5] px-4 py-2 text-xs font-semibold text-[#5A5D56] cursor-pointer hover:text-[#171916]"
                      >
                        <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                        Hint
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleCheckOrder}
                      disabled={pickedTiles.length !== currentQ.orderedWords.length}
                      className="min-h-[44px] rounded-xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-7 py-2 text-sm font-bold text-white cursor-pointer hover:bg-[#16643F] disabled:opacity-40"
                    >
                      Check Answer
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 2. FILL THE BLANK (1 or 2 Blanks in Sequence) */}
            {currentQ.kind === 'blank' &&
              currentQ.orderedWords &&
              currentQ.blankIndices &&
              currentQ.blankChoicesBySlot && (
                <div className="mt-5">
                  <div
                    dir="rtl"
                    className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-4 font-arabic text-3xl leading-[2.1] text-[#171916] sm:text-4xl"
                  >
                    {currentQ.orderedWords.map((w, idx) => {
                      const slotPos = currentQ.blankIndices!.indexOf(idx);
                      if (slotPos === -1) return <span key={idx}>{w}</span>;

                      const chosenWord = blankAnswers[idx];
                      const isActive = !result && slotPos === activeBlankPos;
                      const isSlotRight = result && chosenWord === w;
                      const isSlotWrong = result && chosenWord !== w;

                      return (
                        <span
                          key={idx}
                          className={`inline-block min-w-[4.5rem] rounded-xl border-2 px-3 py-0.5 text-center transition-colors ${
                            isSlotRight
                              ? 'border-[#1D7A4E] bg-[#EAF5EF] text-[#155B3A]'
                              : isSlotWrong
                                ? 'border-[#C84336] bg-[#FDF2F2] text-[#992F24]'
                                : isActive
                                  ? 'border-[#1D7A4E] bg-[#F2F8F5] text-[#171916]'
                                  : chosenWord
                                    ? 'border-[#C8DFD3] bg-[#F9F8F5] text-[#171916]'
                                    : 'border-dashed border-[#CFCAC0] bg-[#F9F8F5] text-transparent'
                          }`}
                        >
                          {result ? w : chosenWord ?? 'ـــ'}
                        </span>
                      );
                    })}
                  </div>

                  {!result && currentQ.blankIndices.length > 1 && (
                    <p className="mt-3 text-center text-xs text-[#787A72] tabular-nums">
                      Picking blank {activeBlankPos + 1} of {currentQ.blankIndices.length}
                    </p>
                  )}

                  {activeBlankSlot !== undefined && (
                    <div className="mt-6 grid grid-cols-2 gap-3" dir="rtl">
                      {(currentQ.blankChoicesBySlot[activeBlankSlot] ?? []).map((choice) => {
                        const isEliminated = eliminatedChoices.has(choice) && !result;
                        const isPicked = blankAnswers[activeBlankSlot] === choice;
                        const isCorrectWord =
                          currentQ.orderedWords?.[activeBlankSlot] === choice;
                        const style = result
                          ? isCorrectWord
                            ? 'border-[#1D7A4E] bg-[#EAF5EF] text-[#155B3A]'
                            : isPicked
                              ? 'border-[#C84336] bg-[#FDF2F2] text-[#992F24]'
                              : 'border-[#E4E0D6] bg-[#FFFFFF] opacity-55'
                          : isEliminated
                            ? 'border-[#EFECE5] bg-[#F9F8F5] opacity-35 line-through'
                            : 'border-[#DDD8CE] bg-[#FFFFFF] hover:border-[#1D7A4E]';
                        return (
                          <button
                            key={choice}
                            type="button"
                            disabled={Boolean(result) || isEliminated}
                            onClick={() => handlePickBlank(choice)}
                            className={`min-h-[58px] rounded-2xl border border-b-[3px] px-4 py-2 font-arabic text-2xl cursor-pointer transition-colors ${style}`}
                          >
                            {choice}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

            {/* 3. LISTEN & IDENTIFY (Full Verse or Audio Missing Word) */}
            {currentQ.kind === 'listen' && currentQ.choices && (
              <div className="mt-5">
                <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#D6D2C7] bg-[#F9F8F5] px-5 py-7 text-center">
                  <button
                    type="button"
                    onClick={playQuestionAudio}
                    disabled={!currentQ.audioUrl}
                    className="inline-flex min-h-[50px] items-center gap-2.5 rounded-2xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-7 py-2.5 text-sm font-bold text-white cursor-pointer hover:bg-[#16643F] disabled:opacity-45"
                  >
                    <Volume2 className="h-5 w-5" aria-hidden="true" />
                    Play Verse Audio
                  </button>

                  {currentQ.orderedWords && currentQ.blankIndices && (
                    <div
                      dir="rtl"
                      className="mt-5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-2 font-arabic text-3xl leading-[1.9] text-[#171916]"
                    >
                      {currentQ.orderedWords.map((w, idx) =>
                        idx === currentQ.blankIndices?.[0] ? (
                          <span
                            key={idx}
                            className="inline-block min-w-[4rem] rounded-lg border-2 border-dashed border-[#1D7A4E]/60 bg-[#FFFFFF] px-2.5 text-center text-[#1D7A4E]"
                          >
                            {result ? w : '؟'}
                          </span>
                        ) : (
                          <span key={idx}>{w}</span>
                        )
                      )}
                    </div>
                  )}

                  {result && currentQ.translation && (
                    <p className="mt-3 max-w-md text-xs italic text-[#4A5048]">
                      “{currentQ.translation}”
                    </p>
                  )}
                </div>

                <div
                  className={`mt-5 ${
                    currentQ.blankIndices ? 'grid grid-cols-2 gap-3' : 'space-y-2.5'
                  }`}
                  dir={currentQ.blankIndices ? 'rtl' : undefined}
                >
                  {currentQ.choices.map((choice) => {
                    const isAnswer = choice.id === currentQ.correctChoiceId;
                    const isPicked = selectedChoice === choice.id;
                    const isEliminated = eliminatedChoices.has(choice.id) && !result;
                    const style = result
                      ? isAnswer
                        ? 'border-[#1D7A4E] bg-[#EAF5EF] text-[#155B3A]'
                        : isPicked
                          ? 'border-[#C84336] bg-[#FDF2F2] text-[#992F24]'
                          : 'border-[#E4E0D6] bg-[#FFFFFF] opacity-55'
                      : isEliminated
                        ? 'border-[#EFECE5] bg-[#F9F8F5] opacity-35'
                        : 'border-[#DDD8CE] bg-[#FFFFFF] hover:border-[#1D7A4E]';
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={Boolean(result) || isEliminated}
                        onClick={() => handlePickChoice(choice.id)}
                        className={`w-full rounded-2xl border border-b-[3px] px-5 py-3.5 cursor-pointer transition-colors ${
                          currentQ.blankIndices ? 'text-center' : 'text-right'
                        } ${style}`}
                      >
                        <p
                          dir="rtl"
                          className="font-arabic text-2xl leading-[1.9] text-[#171916]"
                        >
                          {choice.arabic ?? choice.label}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4. MEANING MATCH (Arabic <-> English) */}
            {currentQ.kind === 'meaning' && currentQ.choices && (
              <div className="mt-5">
                <div className="rounded-2xl bg-[#F9F8F5] px-5 py-6 text-center">
                  {currentQ.promptIsArabic ? (
                    <p
                      dir="rtl"
                      className="font-arabic text-3xl leading-[2] text-[#171916]"
                    >
                      {currentQ.promptArabic}
                    </p>
                  ) : (
                    <p className="font-display text-xl leading-relaxed text-[#171916]">
                      “{currentQ.promptText}”
                    </p>
                  )}
                </div>

                <div className="mt-5 space-y-2.5">
                  {currentQ.choices.map((choice) => {
                    const isAnswer = choice.id === currentQ.correctChoiceId;
                    const isPicked = selectedChoice === choice.id;
                    const isEliminated = eliminatedChoices.has(choice.id) && !result;
                    const style = result
                      ? isAnswer
                        ? 'border-[#1D7A4E] bg-[#EAF5EF] text-[#155B3A]'
                        : isPicked
                          ? 'border-[#C84336] bg-[#FDF2F2] text-[#992F24]'
                          : 'border-[#E4E0D6] bg-[#FFFFFF] opacity-55'
                      : isEliminated
                        ? 'border-[#EFECE5] bg-[#F9F8F5] opacity-35'
                        : 'border-[#DDD8CE] bg-[#FFFFFF] hover:border-[#1D7A4E]';
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={Boolean(result) || isEliminated}
                        onClick={() => handlePickChoice(choice.id)}
                        className={`w-full rounded-2xl border border-b-[3px] px-5 py-3.5 cursor-pointer transition-colors ${
                          choice.arabic ? 'text-right' : 'text-left'
                        } ${style}`}
                      >
                        {choice.arabic ? (
                          <p
                            dir="rtl"
                            className="font-arabic text-2xl leading-[1.9] text-[#171916]"
                          >
                            {choice.arabic}
                          </p>
                        ) : (
                          <p className="text-sm leading-relaxed text-[#171916]">
                            {choice.label}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 5. TAJWEED RULE SPOTTER */}
            {currentQ.kind === 'tajweed' &&
              currentQ.tajweedWordSegments &&
              currentQ.choices && (
                <div className="mt-5">
                  <div className="rounded-2xl border border-[#E4E0D6] bg-[#FFFDF8] px-5 py-8 text-center">
                    <p
                      dir="rtl"
                      className="font-arabic text-5xl leading-[1.8] text-[#171916] sm:text-6xl"
                    >
                      {currentQ.tajweedWordSegments.map((seg, i) => (
                        <span
                          key={i}
                          style={
                            seg.group === currentQ.tajweedTargetGroup && seg.color
                              ? { color: seg.color }
                              : undefined
                          }
                        >
                          {seg.text}
                        </span>
                      ))}
                    </p>
                    {result && currentQ.fullArabic && (
                      <p
                        dir="rtl"
                        className="mt-4 border-t border-[#EFEAE0] pt-3 font-arabic text-xl text-[#5A5D56]"
                      >
                        {currentQ.fullArabic}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-3">
                    {currentQ.choices.map((choice) => {
                      const isAnswer = choice.id === currentQ.correctChoiceId;
                      const isPicked = selectedChoice === choice.id;
                      const isEliminated = eliminatedChoices.has(choice.id) && !result;
                      const style = result
                        ? isAnswer
                          ? 'border-[#1D7A4E] bg-[#EAF5EF] text-[#155B3A]'
                          : isPicked
                            ? 'border-[#C84336] bg-[#FDF2F2] text-[#992F24]'
                            : 'border-[#E4E0D6] bg-[#FFFFFF] opacity-55'
                        : isEliminated
                          ? 'border-[#EFECE5] bg-[#F9F8F5] opacity-35'
                          : 'border-[#DDD8CE] bg-[#FFFFFF] hover:border-[#1D7A4E]';
                      return (
                        <button
                          key={choice.id}
                          type="button"
                          disabled={Boolean(result) || isEliminated}
                          onClick={() => handlePickChoice(choice.id)}
                          className={`min-h-[62px] rounded-2xl border border-b-[3px] px-4 py-3 text-center cursor-pointer transition-colors ${style}`}
                        >
                          <p className="text-sm font-bold text-[#171916]">
                            {choice.label}
                          </p>
                          {choice.sublabel && (
                            <p
                              className="mt-0.5 font-arabic text-base text-[#5A5D56]"
                              style={result && isAnswer && choice.color ? { color: choice.color } : undefined}
                            >
                              {choice.sublabel}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

            {/* 6. NEXT VERSE BRIDGE */}
            {currentQ.kind === 'next' && currentQ.choices && (
              <div className="mt-5">
                <div className="rounded-2xl bg-[#F9F8F5] px-5 py-6 text-center">
                  <p
                    dir="rtl"
                    className="font-arabic text-3xl leading-[2] text-[#171916]"
                  >
                    {currentQ.promptArabic}
                  </p>
                  {currentQ.translation && currentQ.variantLabel !== 'Ending bridge' && (
                    <p className="mt-2 text-xs text-[#5A5D56]">{currentQ.translation}</p>
                  )}
                </div>

                <div className="mt-5 space-y-2.5">
                  {currentQ.choices.map((choice) => {
                    const isAnswer = choice.id === currentQ.correctChoiceId;
                    const isPicked = selectedChoice === choice.id;
                    const isEliminated = eliminatedChoices.has(choice.id) && !result;
                    const style = result
                      ? isAnswer
                        ? 'border-[#1D7A4E] bg-[#EAF5EF] text-[#155B3A]'
                        : isPicked
                          ? 'border-[#C84336] bg-[#FDF2F2] text-[#992F24]'
                          : 'border-[#E4E0D6] bg-[#FFFFFF] opacity-55'
                      : isEliminated
                        ? 'border-[#EFECE5] bg-[#F9F8F5] opacity-35'
                        : 'border-[#DDD8CE] bg-[#FFFFFF] hover:border-[#1D7A4E]';
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={Boolean(result) || isEliminated}
                        onClick={() => handlePickChoice(choice.id)}
                        className={`w-full rounded-2xl border border-b-[3px] px-5 py-3.5 text-right cursor-pointer transition-colors ${style}`}
                      >
                        <p
                          dir="rtl"
                          className="font-arabic text-2xl leading-[1.9] text-[#171916]"
                        >
                          {choice.arabic}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 7. ACTIVE RECALL (First-letter skeleton / No-hint reveal) */}
            {currentQ.kind === 'recall' && currentQ.skeletonWords && (
              <div className="mt-5">
                <div className="rounded-2xl border border-[#E4E0D6] bg-[#FFFDF8] px-5 py-7 text-center">
                  {revealedRecall || result ? (
                    <>
                      <p
                        dir="rtl"
                        className="font-arabic text-3xl leading-[2.1] text-[#171916] sm:text-4xl"
                      >
                        {currentQ.fullArabic}
                      </p>
                      {currentQ.translation && (
                        <p className="mt-3 text-xs text-[#5A5D56]">{currentQ.translation}</p>
                      )}
                    </>
                  ) : difficulty === 'deep' ? (
                    <div className="py-4">
                      <p className="text-sm font-medium text-[#5A5D56]">
                        Recite {currentQ.surahEnglishName}, Ayah {currentQ.ayahNumber} completely from memory.
                      </p>
                      {currentQ.translation && (
                        <p className="mt-2 text-xs italic text-[#787A72]">
                          Meaning cue: “{currentQ.translation}”
                        </p>
                      )}
                    </div>
                  ) : (
                    <div
                      dir="rtl"
                      className="flex flex-wrap items-center justify-center gap-3 font-arabic text-3xl leading-[2] text-[#4A5048] sm:text-4xl"
                    >
                      {currentQ.skeletonWords.map((item, idx) => (
                        <span
                          key={idx}
                          className="rounded-lg bg-[#F3F1EC] px-3 py-0.5 text-[#5A5D56]"
                        >
                          {item.hint}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {!result && (
                  <div className="mt-5 flex flex-wrap justify-center gap-3">
                    {!revealedRecall ? (
                      <button
                        type="button"
                        onClick={() => setRevealedRecall(true)}
                        className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-6 py-2.5 text-sm font-bold text-white cursor-pointer hover:bg-[#16643F]"
                      >
                        <Eye className="h-4 w-4" aria-hidden="true" />
                        Reveal Verse
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            recordOutcome(false, {
                              index: 0,
                              text: currentQ.skeletonWords?.[0]?.full ?? '',
                              type: 'Missed in Active Recall',
                            })
                          }
                          className="min-h-[46px] rounded-xl border border-[#C84336] bg-[#FDF2F2] px-6 py-2 text-sm font-bold text-[#992F24] cursor-pointer hover:bg-[#FBE4E4]"
                        >
                          Need more practice
                        </button>
                        <button
                          type="button"
                          onClick={() => recordOutcome(true)}
                          className="min-h-[46px] rounded-xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-6 py-2 text-sm font-bold text-white cursor-pointer hover:bg-[#16643F]"
                        >
                          Got it right
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Shared Hint Button for multiple-choice & blank questions */}
            {canShowHint && currentQ.kind !== 'order' && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={handleUseHint}
                  className="inline-flex min-h-[34px] items-center gap-1.5 text-xs font-medium text-[#787A72] cursor-pointer hover:text-[#1D7A4E]"
                >
                  <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                  Need a hint? Remove one wrong choice
                </button>
              </div>
            )}

            {/* Result Banner */}
            {result && (
              <div
                className={`mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4 ${
                  result === 'correct'
                    ? 'bg-[#EAF5EF] text-[#155B3A]'
                    : 'bg-[#FDF2F2] text-[#7F241B]'
                }`}
              >
                <div className="flex min-w-0 flex-1 items-start gap-2.5 text-sm">
                  {result === 'correct' ? (
                    <Check className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                  ) : (
                    <X className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <p className="font-bold">
                      {result === 'correct'
                        ? streak >= 5
                          ? `Correct! +3 XP · ${streak} streak`
                          : 'Correct! +2 XP'
                        : 'Not quite — we’ll bring this back soon'}
                    </p>
                    {currentQ.tajweedExplanation && (
                      <p className="mt-0.5 text-xs opacity-90">
                        {currentQ.tajweedExplanation}
                      </p>
                    )}
                    {result === 'wrong' &&
                      currentQ.orderedWords &&
                      currentQ.kind === 'order' && (
                        <p dir="rtl" className="mt-1 font-arabic text-xl text-[#171916]">
                          {currentQ.orderedWords.join(' ')}
                        </p>
                      )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAdvance}
                  className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-b-[3px] px-5 py-2 text-xs font-bold text-white whitespace-nowrap shrink-0 cursor-pointer ${
                    result === 'correct'
                      ? 'border-[#155B3A] bg-[#1D7A4E]'
                      : 'border-[#992F24] bg-[#C84336]'
                  }`}
                >
                  {roundLength !== 'endless' && queue.length === 0 ? 'See Summary' : 'Next'}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
