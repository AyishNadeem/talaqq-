import type { HifzStore, RecallGrade, ReviewRecord, WeakWordRecord } from '../types/hifz';

const STORAGE_KEY = 'hifzflow.progress.v3';
const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_STREAK_FREEZES = 2;

export function getTodayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDaysAgoKey(daysAgo: number): string {
  return getTodayKey(new Date(Date.now() - daysAgo * DAY_MS));
}

function getYesterdayKey(): string {
  return getDaysAgoKey(1);
}

/**
 * Returns a local Monday-start ISO week key like "2026-W52".
 */
export function getWeekKey(date = new Date()): string {
  const local = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  // Shift Sunday (0) -> 6, Monday (1) -> 0
  const dayOffset = (local.getDay() + 6) % 7;
  local.setDate(local.getDate() - dayOffset + 3); // Nearest Thursday decides ISO year
  const firstThursday = new Date(local.getFullYear(), 0, 4);
  const firstDayOffset = (firstThursday.getDay() + 6) % 7;
  firstThursday.setDate(firstThursday.getDate() - firstDayOffset + 3);
  const weekNum =
    1 + Math.round((local.getTime() - firstThursday.getTime()) / (7 * DAY_MS));
  return `${local.getFullYear()}-W${String(weekNum).padStart(2, '0')}`;
}

export function getEffectiveWeeklyXp(store: HifzStore): number {
  return store.weekKey === getWeekKey() ? store.weeklyXp : 0;
}

export function addXpToStore(store: HifzStore, amount: number): HifzStore {
  const today = getTodayKey();
  const week = getWeekKey();
  const todayXp = store.todayDate === today ? store.todayXp + amount : amount;
  const weeklyXp = store.weekKey === week ? store.weeklyXp + amount : amount;
  return {
    ...store,
    xp: store.xp + amount,
    todayXp,
    todayDate: today,
    weeklyXp,
    weekKey: week,
  };
}

function advanceStreak(
  store: HifzStore,
  today: string
): { streakDays: number; streakFreezes: number; lastFreezeDate: string | null } {
  let streakDays = store.streakDays;
  let streakFreezes = Math.max(0, Math.min(MAX_STREAK_FREEZES, store.streakFreezes));
  let lastFreezeDate = store.lastFreezeDate;

  if (store.lastPracticeDate === today) {
    return { streakDays, streakFreezes, lastFreezeDate };
  }

  const yesterday = getYesterdayKey();
  const twoDaysAgo = getDaysAgoKey(2);

  if (store.lastPracticeDate === yesterday) {
    streakDays += 1;
  } else if (store.lastPracticeDate === twoDaysAgo && lastFreezeDate === yesterday) {
    // Freeze was already applied when loading today — continue the streak seamlessly
    streakDays += 1;
  } else if (store.lastPracticeDate === twoDaysAgo && streakDays > 0 && streakFreezes > 0) {
    streakFreezes -= 1;
    lastFreezeDate = yesterday;
    streakDays += 1;
  } else {
    streakDays = 1;
  }

  // Earn +1 Streak Freeze every 7-day milestone (capped at MAX_STREAK_FREEZES)
  if (streakDays > 0 && streakDays % 7 === 0 && streakFreezes < MAX_STREAK_FREEZES) {
    streakFreezes += 1;
  }

  return { streakDays, streakFreezes, lastFreezeDate };
}

export function createEmptyStore(): HifzStore {
  return {
    reviews: {},
    completedLessons: {},
    weakWords: {},
    pinnedSurahs: [],
    xp: 0,
    todayXp: 0,
    dailyXpGoal: 50,
    weeklyXp: 0,
    weekKey: getWeekKey(),
    streakDays: 0,
    streakFreezes: 1, // Start with 1 complimentary rest day
    lastFreezeDate: null,
    lastPracticeDate: null,
    todayCount: 0,
    todayDate: getTodayKey(),
    dailyGoal: 5,
    totalReviews: 0,
  };
}

