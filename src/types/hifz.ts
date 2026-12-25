export type AppTab = 'path' | 'mushaf' | 'drills' | 'tajweed' | 'library' | 'groups' | 'review';

export type RecallMode = 'read' | 'hints' | 'hidden' | 'blank';

export type RecallGrade = 'missed' | 'hard' | 'good';

export type LoopOption = 1 | 3 | 5 | 0; // 0 = infinite loop

export interface ReciterOption {
  id: string;
  name: string;
  style: string;
}

export interface SurahMeta {
  number: number;
  name: string;
  englishName: string;
  englishNameTranslation: string;
  numberOfAyahs: number;
  revelationType: 'Meccan' | 'Medinan';
}

export type TajweedRuleGroup =
  | 'ghunna'
  | 'qalqalah'
  | 'madd'
  | 'ikhfa'
  | 'idgham'
  | 'iqlab'
  | 'silent';

export interface TajweedRuleInfo {
  group: TajweedRuleGroup;
  name: string;
  arabicName: string;
  color: string;
  shortTip: string;
  detail: string;
  letters?: string;
  exampleRef: string;
  exampleLabel: string;
}

export interface TajweedSegment {
  text: string;
  code: string | null;
  group: TajweedRuleGroup | null;
  color: string | null;
}

export interface VerseItem {
  reference: string;
  surahNumber: number;
  numberInSurah: number;
  arabicText: string;
  tajweedText: string;
  translation: string;
  transliteration: string;
  audioUrl: string | null;
}

export interface SurahBundle {
  meta: SurahMeta;
  reciterId: string;
  verses: VerseItem[];
}

export interface LessonNode {
  id: string;
  unitNumber: number;
  title: string;
  subtitle: string;
  arabicName: string;
  surahNumber: number;
  fromAyah: number;
  toAyah: number;
  xpReward: number;
}

export interface PathUnit {
  number: number;
  title: string;
  description: string;
  accentColor: string;
  lessons: LessonNode[];
}

export interface ReviewRecord {
  reference: string;
  surahNumber: number;
  numberInSurah: number;
  surahEnglishName: string;
  intervalDays: number;
  ease: number;
  repetitions: number;
  nextDueAt: number;
  lastReviewedAt: number;
  lapses: number;
  mastered: boolean;
}

export interface WeakWordRecord {
  key: string; // `${surah}:${ayah}:${wordIndex}`
  reference: string;
  surahNumber: number;
  ayahNumber: number;
  surahEnglishName: string;
  wordIndex: number; // 0-based
  arabicWord: string;
  errorCount: number;
  lastErrorType: string;
  lastSeenAt: number;
  resolved: boolean;
}

export interface HifzStore {
  reviews: Record<string, ReviewRecord>;
  completedLessons: Record<string, { completedAt: number; bestScore: number }>;
  weakWords: Record<string, WeakWordRecord>;
  pinnedSurahs: number[];
  xp: number;
  todayXp: number;
  dailyXpGoal: number;
  weeklyXp: number;
  weekKey: string;
  streakDays: number;
  streakFreezes: number;
  lastFreezeDate: string | null;
  lastPracticeDate: string | null;
  todayCount: number;
  todayDate: string;
  dailyGoal: number;
  totalReviews: number;
}

export interface TilawaIssue {
  id: string;
  surah: number;
  ayah: number;
  wordIndex: number; // 0-based within ayah
  errorClass: string;
  title: string;
  tip: string;
  kind: 'memorization' | 'tajweed';
  state: 'due' | 'confirmed' | 'resolved';
  maddNote?: string;
}

export interface FullCheckTarget {
  surahNumber: number;
  fromAyah: number;
  toAyah: number;
  title: string;
}
