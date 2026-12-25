import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Award, Check, Snowflake } from 'lucide-react';
import { computeMilestones } from '../lib/milestones';
import {
  formatNextReviewLabel,
  getActiveWeakWords,
  getDueReviews,
  MAX_STREAK_FREEZES,
  wasFreezeUsedYesterday,
} from '../lib/srs';
import type { HifzStore } from '../types/hifz';

interface ReviewViewProps {
  store: HifzStore;
  focusSection?: 'due' | 'tricky';
  onStartDueSession: () => void;
  onOpenVerse: (surahNumber: number, ayahNumber: number) => void;
  onResolveWeakWord: (key: string) => void;
  onChangeDailyGoal: (goal: number) => void;
  onResetProgress: () => void;
}

const GOAL_OPTIONS = [3, 5, 10, 20];

export function ReviewView({
  store,
  focusSection,
  onStartDueSession,
  onOpenVerse,
  onResolveWeakWord,
  onChangeDailyGoal,
  onResetProgress,
}: ReviewViewProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const trickyRef = useRef<HTMLDivElement | null>(null);

  const due = getDueReviews(store);
  const activeWeakWords = getActiveWeakWords(store);
  const allReviews = Object.values(store.reviews).sort(
    (a, b) => a.nextDueAt - b.nextDueAt
  );
  const masteredCount = allReviews.filter((r) => r.mastered).length;
  const upcoming = allReviews.filter((r) => r.nextDueAt > Date.now()).slice(0, 20);
  const milestones = computeMilestones(store);
  const unlockedCount = milestones.filter((m) => m.unlocked).length;
  const freezeUsedYesterday = wasFreezeUsedYesterday(store);

  useEffect(() => {
    if (focusSection === 'tricky' && trickyRef.current) {
      trickyRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [focusSection]);

  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DDD8CE] pb-7">
        <div>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-[#171916] sm:text-5xl">
            Daily Review
          </h1>
          <p className="mt-2 max-w-xl text-sm text-[#585A54]">
            Verses come back right before you forget them, and tricky words you peeked or missed stay here until they feel effortless.
          </p>
        </div>

        {due.length > 0 && (
          <button
            type="button"
            onClick={onStartDueSession}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border-b-[4px] border-[#155B3A] bg-[#1D7A4E] px-5 py-2.5 text-sm font-semibold text-[#FFFFFF] whitespace-nowrap cursor-pointer transition-colors hover:bg-[#16643F]"
          >
            Start Review ({due.length})
            <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Real Personal Progress Summary */}
      <div className="grid grid-cols-2 gap-6 border-b border-[#E4E0D6] py-7 md:grid-cols-4">
        <div>
          <p className="text-xs text-[#787A72]">Today&apos;s Goal</p>
          <p className="mt-1 font-display text-3xl font-bold text-[#1D7A4E] tabular-nums">
            {store.todayXp}/{store.dailyXpGoal} XP
          </p>
          <div className="mt-2 h-2 w-full max-w-[150px] overflow-hidden rounded-full bg-[#EFECE5]">
            <div
              className="h-full rounded-full bg-[#1D7A4E]"
              style={{
                width: `${Math.min(100, Math.round((store.todayXp / store.dailyXpGoal) * 100))}%`,
              }}
            />
          </div>
        </div>
        <div>
          <p className="text-xs text-[#787A72]">Day Streak</p>
          <p className="mt-1 font-display text-3xl font-bold text-[#D9681A] tabular-nums">
            {store.streakDays}
          </p>
          <p className="mt-1 inline-flex items-center gap-1 text-xs text-[#3D6E8C] tabular-nums">
            <Snowflake className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {freezeUsedYesterday
              ? `Freeze protected yesterday · ${store.streakFreezes}/${MAX_STREAK_FREEZES}`
              : `${store.streakFreezes}/${MAX_STREAK_FREEZES} freezes ready`}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#787A72]">Tricky Words</p>
          <p className="mt-1 font-display text-3xl font-bold text-[#9B480C] tabular-nums">
            {activeWeakWords.length}
          </p>
          <p className="mt-1 text-xs text-[#5A5D56]">Saved to drill</p>
        </div>
        <div>
          <p className="text-xs text-[#787A72]">Total XP</p>
          <p className="mt-1 font-display text-3xl font-bold text-[#171916] tabular-nums">
            {store.xp}
          </p>
          <p className="mt-1 text-xs text-[#5A5D56] tabular-nums">
            {masteredCount} strong memory
          </p>
        </div>
      </div>

      {/* Tricky Words Drill */}
      <div ref={trickyRef} className="mt-10 scroll-mt-24">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-semibold text-[#171916]">
            Practice Tricky Words ({activeWeakWords.length})
          </h2>
          <p className="text-xs text-[#787A72]">
            Recorded automatically when you peek a word or Tilawa flags a mistake.
          </p>
        </div>

        {activeWeakWords.length === 0 ? (
          <div className="mt-4 rounded-2xl border-2 border-[#E4E0D6] bg-[#FFFFFF] p-7 text-center">
            <p className="font-display text-lg text-[#171916]">
              No tricky words right now
            </p>
            <p className="mt-1 text-xs text-[#585A54]">
              Words you peek during Step 2 or miss during a voice check will show up here for focused drills.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {activeWeakWords.map((word) => (
              <div
                key={word.key}
                className="flex flex-col justify-between rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#5A5D56]">
                      {word.surahEnglishName} ·{' '}
                      <span className="font-mono text-[#1D7A4E] tabular-nums">
                        {word.reference}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-[#787A72] tabular-nums">
                      {word.lastErrorType} · flagged {word.errorCount}×
                    </p>
                  </div>
                  <span className="font-arabic text-3xl text-[#171916]" dir="rtl">
                    {word.arabicWord || '—'}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0EDE5] pt-3">
                  <button
                    type="button"
                    onClick={() => onOpenVerse(word.surahNumber, word.ayahNumber)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#5A5D56] cursor-pointer hover:text-[#1D7A4E]"
                  >
                    Open verse
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveWeakWord(word.key)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-3.5 py-1 text-xs font-bold text-white cursor-pointer hover:bg-[#16643F]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Got it (+3 XP)
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Due Now List */}
      <div className="mt-10">
        <h2 className="font-display text-2xl font-semibold text-[#171916]">
          Due for Review ({due.length})
        </h2>

        {due.length === 0 ? (
          <div className="mt-4 rounded-2xl border-2 border-[#E4E0D6] bg-[#FFFFFF] p-9 text-center">
            <p className="font-display text-xl text-[#171916]">
              {allReviews.length === 0
                ? 'No verses scheduled yet'
                : 'You are all caught up for now'}
            </p>
            <p className="mt-1.5 text-sm text-[#585A54]">
              {allReviews.length === 0
                ? 'Open Practice and tap Missed it, A bit hard, or Got it after reciting any verse.'
                : 'Check back later or keep learning new verses in Practice.'}
            </p>
            <button
              type="button"
              onClick={() => onOpenVerse(1, 1)}
              className="mt-5 min-h-[42px] rounded-xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-5 py-2 text-sm font-semibold text-[#FFFFFF] cursor-pointer hover:bg-[#16643F]"
            >
              Practice Al-Fatihah
            </button>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-[#DDD8CE] border-y border-[#DDD8CE]">
            {due.map((rec) => (
              <div
                key={rec.reference}
                className="flex flex-wrap items-center justify-between gap-4 py-4"
              >
                <div>
                  <p className="font-medium text-[#171916]">
                    {rec.surahEnglishName} ·{' '}
                    <span className="font-mono text-sm text-[#1D7A4E] tabular-nums">
                      {rec.reference}
                    </span>
                  </p>
                  <p className="text-xs text-[#787A72]">
                    Due now · Reviewed {rec.repetitions} time{rec.repetitions === 1 ? '' : 's'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenVerse(rec.surahNumber, rec.numberInSurah)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D7A4E] cursor-pointer hover:underline"
                >
                  Review
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Upcoming Queue */}
      {upcoming.length > 0 && (
        <div className="mt-10">
          <h2 className="font-display text-2xl font-semibold text-[#171916]">
            Coming Up Next
          </h2>
          <div className="mt-4 divide-y divide-[#E6E2D9] border-y border-[#E6E2D9]">
            {upcoming.map((rec) => (
              <div
                key={rec.reference}
                className="flex items-center justify-between gap-4 py-3 text-sm"
              >
                <button
                  type="button"
                  onClick={() => onOpenVerse(rec.surahNumber, rec.numberInSurah)}
                  className="text-left text-[#171916] cursor-pointer hover:text-[#1D7A4E]"
                >
                  {rec.surahEnglishName}{' '}
                  <span className="font-mono text-xs text-[#787A72] tabular-nums">
                    {rec.reference}
                  </span>
                </button>
                <span className="text-xs text-[#585A54]">
                  {formatNextReviewLabel(rec)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quiet Milestones */}
      <div className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-semibold text-[#171916]">
            Quiet Milestones
          </h2>
          <p className="font-mono text-xs text-[#787A72] tabular-nums">
            {unlockedCount}/{milestones.length} unlocked · Earn a streak freeze every 7 days
          </p>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {milestones.map((m) => {
            const pct = Math.min(100, Math.round((m.current / m.target) * 100));
            return (
              <div
                key={m.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors ${
                  m.unlocked
                    ? 'border-[#C8DFD3] bg-[#F2F8F5]'
                    : 'border-[#E4E0D6] bg-[#FFFFFF]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                        m.unlocked
                          ? 'bg-[#1D7A4E] text-white'
                          : 'bg-[#F3F1EC] text-[#787A72]'
                      }`}
                    >
                      {m.unlocked ? (
                        <Check className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                      ) : (
                        <Award className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <span className="font-mono text-[11px] font-medium text-[#787A72] tabular-nums">
                      {m.unlocked ? 'Done' : `${m.current}/${m.target}`}
                    </span>
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-[#171916]">{m.title}</h3>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#5A5D56]">
                    {m.description}
                  </p>
                </div>

                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#171916]/8">
                  <div
                    className="h-full rounded-full bg-[#1D7A4E] transition-[width] duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Daily Goal & Reset Settings */}
      <div className="mt-12 flex flex-wrap items-center justify-between gap-6 border-t border-[#DDD8CE] pt-6 text-xs text-[#585A54]">
        <div className="flex flex-wrap items-center gap-3">
          <span>Daily goal (verses/day):</span>
          <div className="inline-flex rounded-sm bg-[#EFECE6] p-0.5">
            {GOAL_OPTIONS.map((goal) => (
              <button
                key={goal}
                type="button"
                onClick={() => onChangeDailyGoal(goal)}
                className={`px-2.5 py-1 font-mono cursor-pointer tabular-nums ${
                  store.dailyGoal === goal
                    ? 'bg-[#FFFFFF] font-medium text-[#1D7A4E] shadow-xs'
                    : 'text-[#585A54]'
                }`}
              >
                {goal}
              </button>
            ))}
          </div>
        </div>

        <div>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="text-[#787A72] cursor-pointer hover:text-[#9E3B2E] hover:underline"
            >
              Reset all progress
            </button>
          ) : (
            <div className="flex items-center gap-3">
              <span className="text-[#9E3B2E]">Delete saved progress on this device?</span>
              <button
                type="button"
                onClick={() => {
                  onResetProgress();
                  setConfirmReset(false);
                }}
                className="font-semibold text-[#9E3B2E] cursor-pointer hover:underline"
              >
                Yes, reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="text-[#585A54] cursor-pointer hover:underline"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
