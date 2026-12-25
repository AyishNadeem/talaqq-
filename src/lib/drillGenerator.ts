import { getFirstLetterHint, splitArabicWords } from './arabicWords';
import {
  getWordRuleGroups,
  parseTajweedWords,
  TAJWEED_RULE_MAP,
} from './tajweed';
import type {
  TajweedRuleGroup,
  TajweedSegment,
  VerseItem,
  WeakWordRecord,
} from '../types/hifz';

export type DrillMode =
  | 'mix'
  | 'order'
  | 'blank'
  | 'listen'
  | 'meaning'
  | 'tajweed'
  | 'next'
  | 'recall';

export type QuestionKind =
  | 'order'
  | 'blank'
  | 'listen'
  | 'meaning'
  | 'tajweed'
  | 'next'
  | 'recall';

export type DifficultyTier = 'warmup' | 'steady' | 'deep';

export interface DrillChoice {
  id: string;
  label: string;
  arabic?: string;
  sublabel?: string;
  color?: string;
}

export interface DrillQuestion {
  id: string;
  signature: string;
  kind: QuestionKind;
  variantLabel: string;
  promptLabel: string;
  surahNumber: number;
  surahEnglishName: string;
  ayahNumber: number;
  reference: string;
  audioUrl: string | null;
  difficulty: DifficultyTier;

  // Shared context
  translation?: string;
  fullArabic?: string;

  // Order (full verse or phrase slice)
  orderedWords?: string[];
  shuffledTiles?: Array<{ id: string; text: string }>;
  sliceOffset?: number;
  isPhraseSlice?: boolean;

  // Blank (single or multi-blank)
  blankIndices?: number[];
  blankChoicesBySlot?: Record<number, string[]>;

  // Listen / Next / Meaning / Tajweed / Recall multiple choice
  promptArabic?: string;
  promptText?: string;
  promptIsArabic?: boolean;
  choices?: DrillChoice[];
  correctChoiceId?: string;

  // Tajweed spotlight
  tajweedWordSegments?: TajweedSegment[];
  tajweedTargetGroup?: TajweedRuleGroup;
  tajweedExplanation?: string;

  // Recall skeleton (first-letter cues / self-grade)
  skeletonWords?: Array<{ hint: string; full: string }>;
  isSelfGraded?: boolean;
}

