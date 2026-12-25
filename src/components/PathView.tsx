import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  Flame,
  ListChecks,
  Play,
  RotateCcw,
  Snowflake,
} from 'lucide-react';
import { HIFZ_PATH_UNITS } from '../data/catalog';
import { computeMilestones } from '../lib/milestones';
import { getSurahProgress, wasFreezeUsedYesterday } from '../lib/srs';
import type { FullCheckTarget, HifzStore, LessonNode, SurahMeta } from '../types/hifz';

interface PathViewProps {
  store: HifzStore;
  surahs: SurahMeta[];
  dueCount: number;
  weakWordCount: number;
  onStartLesson: (lesson: LessonNode) => void;
  onStartReview: () => void;
  onStartTrickyWords: () => void;
  onPracticeSurah: (surahNumber: number) => void;
  onStartFullCheck: (target: FullCheckTarget) => void;
  onTogglePin: (surahNumber: number) => void;
  onOpenTajweed: () => void;
  onOpenLibrary?: () => void;
}

const UNIT_PALETTES: Record<
  number,
  { accent: string; deep: string; tint: string; border: string }
> = {
  1: { accent: '#1D7A4E', deep: '#155B3A', tint: '#EEF6F1', border: '#C8DFD3' },
  2: { accent: '#285F6B', deep: '#1C454E', tint: '#EEF4F6', border: '#C4D7DC' },
  3: { accent: '#945B1A', deep: '#704310', tint: '#F9F3EB', border: '#E4D2BA' },
  4: { accent: '#5D4A75', deep: '#443557', tint: '#F3F0F7', border: '#D5CCE1' },
};

function getLessonVerseStats(store: HifzStore, lesson: LessonNode) {
  const total = Math.max(1, lesson.toAyah - lesson.fromAyah + 1);
  let practiced = 0;
  let mastered = 0;
  for (let a = lesson.fromAyah; a <= lesson.toAyah; a += 1) {
    const rec = store.reviews[`${lesson.surahNumber}:${a}`];
    if (rec) {
      practiced += 1;
      if (rec.mastered) mastered += 1;
    }
  }
  return {
    total,
    practiced,
    mastered,
    pct: Math.round((practiced / total) * 100),
  };
}

function DailyGoalRing({
  pct,
  todayXp,
  goalXp,
}: {
  pct: number;
  todayXp: number;
  goalXp: number;
}) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (Math.min(100, Math.max(0, pct)) / 100) * circumference;

  return (
    <div className="relative flex h-[84px] w-[84px] shrink-0 items-center justify-center">
      <svg className="h-full w-full -rotate-90" viewBox="0 0 84 84" aria-hidden="true">
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke="#ECE8DF"
          strokeWidth="7"
        />
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke="#1D7A4E"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-300"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-sm font-bold text-[#171916] tabular-nums leading-none">
          {pct}%
        </span>
        <span className="mt-0.5 text-[10px] font-medium text-[#787A72] tabular-nums leading-none">
          {todayXp}/{goalXp}
        </span>
      </div>
    </div>
  );
}

