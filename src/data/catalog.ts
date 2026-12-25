import type { PathUnit, ReciterOption } from '../types/hifz';

export const RECITERS: ReciterOption[] = [
  {
    id: 'ar.alafasy',
    name: 'Mishary Alafasy',
    style: 'Clear melodic pace',
  },
  {
    id: 'ar.husary',
    name: 'Mahmoud Al-Husary',
    style: 'Slow teacher recitation',
  },
  {
    id: 'ar.abdulbasitmurattal',
    name: 'Abdul Basit',
    style: 'Classic steady Murattal',
  },
];

export const ESSENTIAL_SURAH_NUMBERS = [
  1, 112, 113, 114, 108, 103, 110, 109, 107, 106, 105, 67, 36, 18, 55,
];

export const LOOP_OPTIONS: Array<{ value: 1 | 3 | 5 | 0; label: string }> = [
  { value: 1, label: '1×' },
  { value: 3, label: '3×' },
  { value: 5, label: '5×' },
  { value: 0, label: 'Loop' },
];

export const SPEED_OPTIONS = [0.75, 1, 1.25] as const;

export const HIFZ_PATH_UNITS: PathUnit[] = [
  {
    number: 1,
    title: 'Unit 1 · Opening Prayer',
    description: 'Build your foundation with Surah Al-Fatihah, recited in every prayer.',
    accentColor: '#1D7A4E',
    lessons: [
      {
        id: 'u1-fatihah-1',
        unitNumber: 1,
        title: 'Al-Fatihah · Part 1',
        subtitle: 'Verses 1–4',
        arabicName: 'الفاتحة',
        surahNumber: 1,
        fromAyah: 1,
        toAyah: 4,
        xpReward: 20,
      },
      {
        id: 'u1-fatihah-2',
        unitNumber: 1,
        title: 'Al-Fatihah · Part 2',
        subtitle: 'Verses 5–7',
        arabicName: 'الفاتحة',
        surahNumber: 1,
        fromAyah: 5,
        toAyah: 7,
        xpReward: 25,
      },
    ],
  },
  {
    number: 2,
    title: 'Unit 2 · Three Surahs of Protection',
    description: 'Short, powerful chapters ideal for morning, evening, and sleep.',
    accentColor: '#2563EB',
    lessons: [
      {
        id: 'u2-ikhlas',
        unitNumber: 2,
        title: 'Al-Ikhlas',
        subtitle: 'Verses 1–4',
        arabicName: 'الإخلاص',
        surahNumber: 112,
        fromAyah: 1,
        toAyah: 4,
        xpReward: 20,
      },
      {
        id: 'u2-falaq',
        unitNumber: 2,
        title: 'Al-Falaq',
        subtitle: 'Verses 1–5',
        arabicName: 'الفلق',
        surahNumber: 113,
        fromAyah: 1,
        toAyah: 5,
        xpReward: 25,
      },
      {
        id: 'u2-naas',
        unitNumber: 2,
        title: 'An-Naas',
        subtitle: 'Verses 1–6',
        arabicName: 'الناس',
        surahNumber: 114,
        fromAyah: 1,
        toAyah: 6,
        xpReward: 25,
      },
    ],
  },
  {
    number: 3,
    title: 'Unit 3 · Everyday Short Chapters',
    description: 'Quick 3- to 6-verse lessons to strengthen your daily prayer rotation.',
    accentColor: '#D9681A',
    lessons: [
      {
        id: 'u3-kawthar',
        unitNumber: 3,
        title: 'Al-Kawthar',
        subtitle: 'Verses 1–3',
        arabicName: 'الكوثر',
        surahNumber: 108,
        fromAyah: 1,
        toAyah: 3,
        xpReward: 15,
      },
      {
        id: 'u3-asr',
        unitNumber: 3,
        title: 'Al-Asr',
        subtitle: 'Verses 1–3',
        arabicName: 'العصر',
        surahNumber: 103,
        fromAyah: 1,
        toAyah: 3,
        xpReward: 15,
      },
      {
        id: 'u3-nasr',
        unitNumber: 3,
        title: 'An-Nasr',
        subtitle: 'Verses 1–3',
        arabicName: 'النصر',
        surahNumber: 110,
        fromAyah: 1,
        toAyah: 3,
        xpReward: 15,
      },
      {
        id: 'u3-kafirun',
        unitNumber: 3,
        title: 'Al-Kafirun',
        subtitle: 'Verses 1–6',
        arabicName: 'الكافرون',
        surahNumber: 109,
        fromAyah: 1,
        toAyah: 6,
        xpReward: 25,
      },
    ],
  },
  {
    number: 4,
    title: 'Unit 4 · Classic Favorites',
    description: 'Step up to beloved passages including the Throne Verse.',
    accentColor: '#8E24AA',
    lessons: [
      {
        id: 'u4-fil',
        unitNumber: 4,
        title: 'Al-Fil',
        subtitle: 'Verses 1–5',
        arabicName: 'الفيل',
        surahNumber: 105,
        fromAyah: 1,
        toAyah: 5,
        xpReward: 25,
      },
      {
        id: 'u4-quraysh',
        unitNumber: 4,
        title: 'Quraysh',
        subtitle: 'Verses 1–4',
        arabicName: 'قريش',
        surahNumber: 106,
        fromAyah: 1,
        toAyah: 4,
        xpReward: 20,
      },
      {
        id: 'u4-kursi',
        unitNumber: 4,
        title: 'Ayat al-Kursi',
        subtitle: 'Al-Baqarah 2:255',
        arabicName: 'آية الكرسي',
        surahNumber: 2,
        fromAyah: 255,
        toAyah: 255,
        xpReward: 40,
      },
    ],
  },
];