export function loadStore(): HifzStore {
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem('hifzflow.progress.v2') ??
      window.localStorage.getItem('hifzflow.progress.v1');
    if (!raw) return createEmptyStore();
    const parsed = JSON.parse(raw) as Partial<HifzStore>;
    const today = getTodayKey();
    const yesterday = getYesterdayKey();
    const twoDaysAgo = getDaysAgoKey(2);
    const currentWeek = getWeekKey();

    const isSameDay = parsed.todayDate === today;
    const isSameWeek = parsed.weekKey === currentWeek;
    const rawStreak = typeof parsed.streakDays === 'number' ? parsed.streakDays : 0;
    let streakFreezes =
      typeof parsed.streakFreezes === 'number'
        ? Math.max(0, Math.min(MAX_STREAK_FREEZES, Math.round(parsed.streakFreezes)))
        : 1;
    let lastFreezeDate =
      typeof parsed.lastFreezeDate === 'string' ? parsed.lastFreezeDate : null;

    let streakDays = 0;
    if (parsed.lastPracticeDate === today || parsed.lastPracticeDate === yesterday) {
      streakDays = rawStreak;
    } else if (parsed.lastPracticeDate === twoDaysAgo && rawStreak > 0) {
      if (lastFreezeDate === yesterday) {
        streakDays = rawStreak;
      } else if (streakFreezes > 0) {
        // Automatically apply 1 Streak Freeze to protect a single missed day
        streakFreezes -= 1;
        lastFreezeDate = yesterday;
        streakDays = rawStreak;
      }
    }

    const fallbackWeeklyXp =
      isSameDay && typeof parsed.todayXp === 'number' ? parsed.todayXp : 0;

    return {
      reviews: parsed.reviews && typeof parsed.reviews === 'object' ? parsed.reviews : {},
      completedLessons:
        parsed.completedLessons && typeof parsed.completedLessons === 'object'
          ? parsed.completedLessons
          : {},
      weakWords:
        parsed.weakWords && typeof parsed.weakWords === 'object' ? parsed.weakWords : {},
      pinnedSurahs: Array.isArray(parsed.pinnedSurahs) ? parsed.pinnedSurahs : [],
      xp: typeof parsed.xp === 'number' ? parsed.xp : 0,
      todayXp: isSameDay && typeof parsed.todayXp === 'number' ? parsed.todayXp : 0,
      dailyXpGoal:
        typeof parsed.dailyXpGoal === 'number' && parsed.dailyXpGoal > 0
          ? parsed.dailyXpGoal
          : 50,
      weeklyXp:
        isSameWeek && typeof parsed.weeklyXp === 'number'
          ? parsed.weeklyXp
          : fallbackWeeklyXp,
      weekKey: currentWeek,
      streakDays,
      streakFreezes,
      lastFreezeDate,
      lastPracticeDate: parsed.lastPracticeDate ?? null,
      todayCount: isSameDay ? (parsed.todayCount ?? 0) : 0,
      todayDate: today,
      dailyGoal:
        typeof parsed.dailyGoal === 'number' && parsed.dailyGoal > 0 ? parsed.dailyGoal : 5,
      totalReviews: parsed.totalReviews ?? 0,
    };
  } catch {
    return createEmptyStore();
  }
}

export function saveStore(store: HifzStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota errors
  }
}

export function recordWeakWord(
  store: HifzStore,
  params: {
    surahNumber: number;
    ayahNumber: number;
    surahEnglishName: string;
    wordIndex: number;
    arabicWord: string;
    errorType: string;
  }
): HifzStore {
  const key = `${params.surahNumber}:${params.ayahNumber}:${params.wordIndex}`;
  const existing = store.weakWords[key];
  const nextWord: WeakWordRecord = {
    key,
    reference: `${params.surahNumber}:${params.ayahNumber}`,
    surahNumber: params.surahNumber,
    ayahNumber: params.ayahNumber,
    surahEnglishName: params.surahEnglishName,
    wordIndex: params.wordIndex,
    arabicWord: params.arabicWord,
    errorCount: (existing?.errorCount ?? 0) + 1,
    lastErrorType: params.errorType,
    lastSeenAt: Date.now(),
    resolved: false,
  };
  return {
    ...store,
    weakWords: {
      ...store.weakWords,
      [key]: nextWord,
    },
  };
}

export function resolveWeakWord(store: HifzStore, key: string): HifzStore {
  const existing = store.weakWords[key];
  if (!existing) return store;
  const updated = addXpToStore(store, 3);
  return {
    ...updated,
    weakWords: {
      ...store.weakWords,
      [key]: {
        ...existing,
        resolved: true,
        lastSeenAt: Date.now(),
      },
    },
  };
}

export function getActiveWeakWords(store: HifzStore): WeakWordRecord[] {
  return Object.values(store.weakWords)
    .filter((w) => !w.resolved)
    .sort((a, b) => {
      if (b.errorCount !== a.errorCount) return b.errorCount - a.errorCount;
      return b.lastSeenAt - a.lastSeenAt;
    });
}

export function togglePinnedSurah(store: HifzStore, surahNumber: number): HifzStore {
  const exists = store.pinnedSurahs.includes(surahNumber);
  return {
    ...store,
    pinnedSurahs: exists
      ? store.pinnedSurahs.filter((n) => n !== surahNumber)
      : [...store.pinnedSurahs, surahNumber],
  };
}