export function PathView({
  store,
  surahs,
  dueCount,
  weakWordCount,
  onStartLesson,
  onStartReview,
  onStartTrickyWords,
  onPracticeSurah,
  onStartFullCheck,
  onTogglePin,
  onOpenTajweed,
  onOpenLibrary,
}: PathViewProps) {
  const goalPct =
    store.dailyXpGoal > 0
      ? Math.min(100, Math.round((store.todayXp / store.dailyXpGoal) * 100))
      : 0;

  const allLessons = useMemo(() => HIFZ_PATH_UNITS.flatMap((u) => u.lessons), []);
  const totalLessons = allLessons.length;
  const completedCount = useMemo(
    () => allLessons.filter((l) => Boolean(store.completedLessons[l.id])).length,
    [allLessons, store.completedLessons]
  );
  const overallPct = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0;
  const totalVersesPracticed = Object.keys(store.reviews).length;
  const milestones = useMemo(() => computeMilestones(store), [store]);
  const unlockedMilestones = milestones.filter((m) => m.unlocked).length;
  const freezeUsedYesterday = wasFreezeUsedYesterday(store);

  const nextLesson = useMemo(
    () => allLessons.find((l) => !store.completedLessons[l.id]) ?? allLessons[0] ?? null,
    [allLessons, store.completedLessons]
  );
  const nextUnit = nextLesson
    ? HIFZ_PATH_UNITS.find((u) => u.number === nextLesson.unitNumber) ?? HIFZ_PATH_UNITS[0]
    : null;
  const nextLessonStats = nextLesson ? getLessonVerseStats(store, nextLesson) : null;
  const allComplete = completedCount === totalLessons && totalLessons > 0;

  const pinnedItems = useMemo(
    () =>
      store.pinnedSurahs
        .map((num) => surahs.find((s) => s.number === num))
        .filter((s): s is SurahMeta => Boolean(s)),
    [store.pinnedSurahs, surahs]
  );

  // Allow users to collapse completed units to keep the trail calm and focused
  const [collapsedUnits, setCollapsedUnits] = useState<Set<number>>(() => {
    const initial = new Set<number>();
    for (const unit of HIFZ_PATH_UNITS) {
      const unitDone = unit.lessons.every((l) => Boolean(store.completedLessons[l.id]));
      if (unitDone && unit.number !== nextLesson?.unitNumber) {
        initial.add(unit.number);
      }
    }
    return initial;
  });

  const toggleUnit = (unitNum: number) => {
    setCollapsedUnits((prev) => {
      const next = new Set(prev);
      if (next.has(unitNum)) next.delete(unitNum);
      else next.add(unitNum);
      return next;
    });
  };

  const scrollToUnit = (unitNum: number) => {
    setCollapsedUnits((prev) => {
      if (!prev.has(unitNum)) return prev;
      const next = new Set(prev);
      next.delete(unitNum);
      return next;
    });
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`path-unit-${unitNum}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6 sm:pt-8 lg:px-8">
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        {/* Main Column: Up Next Focal Card + Pinned Shelf + Guided Path Trail */}
        <div className="space-y-8 lg:col-span-8">
          {/* Primary Focal Anchor: Up Next Lesson */}
          {nextLesson && nextUnit && nextLessonStats && (
            <section
              className="rounded-2xl border border-[#DFDBD0] bg-[#FFFFFF] p-6 sm:p-7"
              style={{
                borderBottomWidth: '4px',
                borderBottomColor:
                  UNIT_PALETTES[nextUnit.number]?.border ?? '#C8DFD3',
              }}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[#1D7A4E]">
                    {allComplete
                      ? 'Path complete · Keep it fresh'
                      : `Up next · Unit ${nextUnit.number}`}
                  </p>
                  <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#171916] [text-wrap:balance] sm:text-[2.15rem]">
                    {nextLesson.title}
                  </h1>
                  <p className="mt-1 text-sm text-[#585A54]">
                    {nextLesson.subtitle}
                    <span className="mx-1.5 text-[#C5C1B6]" aria-hidden="true">
                      ·
                    </span>
                    <span className="tabular-nums">+{nextLesson.xpReward} XP</span>
                    {nextLessonStats.practiced > 0 && !allComplete && (
                      <>
                        <span className="mx-1.5 text-[#C5C1B6]" aria-hidden="true">
                          ·
                        </span>
                        <span className="tabular-nums">
                          {nextLessonStats.practiced}/{nextLessonStats.total} verses practiced
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <span
                  className="font-arabic text-4xl leading-none text-[#1F513F] shrink-0 sm:text-5xl"
                  dir="rtl"
                >
                  {nextLesson.arabicName}
                </span>
              </div>

              {/* Verse progress inside this lesson */}
              <div className="mt-5 flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#EFECE5]">
                  <div
                    className="h-full rounded-full bg-[#1D7A4E] transition-[width] duration-300"
                    style={{
                      width: `${Math.max(nextLessonStats.practiced > 0 ? 6 : 0, nextLessonStats.pct)}%`,
                    }}
                  />
                </div>
                <span className="font-mono text-xs text-[#5A5D56] tabular-nums whitespace-nowrap">
                  {nextLessonStats.practiced}/{nextLessonStats.total} verses
                </span>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onStartLesson(nextLesson)}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-6 py-2.5 text-sm font-bold text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:bg-[#16643F] active:translate-y-[1px] active:border-b-2"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  {nextLessonStats.practiced > 0 && !allComplete
                    ? 'Continue lesson'
                    : allComplete
                      ? 'Practice again'
                      : 'Start lesson'}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onStartFullCheck({
                      surahNumber: nextLesson.surahNumber,
                      fromAyah: nextLesson.fromAyah,
                      toAyah: nextLesson.toAyah,
                      title: nextLesson.title,
                    })
                  }
                  className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border border-[#DDD8CE] bg-[#F9F8F5] px-4 py-2.5 text-xs font-semibold text-[#171916] whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:border-[#1D7A4E]/45 hover:text-[#1D7A4E]"
                >
                  <ListChecks className="h-4 w-4" aria-hidden="true" />
                  Full recitation check
                </button>
              </div>
            </section>
          )}

          {/* Mobile-only compact Daily Progress + Needs Attention strip */}
          <div className="space-y-3 lg:hidden">
            <section className="flex items-center justify-between gap-4 rounded-2xl border border-[#E4E0D6] bg-[#FFFFFF] p-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <DailyGoalRing
                  pct={goalPct}
                  todayXp={store.todayXp}
                  goalXp={store.dailyXpGoal}
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#171916]">
                    {goalPct >= 100 ? 'Daily goal met' : 'Daily goal'}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#5A5D56] tabular-nums">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#B55414]">
                      <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                      {store.streakDays}d streak
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#3D6E8C]">
                      <Snowflake className="h-3.5 w-3.5" aria-hidden="true" />
                      {store.streakFreezes} {store.streakFreezes === 1 ? 'freeze' : 'freezes'}
                    </span>
                    <span>
                      {completedCount}/{totalLessons} lessons
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenTajweed}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DDD8CE] bg-[#F9F8F5] px-3 text-xs font-semibold text-[#171916] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BookOpen className="h-3.5 w-3.5 text-[#1D7A4E]" aria-hidden="true" />
                Tajweed
              </button>
            </section>

            {(dueCount > 0 || weakWordCount > 0) && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {dueCount > 0 && (
                  <button
                    type="button"
                    onClick={onStartReview}
                    className="flex min-h-[46px] items-center justify-between gap-2 rounded-xl border border-[#DFC79C] bg-[#FCF7ED] px-4 py-2.5 text-left text-xs font-semibold text-[#855209] cursor-pointer hover:bg-[#F7ECD7]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {dueCount} {dueCount === 1 ? 'verse' : 'verses'} due for review
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>
                )}
                {weakWordCount > 0 && (
                  <button
                    type="button"
                    onClick={onStartTrickyWords}
                    className="flex min-h-[46px] items-center justify-between gap-2 rounded-xl border border-[#E5C6B2] bg-[#FCF5EF] px-4 py-2.5 text-left text-xs font-semibold text-[#8C410C] cursor-pointer hover:bg-[#F7E9DD]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      Practice {weakWordCount} tricky {weakWordCount === 1 ? 'word' : 'words'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Pinned Chapters Shelf */}
          {pinnedItems.length > 0 && (
            <section className="space-y-3.5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#171916]">
                  Pinned chapters
                </h2>
                <span className="text-xs text-[#787A72] tabular-nums">
                  {pinnedItems.length} pinned
                </span>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                {pinnedItems.map((surah) => {
                  const progress = getSurahProgress(store, surah.number, surah.numberOfAyahs);
                  return (
                    <div
                      key={surah.number}
                      className="flex flex-col justify-between rounded-2xl border border-[#E4E0D6] bg-[#FFFFFF] p-4 sm:p-5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-mono text-xs text-[#787A72] tabular-nums">
                            Chapter {surah.number} · {surah.numberOfAyahs} verses
                          </p>
                          <h3 className="mt-0.5 truncate font-display text-xl font-bold text-[#171916]">
                            {surah.englishName}
                          </h3>
                        </div>
                        <span className="font-arabic text-2xl text-[#5A5D56] shrink-0">
                          {surah.name}
                        </span>
                      </div>

                      <div className="mt-3.5 flex items-center gap-2.5">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EFECE5]">
                          <div
                            className="h-full rounded-full bg-[#1D7A4E] transition-[width] duration-300"
                            style={{ width: `${progress.pct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] text-[#787A72] tabular-nums whitespace-nowrap">
                          {progress.practiced}/{surah.numberOfAyahs}
                        </span>
                      </div>

                      <div className="mt-4 flex items-center gap-2 border-t border-[#F0EDE5] pt-3">
                        <button
                          type="button"
                          onClick={() => onPracticeSurah(surah.number)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1D7A4E] px-3.5 py-1.5 text-xs font-bold text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:bg-[#16643F]"
                        >
                          Practice
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onStartFullCheck({
                              surahNumber: surah.number,
                              fromAyah: 1,
                              toAyah: surah.numberOfAyahs,
                              title: surah.englishName,
                            })
                          }
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E4E0D6] bg-[#F9F8F5] px-3 py-1.5 text-xs font-semibold text-[#171916] whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:border-[#1D7A4E]/40 hover:text-[#1D7A4E]"
                        >
                          <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                          Check
                        </button>
                        <button
                          type="button"
                          onClick={() => onTogglePin(surah.number)}
                          aria-label={`Unpin ${surah.englishName}`}
                          className="ml-auto inline-flex min-h-[38px] items-center gap-1 px-2 text-xs font-medium text-[#787A72] whitespace-nowrap shrink-0 cursor-pointer hover:text-[#9E3B2E]"
                        >
                          <Bookmark className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          Unpin
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Connected Learning Path Units */}
          <div className="space-y-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E4E0D6] pb-3">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#171916]">
                  Memorization path
                </h2>
                <p className="mt-0.5 text-xs text-[#5A5D56] tabular-nums">
                  {completedCount} of {totalLessons} lessons completed · {overallPct}%
                </p>
              </div>
              {onOpenLibrary && (
                <button
                  type="button"
                  onClick={onOpenLibrary}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D7A4E] whitespace-nowrap shrink-0 cursor-pointer hover:underline"
                >
                  Pin more chapters
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="space-y-6">
              {HIFZ_PATH_UNITS.map((unit) => {
                const palette = UNIT_PALETTES[unit.number] ?? UNIT_PALETTES[1];
                const unitCompleted = unit.lessons.filter((l) =>
                  Boolean(store.completedLessons[l.id])
                ).length;
                const unitTotal = unit.lessons.length;
                const unitPct = Math.round((unitCompleted / unitTotal) * 100);
                const isUnitDone = unitCompleted === unitTotal;
                const isCollapsed = collapsedUnits.has(unit.number);

                return (
                  <section
                    key={unit.number}
                    id={`path-unit-${unit.number}`}
                    className="scroll-mt-24 overflow-hidden rounded-2xl border border-[#E4E0D6] bg-[#FFFFFF]"
                  >
                    {/* Collapsible Unit Header */}
                    <button
                      type="button"
                      onClick={() => toggleUnit(unit.number)}
                      aria-expanded={!isCollapsed}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left cursor-pointer transition-colors hover:bg-[#FAF9F6] sm:px-6"
                      style={{ backgroundColor: isCollapsed ? '#FFFFFF' : palette.tint }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <h3
                            className="font-display text-xl font-bold tracking-tight"
                            style={{ color: palette.deep }}
                          >
                            {unit.title}
                          </h3>
                          <span className="font-mono text-xs text-[#5A5D56] tabular-nums">
                            {unitCompleted}/{unitTotal} done
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#585A54] sm:text-sm">
                          {unit.description}
                        </p>

                        <div className="mt-3 flex max-w-xs items-center gap-2.5">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#171916]/10">
                            <div
                              className="h-full rounded-full transition-[width] duration-300"
                              style={{
                                width: `${unitPct}%`,
                                backgroundColor: palette.accent,
                              }}
                            />
                          </div>
                          {isUnitDone && (
                            <span
                              className="text-[11px] font-semibold"
                              style={{ color: palette.accent }}
                            >
                              Complete
                            </span>
                          )}
                        </div>
                      </div>

                      <ChevronDown
                        className={`h-5 w-5 shrink-0 text-[#787A72] transition-transform duration-200 ${
                          isCollapsed ? '-rotate-90' : 'rotate-0'
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    {/* Connected Vertical Trail of Lessons */}
                    {!isCollapsed && (
                      <div className="border-t border-[#EFECE5] px-4 py-4 sm:px-6 sm:py-5">
                        <ol className="relative">
                          {unit.lessons.map((lesson, idx) => {
                            const isDone = Boolean(store.completedLessons[lesson.id]);
                            const isNext = !allComplete && lesson.id === nextLesson?.id;
                            const isLast = idx === unit.lessons.length - 1;
                            const stats = getLessonVerseStats(store, lesson);
                            const prevDone =
                              idx > 0 &&
                              Boolean(store.completedLessons[unit.lessons[idx - 1].id]);

                            return (
                              <li
                                key={lesson.id}
                                className={`relative flex gap-4 ${isLast ? '' : 'pb-4'}`}
                              >
                                {/* Connecting vertical trail spine */}
                                {!isLast && (
                                  <span
                                    aria-hidden="true"
                                    className="absolute left-[19px] top-11 bottom-0 w-[2px]"
                                    style={{
                                      backgroundColor: isDone ? palette.accent : '#E4E0D6',
                                      opacity: isDone ? 0.45 : 1,
                                    }}
                                  />
                                )}
                                {idx > 0 && (
                                  <span
                                    aria-hidden="true"
                                    className="absolute left-[19px] -top-4 h-5 w-[2px]"
                                    style={{
                                      backgroundColor: prevDone ? palette.accent : '#E4E0D6',
                                      opacity: prevDone ? 0.45 : 1,
                                    }}
                                  />
                                )}

                                {/* Medallion Step Node */}
                                <button
                                  type="button"
                                  onClick={() => onStartLesson(lesson)}
                                  aria-label={`Open ${lesson.title}`}
                                  className="relative z-10 mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 font-mono text-xs font-bold cursor-pointer transition-transform duration-150 hover:scale-105 active:scale-95"
                                  style={
                                    isDone
                                      ? {
                                          backgroundColor: palette.accent,
                                          borderColor: palette.accent,
                                          color: '#FFFFFF',
                                        }
                                      : isNext
                                        ? {
                                            backgroundColor: '#FFFFFF',
                                            borderColor: palette.accent,
                                            color: palette.accent,
                                            boxShadow: `0 0 0 4px ${palette.tint}`,
                                          }
                                        : stats.practiced > 0
                                          ? {
                                              backgroundColor: palette.tint,
                                              borderColor: palette.border,
                                              color: palette.deep,
                                            }
                                          : {
                                              backgroundColor: '#F9F8F5',
                                              borderColor: '#DDD8CE',
                                              color: '#5A5D56',
                                            }
                                  }
                                >
                                  {isDone ? (
                                    <Check className="h-4 w-4 stroke-[2.75]" aria-hidden="true" />
                                  ) : isNext ? (
                                    <Play className="h-3.5 w-3.5 fill-current ml-0.5" aria-hidden="true" />
                                  ) : (
                                    <span className="tabular-nums">{idx + 1}</span>
                                  )}
                                </button>

                                {/* Lesson Content Card Row */}
                                <div
                                  className={`group flex flex-1 flex-col gap-2 rounded-xl border p-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between sm:p-4 ${
                                    isNext
                                      ? 'bg-[#FFFFFF]'
                                      : isDone
                                        ? 'border-[#E6EFEA] bg-[#F7FBF8]'
                                        : 'border-[#EAE6DC] bg-[#FCFBFA] hover:bg-[#FFFFFF] hover:border-[#D5D0C5]'
                                  }`}
                                  style={
                                    isNext
                                      ? {
                                          borderColor: palette.accent,
                                          borderBottomWidth: '3px',
                                          borderBottomColor: palette.deep,
                                        }
                                      : undefined
                                  }
                                >
                                  <button
                                    type="button"
                                    onClick={() => onStartLesson(lesson)}
                                    className="min-w-0 flex-1 text-left cursor-pointer"
                                  >
                                    <div className="flex items-baseline justify-between gap-3">
                                      <h4 className="truncate text-[15px] font-bold text-[#171916]">
                                        {lesson.title}
                                      </h4>
                                      <span
                                        className="font-arabic text-xl text-[#4A5048] shrink-0 sm:text-[1.35rem]"
                                        dir="rtl"
                                      >
                                        {lesson.arabicName}
                                      </span>
                                    </div>

                                    <p className="mt-0.5 text-xs text-[#5A5D56] tabular-nums">
                                      {lesson.subtitle}
                                      <span className="mx-1.5 text-[#C5C1B6]" aria-hidden="true">
                                        ·
                                      </span>
                                      +{lesson.xpReward} XP
                                      {isDone ? (
                                        <>
                                          <span className="mx-1.5 text-[#C5C1B6]" aria-hidden="true">
                                            ·
                                          </span>
                                          <span className="font-medium text-[#1D7A4E]">
                                            Completed
                                          </span>
                                        </>
                                      ) : isNext ? (
                                        <>
                                          <span className="mx-1.5 text-[#C5C1B6]" aria-hidden="true">
                                            ·
                                          </span>
                                          <span
                                            className="font-semibold"
                                            style={{ color: palette.accent }}
                                          >
                                            Start here
                                          </span>
                                        </>
                                      ) : stats.practiced > 0 ? (
                                        <>
                                          <span className="mx-1.5 text-[#C5C1B6]" aria-hidden="true">
                                            ·
                                          </span>
                                          <span>
                                            {stats.practiced}/{stats.total} practiced
                                          </span>
                                        </>
                                      ) : null}
                                    </p>

                                    {!isDone && stats.practiced > 0 && (
                                      <div className="mt-2 h-1 w-full max-w-[180px] overflow-hidden rounded-full bg-[#ECE8DF]">
                                        <div
                                          className="h-full rounded-full"
                                          style={{
                                            width: `${stats.pct}%`,
                                            backgroundColor: palette.accent,
                                          }}
                                        />
                                      </div>
                                    )}
                                  </button>

                                  <div className="flex items-center gap-2 shrink-0 sm:pl-2">
                                    {(isDone || stats.practiced > 0) && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onStartFullCheck({
                                            surahNumber: lesson.surahNumber,
                                            fromAyah: lesson.fromAyah,
                                            toAyah: lesson.toAyah,
                                            title: lesson.title,
                                          })
                                        }
                                        title={`Full recitation check for ${lesson.title}`}
                                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#DDD8CE] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-semibold text-[#5A5D56] whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:border-[#1D7A4E]/45 hover:text-[#1D7A4E]"
                                      >
                                        <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                                        Check
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => onStartLesson(lesson)}
                                      className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                                        isNext
                                          ? 'text-white'
                                          : 'text-[#5A5D56] hover:bg-[#F3F1EC] hover:text-[#171916]'
                                      }`}
                                      style={
                                        isNext
                                          ? { backgroundColor: palette.accent }
                                          : undefined
                                      }
                                    >
                                      {isNext ? 'Begin' : isDone ? 'Review' : 'Open'}
                                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Sticky Progress Rail (Desktop) */}
        <aside className="hidden space-y-5 lg:sticky lg:top-24 lg:col-span-4 lg:block">
          {/* Daily Progress Card */}
          <section className="rounded-2xl border border-[#E4E0D6] bg-[#FFFFFF] p-5">
            <div className="flex items-center gap-4">
              <DailyGoalRing
                pct={goalPct}
                todayXp={store.todayXp}
                goalXp={store.dailyXpGoal}
              />
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#787A72]">Daily goal</p>
                <p className="mt-0.5 font-display text-xl font-bold text-[#171916]">
                  {goalPct >= 100 ? 'Goal complete' : `${store.dailyXpGoal - store.todayXp} XP left`}
                </p>
                <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#B55414] tabular-nums">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  {store.streakDays} day streak
                </p>
                <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#3D6E8C] tabular-nums">
                  <Snowflake className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {freezeUsedYesterday
                    ? `Freeze used yesterday · ${store.streakFreezes} left`
                    : `${store.streakFreezes} ${store.streakFreezes === 1 ? 'freeze' : 'freezes'} ready`}
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2 border-t border-[#F0EDE5] pt-4">
              <div>
                <p className="font-mono text-base font-bold text-[#171916] tabular-nums">
                  {completedCount}/{totalLessons}
                </p>
                <p className="text-[11px] text-[#787A72]">Lessons</p>
              </div>
              <div>
                <p className="font-mono text-base font-bold text-[#171916] tabular-nums">
                  {totalVersesPracticed}
                </p>
                <p className="text-[11px] text-[#787A72]">Verses</p>
              </div>
              <div>
                <p className="font-mono text-base font-bold text-[#1D7A4E] tabular-nums">
                  {unlockedMilestones}/{milestones.length}
                </p>
                <p className="text-[11px] text-[#787A72]">Milestones</p>
              </div>
            </div>
          </section>

          {/* Review Queue / Tricky Words */}
          <section className="rounded-2xl border border-[#E4E0D6] bg-[#FFFFFF] p-5">
            <h2 className="text-sm font-bold text-[#171916]">Review queue</h2>
            {dueCount === 0 && weakWordCount === 0 ? (
              <p className="mt-2 text-xs leading-relaxed text-[#5A5D56]">
                You&apos;re all caught up. Verses you practice will return here right before you forget them.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {dueCount > 0 && (
                  <button
                    type="button"
                    onClick={onStartReview}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-[#DFC79C] bg-[#FCF7ED] px-3.5 py-2.5 text-left text-xs font-semibold text-[#855209] cursor-pointer transition-colors hover:bg-[#F7ECD7]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {dueCount} due {dueCount === 1 ? 'verse' : 'verses'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>
                )}
                {weakWordCount > 0 && (
                  <button
                    type="button"
                    onClick={onStartTrickyWords}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-[#E5C6B2] bg-[#FCF5EF] px-3.5 py-2.5 text-left text-xs font-semibold text-[#8C410C] cursor-pointer transition-colors hover:bg-[#F7E9DD]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {weakWordCount} tricky {weakWordCount === 1 ? 'word' : 'words'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Unit Jump Navigation & Tajweed Link */}
          <section className="rounded-2xl border border-[#E4E0D6] bg-[#FFFFFF] p-5">
            <h2 className="text-sm font-bold text-[#171916]">Jump to unit</h2>
            <ul className="mt-3 divide-y divide-[#F3F1EC]">
              {HIFZ_PATH_UNITS.map((unit) => {
                const done = unit.lessons.filter((l) =>
                  Boolean(store.completedLessons[l.id])
                ).length;
                const total = unit.lessons.length;
                const palette = UNIT_PALETTES[unit.number] ?? UNIT_PALETTES[1];
                const label = unit.title.replace(/^Unit \d+\s*·\s*/, '');
                return (
                  <li key={unit.number}>
                    <button
                      type="button"
                      onClick={() => scrollToUnit(unit.number)}
                      className="flex min-h-[40px] w-full items-center justify-between gap-2 py-2 text-left text-xs cursor-pointer transition-colors hover:text-[#1D7A4E]"
                    >
                      <span className="min-w-0 truncate font-medium text-[#3A3D37]">
                        <span className="font-mono text-[#787A72] mr-1.5">
                          {unit.number}.
                        </span>
                        {label}
                      </span>
                      <span
                        className="font-mono text-[11px] font-semibold tabular-nums shrink-0"
                        style={{ color: done === total ? palette.accent : '#787A72' }}
                      >
                        {done}/{total}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <button
              type="button"
              onClick={onOpenTajweed}
              className="mt-4 flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border border-[#E4E0D6] bg-[#F9F8F5] px-3.5 py-2 text-xs font-semibold text-[#171916] cursor-pointer transition-colors hover:border-[#1D7A4E]/45 hover:text-[#1D7A4E]"
            >
              <span className="inline-flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#1D7A4E]" aria-hidden="true" />
                Tajweed Rules Guide
              </span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}