export interface DrillGeneratorContext {
  surahNumber: number;
  surahEnglishName: string;
  verses: VerseItem[];
  mode: DrillMode;
  focusAyah: number | null; // null = entire chapter
  streak: number;
  recentSignatures: string[];
  lastKind: QuestionKind | null;
  kindMissCounts: Partial<Record<QuestionKind, number>>;
  weakWords: WeakWordRecord[];
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function randInt(min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.floor(Math.random() * (max - min + 1));
}

export function getDifficultyTier(streak: number): DifficultyTier {
  if (streak >= 7) return 'deep';
  if (streak >= 3) return 'steady';
  return 'warmup';
}

export const DIFFICULTY_LABELS: Record<DifficultyTier, string> = {
  warmup: 'Warm-up',
  steady: 'Steady',
  deep: 'Deep Recall',
};

export const QUESTION_KIND_LABELS: Record<QuestionKind, string> = {
  order: 'Word Order',
  blank: 'Fill Blank',
  listen: 'Listen',
  meaning: 'Meaning',
  tajweed: 'Tajweed',
  next: 'Next Verse',
  recall: 'Recall',
};

let seqCounter = 0;
function nextUid(prefix: string): string {
  seqCounter += 1;
  return `${prefix}-${seqCounter}-${Math.random().toString(36).slice(2, 6)}`;
}

function pickUniqueDistractors(
  pool: string[],
  exclude: Set<string>,
  targetLen: number,
  count: number
): string[] {
  const filtered = pool.filter((w) => !exclude.has(w) && w.trim().length > 0);
  // Prefer words of similar character length so distractors feel natural and non-trivial
  const sorted = shuffle(filtered).sort(
    (a, b) => Math.abs(a.length - targetLen) - Math.abs(b.length - targetLen)
  );
  const topSlice = shuffle(sorted.slice(0, Math.min(sorted.length, count * 3)));
  return topSlice.slice(0, count);
}

function hasAnyTajweedRule(verse: VerseItem): boolean {
  const words = parseTajweedWords(verse.tajweedText);
  return words.some((segs) =>
    getWordRuleGroups(segs).some((g) => g !== 'silent')
  );
}

function buildOrderQuestion(
  verse: VerseItem,
  ctx: DrillGeneratorContext,
  difficulty: DifficultyTier
): DrillQuestion | null {
  const allWords = splitArabicWords(verse.arabicText);
  if (allWords.length < 2) return null;

  let sliceOffset = 0;
  let isPhraseSlice = false;
  let targetWords = allWords;

  // For long ayahs (or deep rounds on medium ayahs), create rotating phrase slices so
  // even a single long ayah yields dozens of distinct ordering drills.
  const maxWindow = difficulty === 'deep' ? 7 : 6;
  const minWindow = Math.min(4, allWords.length);
  if (allWords.length > maxWindow || (allWords.length >= 6 && Math.random() < 0.4)) {
    const winLen = randInt(minWindow, Math.min(maxWindow, allWords.length));
    const maxStart = allWords.length - winLen;
    // Try to pick a start offset not seen recently
    const starts = shuffle(Array.from({ length: maxStart + 1 }, (_, i) => i));
    sliceOffset =
      starts.find(
        (s) =>
          !ctx.recentSignatures.includes(`order:${verse.reference}:${s}:${winLen}`)
      ) ?? starts[0];
    targetWords = allWords.slice(sliceOffset, sliceOffset + winLen);
    isPhraseSlice = winLen < allWords.length;
  }

  let shuffled = shuffle(
    targetWords.map((text, idx) => ({ id: nextUid(`tile-${idx}`), text }))
  );
  if (
    shuffled.length > 1 &&
    shuffled.every((t, idx) => t.text === targetWords[idx])
  ) {
    shuffled = [...shuffled.slice(1), shuffled[0]];
  }

  return {
    id: nextUid('order'),
    signature: `order:${verse.reference}:${sliceOffset}:${targetWords.length}`,
    kind: 'order',
    variantLabel: isPhraseSlice
      ? `Phrase (words ${sliceOffset + 1}–${sliceOffset + targetWords.length})`
      : 'Full verse',
    promptLabel: isPhraseSlice
      ? 'Put this phrase in the right order'
      : 'Put the words in order',
    surahNumber: ctx.surahNumber,
    surahEnglishName: ctx.surahEnglishName,
    ayahNumber: verse.numberInSurah,
    reference: verse.reference,
    audioUrl: verse.audioUrl,
    difficulty,
    translation: verse.translation,
    fullArabic: verse.arabicText,
    orderedWords: targetWords,
    shuffledTiles: shuffled,
    sliceOffset,
    isPhraseSlice,
  };
}

function buildBlankQuestion(
  verse: VerseItem,
  ctx: DrillGeneratorContext,
  difficulty: DifficultyTier,
  allSurahWords: string[]
): DrillQuestion | null {
  const words = splitArabicWords(verse.arabicText);
  if (words.length < 2) return null;

  // Prefer weak words from this ayah if the user has struggled with them
  const verseWeakIndices = ctx.weakWords
    .filter((w) => w.reference === verse.reference && !w.resolved && w.wordIndex < words.length)
    .map((w) => w.wordIndex);

  const wantTwoBlanks =
    words.length >= 5 && (difficulty === 'deep' || (difficulty === 'steady' && Math.random() < 0.35));
  const targetCount = wantTwoBlanks ? 2 : 1;

  const candidateIndices = shuffle(
    Array.from({ length: words.length }, (_, idx) => idx)
  );
  // Put weak indices first if not recently tested
  const orderedCandidates = [
    ...shuffle(verseWeakIndices),
    ...candidateIndices.filter((i) => !verseWeakIndices.includes(i)),
  ];

  const chosen: number[] = [];
  for (const idx of orderedCandidates) {
    if (chosen.length >= targetCount) break;
    if (chosen.includes(idx)) continue;
    const sig = `blank:${verse.reference}:${idx}`;
    if (chosen.length === 0 && ctx.recentSignatures.includes(sig) && orderedCandidates.length > 2) {
      continue;
    }
    chosen.push(idx);
  }
  if (chosen.length === 0) {
    chosen.push(orderedCandidates[0] ?? 0);
  }
  chosen.sort((a, b) => a - b);

  // Build distractor pool from this surah (falling back to other words in this verse if surah is tiny)
  const wordPool = allSurahWords.length >= 6 ? allSurahWords : words;
  const blankChoicesBySlot: Record<number, string[]> = {};
  for (const idx of chosen) {
    const answer = words[idx];
    const exclude = new Set([answer]);
    const distractors = pickUniqueDistractors(wordPool, exclude, answer.length, 3);
    blankChoicesBySlot[idx] = shuffle([answer, ...distractors]);
  }

  return {
    id: nextUid('blank'),
    signature: `blank:${verse.reference}:${chosen.join(',')}`,
    kind: 'blank',
    variantLabel: chosen.length > 1 ? `${chosen.length} missing words` : 'Missing word',
    promptLabel:
      chosen.length > 1
        ? 'Fill in each missing word in order'
        : 'Fill in the missing word',
    surahNumber: ctx.surahNumber,
    surahEnglishName: ctx.surahEnglishName,
    ayahNumber: verse.numberInSurah,
    reference: verse.reference,
    audioUrl: verse.audioUrl,
    difficulty,
    translation: verse.translation,
    fullArabic: verse.arabicText,
    orderedWords: words,
    blankIndices: chosen,
    blankChoicesBySlot,
  };
}

function buildListenQuestion(
  verse: VerseItem,
  ctx: DrillGeneratorContext,
  difficulty: DifficultyTier,
  allSurahWords: string[]
): DrillQuestion | null {
  if (!verse.audioUrl) return null;

  // On single-ayah focus (or 40% of the time on chapter mode), use "Listen & Spot the Word"
  // so single-ayah learners still get audio ear-training without repeating 1 verse.
  const words = splitArabicWords(verse.arabicText);
  const useWordSpot =
    (ctx.focusAyah !== null || ctx.verses.length < 3 || Math.random() < 0.4) &&
    words.length >= 3 &&
    allSurahWords.length >= 5;

  if (useWordSpot) {
    const slotCandidates = shuffle(
      Array.from({ length: words.length }, (_, i) => i)
    );
    const blankIdx =
      slotCandidates.find(
        (i) => !ctx.recentSignatures.includes(`listen-word:${verse.reference}:${i}`)
      ) ?? slotCandidates[0];
    const answer = words[blankIdx];
    const distractors = pickUniqueDistractors(
      allSurahWords,
      new Set([answer]),
      answer.length,
      3
    );
    const choices: DrillChoice[] = shuffle([answer, ...distractors]).map((w) => ({
      id: w,
      label: w,
      arabic: w,
    }));

    return {
      id: nextUid('listen-word'),
      signature: `listen-word:${verse.reference}:${blankIdx}`,
      kind: 'listen',
      variantLabel: 'Hear the missing word',
      promptLabel: 'Listen and pick the word that belongs in the blank',
      surahNumber: ctx.surahNumber,
      surahEnglishName: ctx.surahEnglishName,
      ayahNumber: verse.numberInSurah,
      reference: verse.reference,
      audioUrl: verse.audioUrl,
      difficulty,
      translation: verse.translation,
      fullArabic: verse.arabicText,
      orderedWords: words,
      blankIndices: [blankIdx],
      choices,
      correctChoiceId: answer,
    };
  }

  // Classic: Listen to full ayah audio & pick the matching Arabic verse
  const distractors = shuffle(
    ctx.verses.filter((v) => v.numberInSurah !== verse.numberInSurah)
  ).slice(0, 3);
  const choices: DrillChoice[] = shuffle([verse, ...distractors]).map((v) => ({
    id: v.reference,
    label: v.arabicText,
    arabic: v.arabicText,
  }));

  return {
    id: nextUid('listen-verse'),
    signature: `listen-verse:${verse.reference}`,
    kind: 'listen',
    variantLabel: 'Identify the verse',
    promptLabel: 'Listen and pick the matching verse',
    surahNumber: ctx.surahNumber,
    surahEnglishName: ctx.surahEnglishName,
    ayahNumber: verse.numberInSurah,
    reference: verse.reference,
    audioUrl: verse.audioUrl,
    difficulty,
    translation: verse.translation,
    fullArabic: verse.arabicText,
    choices,
    correctChoiceId: verse.reference,
  };
}

function buildMeaningQuestion(
  verse: VerseItem,
  ctx: DrillGeneratorContext,
  difficulty: DifficultyTier
): DrillQuestion | null {
  const cleanTranslation = verse.translation.trim();
  if (!cleanTranslation || ctx.verses.length < 2) return null;

  const reverse =
    difficulty === 'deep'
      ? Math.random() < 0.65
      : Math.random() < 0.45;

  const distractors = shuffle(
    ctx.verses.filter(
      (v) =>
        v.numberInSurah !== verse.numberInSurah &&
        v.translation.trim() !== cleanTranslation
    )
  ).slice(0, 3);
  if (distractors.length < 1) return null;

  const pool = shuffle([verse, ...distractors]);

  if (reverse) {
    // English meaning -> Pick Arabic verse
    return {
      id: nextUid('meaning-en'),
      signature: `meaning-en:${verse.reference}`,
      kind: 'meaning',
      variantLabel: 'English to Arabic',
      promptLabel: 'Which Arabic verse matches this meaning?',
      surahNumber: ctx.surahNumber,
      surahEnglishName: ctx.surahEnglishName,
      ayahNumber: verse.numberInSurah,
      reference: verse.reference,
      audioUrl: verse.audioUrl,
      difficulty,
      promptText: cleanTranslation,
      promptIsArabic: false,
      translation: cleanTranslation,
      fullArabic: verse.arabicText,
      choices: pool.map((v) => ({
        id: v.reference,
        label: v.arabicText,
        arabic: v.arabicText,
      })),
      correctChoiceId: verse.reference,
    };
  }

  // Arabic verse -> Pick English meaning
  return {
    id: nextUid('meaning-ar'),
    signature: `meaning-ar:${verse.reference}`,
    kind: 'meaning',
    variantLabel: 'Arabic to English',
    promptLabel: 'What is the meaning of this verse?',
    surahNumber: ctx.surahNumber,
    surahEnglishName: ctx.surahEnglishName,
    ayahNumber: verse.numberInSurah,
    reference: verse.reference,
    audioUrl: verse.audioUrl,
    difficulty,
    promptArabic: verse.arabicText,
    promptIsArabic: true,
    translation: cleanTranslation,
    fullArabic: verse.arabicText,
    choices: pool.map((v) => ({
      id: v.reference,
      label: v.translation.trim(),
    })),
    correctChoiceId: verse.reference,
  };
}

function buildTajweedQuestion(
  verse: VerseItem,
  ctx: DrillGeneratorContext,
  difficulty: DifficultyTier
): DrillQuestion | null {
  const words = parseTajweedWords(verse.tajweedText);
  // Collect all words with a pronounceable Tajweed rule (excluding plain 'silent' connectors)
  const ruleSpots: Array<{
    wordIndex: number;
    segs: TajweedSegment[];
    group: TajweedRuleGroup;
  }> = [];

  words.forEach((segs, wordIndex) => {
    const groups = getWordRuleGroups(segs).filter((g) => g !== 'silent');
    for (const group of groups) {
      ruleSpots.push({ wordIndex, segs, group });
    }
  });

  if (ruleSpots.length === 0) return null;

  const shuffledSpots = shuffle(ruleSpots);
  const chosen =
    shuffledSpots.find(
      (s) =>
        !ctx.recentSignatures.includes(`tajweed:${verse.reference}:${s.wordIndex}:${s.group}`)
    ) ?? shuffledSpots[0];

  const correctInfo = TAJWEED_RULE_MAP.get(chosen.group);
  if (!correctInfo) return null;

  const allGroups: TajweedRuleGroup[] = [
    'ghunna',
    'qalqalah',
    'madd',
    'ikhfa',
    'idgham',
    'iqlab',
  ];
  const distractors = shuffle(
    allGroups.filter((g) => g !== chosen.group)
  ).slice(0, 3);

  const choices: DrillChoice[] = shuffle([chosen.group, ...distractors]).map((g) => {
    const info = TAJWEED_RULE_MAP.get(g)!;
    return {
      id: g,
      label: info.name.replace(/\s*\(.*?\)\s*/, ''),
      sublabel: info.arabicName,
      color: info.color,
    };
  });

  return {
    id: nextUid('tajweed'),
    signature: `tajweed:${verse.reference}:${chosen.wordIndex}:${chosen.group}`,
    kind: 'tajweed',
    variantLabel: 'Spot the rule',
    promptLabel: 'Which Tajweed rule applies to the highlighted letters?',
    surahNumber: ctx.surahNumber,
    surahEnglishName: ctx.surahEnglishName,
    ayahNumber: verse.numberInSurah,
    reference: verse.reference,
    audioUrl: verse.audioUrl,
    difficulty,
    translation: verse.translation,
    fullArabic: verse.arabicText,
    tajweedWordSegments: chosen.segs,
    tajweedTargetGroup: chosen.group,
    tajweedExplanation: `${correctInfo.name}: ${correctInfo.shortTip}`,
    choices,
    correctChoiceId: chosen.group,
  };
}

function buildNextQuestion(
  verse: VerseItem,
  ctx: DrillGeneratorContext,
  difficulty: DifficultyTier
): DrillQuestion | null {
  if (ctx.verses.length < 2) return null;
  const currentPos = ctx.verses.findIndex((v) => v.numberInSurah === verse.numberInSurah);
  if (currentPos < 0 || currentPos >= ctx.verses.length - 1) return null;

  const correctNext = ctx.verses[currentPos + 1];
  const distractors = shuffle(
    ctx.verses.filter(
      (v) =>
        v.numberInSurah !== verse.numberInSurah &&
        v.numberInSurah !== correctNext.numberInSurah
    )
  ).slice(0, 3);

  const words = splitArabicWords(verse.arabicText);
  // Deep mode can show only the tail ending of the verse as a realistic memory bridge!
  const useEndingCue = difficulty === 'deep' && words.length >= 5;
  const promptArabic = useEndingCue ? `… ${words.slice(-3).join(' ')}` : verse.arabicText;

  return {
    id: nextUid('next'),
    signature: `next:${verse.reference}:${useEndingCue ? 'tail' : 'full'}`,
    kind: 'next',
    variantLabel: useEndingCue ? 'Ending bridge' : 'Verse chain',
    promptLabel: useEndingCue
      ? 'Which verse comes right after this ending?'
      : 'Which verse comes next?',
    surahNumber: ctx.surahNumber,
    surahEnglishName: ctx.surahEnglishName,
    ayahNumber: verse.numberInSurah,
    reference: verse.reference,
    audioUrl: verse.audioUrl,
    difficulty,
    promptArabic,
    promptIsArabic: true,
    translation: verse.translation,
    fullArabic: correctNext.arabicText,
    choices: shuffle([correctNext, ...distractors]).map((v) => ({
      id: v.reference,
      label: v.arabicText,
      arabic: v.arabicText,
    })),
    correctChoiceId: correctNext.reference,
  };
}

function buildRecallQuestion(
  verse: VerseItem,
  ctx: DrillGeneratorContext,
  difficulty: DifficultyTier
): DrillQuestion | null {
  const words = splitArabicWords(verse.arabicText);
  if (words.length < 2) return null;

  // Toggle between full first-letter skeleton recall (self-graded) and masked cue pick
  const skeletonWords = words.map((w) => ({
    hint: getFirstLetterHint(w),
    full: w,
  }));

  return {
    id: nextUid('recall'),
    signature: `recall:${verse.reference}:${difficulty}`,
    kind: 'recall',
    variantLabel: difficulty === 'deep' ? 'No-hint recall' : 'First-letter recall',
    promptLabel:
      difficulty === 'deep'
        ? 'Recite this verse from memory, then reveal to check'
        : 'Use the first-letter cues to recite aloud, then reveal',
    surahNumber: ctx.surahNumber,
    surahEnglishName: ctx.surahEnglishName,
    ayahNumber: verse.numberInSurah,
    reference: verse.reference,
    audioUrl: verse.audioUrl,
    difficulty,
    translation: verse.translation,
    fullArabic: verse.arabicText,
    skeletonWords,
    isSelfGraded: true,
  };
}

/**
 * Generates the next fresh, non-repetitive drill question for a chapter or single ayah.
 * Adapts to recent question signatures, miss history, weak words, and session streak.
 */
export function generateNextQuestion(ctx: DrillGeneratorContext): DrillQuestion | null {
  const { verses, focusAyah, mode } = ctx;
  if (verses.length === 0) return null;

  const difficulty = getDifficultyTier(ctx.streak);
  const allSurahWords = Array.from(
    new Set(verses.flatMap((v) => splitArabicWords(v.arabicText)))
  );

  // Target verse pool (either locked to a single ayah or entire chapter)
  const focusPool =
    focusAyah !== null
      ? verses.filter((v) => v.numberInSurah === focusAyah)
      : verses;
  const targetPool = focusPool.length > 0 ? focusPool : verses;

  // Weighted candidate order of question kinds
  const allKinds: QuestionKind[] = [
    'order',
    'blank',
    'listen',
    'tajweed',
    'meaning',
    'next',
    'recall',
  ];

  const candidateKinds = (() => {
    if (mode !== 'mix') return [mode];
    const weighted: QuestionKind[] = [];
    for (const kind of allKinds) {
      // Skip repeating the exact same kind back-to-back in Mix mode
      if (kind === ctx.lastKind) continue;
      const misses = ctx.kindMissCounts[kind] ?? 0;
      const weight = 1 + Math.min(3, misses);
      for (let w = 0; w < weight; w += 1) {
        weighted.push(kind);
      }
    }
    return shuffle(weighted);
  })();

  // Prioritize verses that haven't been seen recently, with slight nudge toward verses with weak words
  const weakRefs = new Set(
    ctx.weakWords.filter((w) => !w.resolved).map((w) => w.reference)
  );
  const scoredVerses = shuffle(targetPool).sort((a, b) => {
    const aRecent = ctx.recentSignatures.filter((s) => s.includes(a.reference)).length;
    const bRecent = ctx.recentSignatures.filter((s) => s.includes(b.reference)).length;
    const aWeak = weakRefs.has(a.reference) ? -0.7 : 0;
    const bWeak = weakRefs.has(b.reference) ? -0.7 : 0;
    return aRecent + aWeak - (bRecent + bWeak);
  });

  // Try matching kind + verse pairs that avoid recent signatures first
  const tryBuild = (kind: QuestionKind, verse: VerseItem): DrillQuestion | null => {
    switch (kind) {
      case 'order':
        return buildOrderQuestion(verse, ctx, difficulty);
      case 'blank':
        return buildBlankQuestion(verse, ctx, difficulty, allSurahWords);
      case 'listen':
        return buildListenQuestion(verse, ctx, difficulty, allSurahWords);
      case 'meaning':
        return buildMeaningQuestion(verse, ctx, difficulty);
      case 'tajweed':
        return hasAnyTajweedRule(verse)
          ? buildTajweedQuestion(verse, ctx, difficulty)
          : null;
      case 'next':
        return buildNextQuestion(verse, ctx, difficulty);
      case 'recall':
        return buildRecallQuestion(verse, ctx, difficulty);
    }
  };

  // Pass 1: strictly avoid recently seen signatures
  const triedPairs = new Set<string>();
  for (const kind of candidateKinds) {
    for (const verse of scoredVerses) {
      const pairKey = `${kind}:${verse.reference}`;
      if (triedPairs.has(pairKey)) continue;
      triedPairs.add(pairKey);
      const q = tryBuild(kind, verse);
      if (q && !ctx.recentSignatures.includes(q.signature)) {
        return q;
      }
    }
  }

  // Pass 2: allow any valid question in requested mode or any fallback kind
  const fallbackKinds = mode !== 'mix' ? [mode, ...allKinds] : allKinds;
  for (const kind of fallbackKinds) {
    for (const verse of scoredVerses) {
      const q = tryBuild(kind, verse);
      if (q) return q;
    }
  }

  return null;
}

/**
 * Generates an initial batch of unique questions for fixed-length rounds (5 or 10).
 */
export function generateBatch(
  baseCtx: Omit<DrillGeneratorContext, 'recentSignatures' | 'lastKind'>,
  count: number
): DrillQuestion[] {
  const results: DrillQuestion[] = [];
  const recent: string[] = [];
  let lastKind: QuestionKind | null = null;

  for (let i = 0; i < count; i += 1) {
    const q = generateNextQuestion({
      ...baseCtx,
      recentSignatures: recent,
      lastKind,
    });
    if (!q) break;
    results.push(q);
    recent.push(q.signature);
    if (recent.length > 16) recent.shift();
    lastKind = q.kind;
  }

  return results;
}