export const ALL_LESSONS = HIFZ_PATH_UNITS.flatMap((u) => u.lessons);

const ERROR_EXPLANATIONS: Record<
  string,
  { title: string; tip: string; kind: 'memorization' | 'tajweed' }
> = {
  wrong_word: {
    title: 'Different word',
    tip: 'Double-check this word and try saying it once more.',
    kind: 'memorization',
  },
  omitted_word: {
    title: 'Skipped word',
    tip: 'This word seemed missed — include it on your next pass.',
    kind: 'memorization',
  },
  added_word: {
    title: 'Extra word',
    tip: 'An extra word was heard here. Keep it crisp to the verse.',
    kind: 'memorization',
  },
  skipped_passage: {
    title: 'Skipped phrase',
    tip: 'A short phrase was skipped. Replay the audio to lock the bridge.',
    kind: 'memorization',
  },
  ghunna: {
    title: 'Ghunnah (nasal hold)',
    tip: 'Hold the nasal hum gently for 2 counts on Noon or Meem.',
    kind: 'tajweed',
  },
  qalqalah: {
    title: 'Qalqalah (echo bounce)',
    tip: 'Release the letter with a quick light bounce.',
    kind: 'tajweed',
  },
  madd_natural: {
    title: 'Madd (vowel stretch)',
    tip: 'Check the length of this stretched vowel against the audio.',
    kind: 'tajweed',
  },
  tafkheem: {
    title: 'Heavy letter (Tafkheem)',
    tip: 'Keep the back of your tongue slightly raised for a fuller sound.',
    kind: 'tajweed',
  },
  missing_shadda: {
    title: 'Missing Shaddah',
    tip: 'Press and double this letter slightly longer.',
    kind: 'tajweed',
  },
  short_vowel: {
    title: 'Short vowel',
    tip: 'Check the fatha, kasra, or damma mark on this word.',
    kind: 'tajweed',
  },
  long_vowel: {
    title: 'Long vowel',
    tip: 'Make sure the long vowel matches the written letters.',
    kind: 'tajweed',
  },
  vowel_length: {
    title: 'Vowel length',
    tip: 'Watch the timing between short and long vowels here.',
    kind: 'tajweed',
  },
};

export function describeTilawaError(errorClass: string): {
  title: string;
  tip: string;
  kind: 'memorization' | 'tajweed';
} {
  if (ERROR_EXPLANATIONS[errorClass]) return ERROR_EXPLANATIONS[errorClass];
  if (errorClass.startsWith('consonant_')) {
    return {
      title: 'Letter articulation',
      tip: 'Listen closely to this letter and match where it is pronounced.',
      kind: 'tajweed',
    };
  }
  return {
    title: 'Check this word',
    tip: 'Replay the recitation audio and compare carefully.',
    kind: 'memorization',
  };
}
