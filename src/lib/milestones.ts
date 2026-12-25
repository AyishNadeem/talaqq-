import type { HifzStore } from '../types/hifz';

export interface MilestoneItem {
  id: string;
  title: string;
  description: string;
  current: number;
  target: number;
  unlocked: boolean;
}

/**
 * Computes calm, meaningful personal milestones directly from real progress.
 * Works offline and syncs automatically via existing review, lesson, and XP state.
 */
export function computeMilestones(store: HifzStore): MilestoneItem[] {
  const reviews = Object.values(store.reviews);
  const versesPracticed = reviews.length;
  const masteredCount = reviews.filter((r) => r.mastered).length;
  const lessonsDone = Object.keys(store.completedLessons).length;
  const fatihahDone =
    (store.completedLessons['u1-fatihah-1'] ? 1 : 0) +
    (store.completedLessons['u1-fatihah-2'] ? 1 : 0);
  const resolvedWords = Object.values(store.weakWords).filter((w) => w.resolved).length;
  const pinnedCount = store.pinnedSurahs.length;

  const make = (
    id: string,
    title: string,
    description: string,
    current: number,
    target: number
  ): MilestoneItem => ({
    id,
    title,
    description,
    current: Math.min(current, target),
    target,
    unlocked: current >= target,
  });

  return [
    make('first_verse', 'First Step', 'Practice your first ayah', versesPracticed, 1),
    make('first_lesson', 'Path Begun', 'Complete 1 lesson on the Path', lessonsDone, 1),
    make('fatihah', 'Al-Fatihah', 'Complete both parts of Al-Fatihah', fatihahDone, 2),
    make('streak_3', 'Steady Heart', 'Build a 3-day streak', store.streakDays, 3),
    make('streak_7', 'Full Week', 'Build a 7-day streak', store.streakDays, 7),
    make('verses_25', '25 Verses', 'Practice 25 unique ayahs', versesPracticed, 25),
    make('mastered_10', 'Strong Memory', 'Master 10 verses via review', masteredCount, 10),
    make('xp_250', 'Dedicated', 'Earn 250 total XP', store.xp, 250),
    make('words_5', 'Clear Reciter', 'Resolve 5 tricky words', resolvedWords, 5),
    make('pin_chapter', 'Personal Path', 'Pin a chapter to your Path', pinnedCount, 1),
  ];
}