export function recordVerseGrade(
  store: HifzStore,
  params: {
    reference: string;
    surahNumber: number;
    numberInSurah: number;
    surahEnglishName: string;
    grade: RecallGrade;
    bonusXp?: number;
  }
): HifzStore {
  const now = Date.now();
  const today = getTodayKey();
  const existing = store.reviews[params.reference];

  let intervalDays = existing?.intervalDays ?? 0;
  let ease = existing?.ease ?? 2.3;
  let repetitions = existing?.repetitions ?? 0;
  let lapses = existing?.lapses ?? 0;
  let nextDueAt = now;
  let earnedXp = 0;

  if (params.grade === 'missed') {
    repetitions = 0;
    intervalDays = 0;
    lapses += 1;
    ease = Math.max(1.4, ease - 0.2);
    nextDueAt = now + 10 * 60 * 1000;
    earnedXp = 3;
  } else if (params.grade === 'hard') {
    repetitions += 1;
    intervalDays = existing ? Math.max(1, Math.round(existing.intervalDays * 1.25)) : 1;
    ease = Math.max(1.5, ease - 0.08);
    nextDueAt = now + intervalDays * DAY_MS;
    earnedXp = 6;
  } else {
    repetitions += 1;
    if (repetitions === 1) intervalDays = 1;
    else if (repetitions === 2) intervalDays = 3;
    else if (repetitions === 3) intervalDays = 7;
    else intervalDays = Math.min(90, Math.round(Math.max(7, intervalDays) * ease));
    ease = Math.min(3.0, ease + 0.06);
    nextDueAt = now + intervalDays * DAY_MS;
    earnedXp = 10;
  }

  earnedXp += params.bonusXp ?? 0;

  const updatedRecord: ReviewRecord = {
    reference: params.reference,
    surahNumber: params.surahNumber,
    numberInSurah: params.numberInSurah,
    surahEnglishName: params.surahEnglishName,
    intervalDays,
    ease,
    repetitions,
    nextDueAt,
    lastReviewedAt: now,
    lapses,
    mastered: intervalDays >= 7,
  };

  const streakUpdate = advanceStreak(store, today);
  const todayCount = store.todayDate === today ? store.todayCount + 1 : 1;
  const withXp = addXpToStore(store, earnedXp);

  return {
    ...withXp,
    reviews: {
      ...store.reviews,
      [params.reference]: updatedRecord,
    },
    streakDays: streakUpdate.streakDays,
    streakFreezes: streakUpdate.streakFreezes,
    lastFreezeDate: streakUpdate.lastFreezeDate,
    lastPracticeDate: today,
    todayCount,
    totalReviews: store.totalReviews + 1,
  };
}

export function markLessonCompleted(
  store: HifzStore,
  lessonId: string,
  xpReward: number
): HifzStore {
  const today = getTodayKey();
  const alreadyDone = Boolean(store.completedLessons[lessonId]);
  const bonus = alreadyDone ? 5 : xpReward;
  const streakUpdate = advanceStreak(store, today);
  const withXp = addXpToStore(store, bonus);

  return {
    ...withXp,
    completedLessons: {
      ...store.completedLessons,
      [lessonId]: {
        completedAt: Date.now(),
        bestScore: 100,
      },
    },
    streakDays: streakUpdate.streakDays,
    streakFreezes: streakUpdate.streakFreezes,
    lastFreezeDate: streakUpdate.lastFreezeDate,
    lastPracticeDate: today,
  };
}

export function getDueReviews(store: HifzStore): ReviewRecord[] {
  const now = Date.now();
  return Object.values(store.reviews)
    .filter((rec) => rec.nextDueAt <= now)
    .sort((a, b) => a.nextDueAt - b.nextDueAt);
}

export function getSurahProgress(
  store: HifzStore,
  surahNumber: number,
  totalAyahs: number
): { practiced: number; mastered: number; pct: number } {
  let practiced = 0;
  let mastered = 0;
  for (const rec of Object.values(store.reviews)) {
    if (rec.surahNumber === surahNumber) {
      practiced += 1;
      if (rec.mastered) mastered += 1;
    }
  }
  const pct = totalAyahs > 0 ? Math.min(100, Math.round((practiced / totalAyahs) * 100)) : 0;
  return { practiced, mastered, pct };
}

export function formatNextReviewLabel(record?: ReviewRecord): string {
  if (!record) return 'New verse';
  const diffMs = record.nextDueAt - Date.now();
  if (diffMs <= 0) return 'Due now';
  const diffHours = diffMs / (60 * 60 * 1000);
  if (diffHours < 24) return 'Later today';
  const days = Math.round(diffHours / 24);
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

export function wasFreezeUsedYesterday(store: HifzStore): boolean {
  return store.lastFreezeDate === getYesterdayKey();
}
