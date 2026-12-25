import type { SurahBundle, SurahMeta, VerseItem } from '../types/hifz';

const BASE_URL = 'https://api.alquran.cloud/v1';

let cachedSurahList: SurahMeta[] | null = null;
const cachedBundles = new Map<string, SurahBundle>();

interface RawSurahMeta {
  number: number;
  name: string;
  englishName: string;
  englishNameTranslation: string;
  numberOfAyahs: number;
  revelationType: 'Meccan' | 'Medinan';
}

interface RawAyah {
  numberInSurah: number;
  text: string;
  audio?: string;
}

interface RawSurahEdition {
  number: number;
  name: string;
  englishName: string;
  englishNameTranslation: string;
  numberOfAyahs: number;
  revelationType: 'Meccan' | 'Medinan';
  edition: {
    identifier: string;
  };
  ayahs: RawAyah[];
}

export async function fetchSurahList(): Promise<SurahMeta[]> {
  if (cachedSurahList) return cachedSurahList;
  const res = await fetch(`${BASE_URL}/surah`);
  if (!res.ok) {
    throw new Error('Could not load the list of chapters. Please check your connection.');
  }
  const json = await res.json();
  if (!Array.isArray(json?.data)) {
    throw new Error('Unexpected response while loading chapters.');
  }
  const list: SurahMeta[] = (json.data as RawSurahMeta[]).map((s) => ({
    number: s.number,
    name: s.name,
    englishName: s.englishName,
    englishNameTranslation: s.englishNameTranslation,
    numberOfAyahs: s.numberOfAyahs,
    revelationType: s.revelationType,
  }));
  cachedSurahList = list;
  return list;
}

export async function fetchSurahBundle(
  surahNumber: number,
  reciterId: string
): Promise<SurahBundle> {
  const key = `${surahNumber}:${reciterId}`;
  const cached = cachedBundles.get(key);
  if (cached) return cached;

  const editions = [
    'quran-uthmani',
    'quran-tajweed',
    'en.sahih',
    'en.transliteration',
    reciterId,
  ].join(',');
  const res = await fetch(`${BASE_URL}/surah/${surahNumber}/editions/${editions}`);
  if (!res.ok) {
    throw new Error(`Could not load Chapter ${surahNumber}. Please try again.`);
  }
  const json = await res.json();
  const data = json?.data as RawSurahEdition[] | undefined;
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(`Chapter ${surahNumber} data was empty.`);
  }

  const arabicEd = data.find((d) => d.edition.identifier === 'quran-uthmani') ?? data[0];
  const tajweedEd = data.find((d) => d.edition.identifier === 'quran-tajweed');
  const engEd = data.find((d) => d.edition.identifier === 'en.sahih');
  const translitEd = data.find((d) => d.edition.identifier === 'en.transliteration');
  const audioEd = data.find((d) => d.edition.identifier === reciterId);

  const verses: VerseItem[] = arabicEd.ayahs.map((ayah, idx) => ({
    reference: `${surahNumber}:${ayah.numberInSurah}`,
    surahNumber,
    numberInSurah: ayah.numberInSurah,
    arabicText: ayah.text,
    tajweedText: tajweedEd?.ayahs[idx]?.text ?? ayah.text,
    translation: engEd?.ayahs[idx]?.text ?? '',
    transliteration: translitEd?.ayahs[idx]?.text ?? '',
    audioUrl: audioEd?.ayahs[idx]?.audio ?? null,
  }));

  const bundle: SurahBundle = {
    meta: {
      number: arabicEd.number,
      name: arabicEd.name,
      englishName: arabicEd.englishName,
      englishNameTranslation: arabicEd.englishNameTranslation,
      numberOfAyahs: arabicEd.numberOfAyahs,
      revelationType: arabicEd.revelationType,
    },
    reciterId,
    verses,
  };

  cachedBundles.set(key, bundle);
  return bundle;
}

export interface MushafAyah {
  reference: string;
  surahNumber: number;
  surahName: string;
  surahEnglishName: string;
  numberInSurah: number;
  juz: number;
  tajweedText: string;
  translation: string;
  audioUrl: string | null;
}

export interface MushafPageBundle {
  pageNumber: number;
  juz: number;
  reciterId: string;
  ayahs: MushafAyah[];
}

const cachedPages = new Map<string, MushafPageBundle>();
const cachedSurahStartPages = new Map<number, number>();

interface RawPageAyah {
  numberInSurah: number;
  juz: number;
  text: string;
  audio?: string;
  surah: {
    number: number;
    name: string;
    englishName: string;
  };
}

export async function fetchMushafPage(
  pageNumber: number,
  reciterId: string
): Promise<MushafPageBundle> {
  const safePage = Math.max(1, Math.min(604, Math.round(pageNumber)));
  const key = `${safePage}:${reciterId}`;
  const cached = cachedPages.get(key);
  if (cached) return cached;

  const [tajRes, engRes, audRes] = await Promise.all([
    fetch(`${BASE_URL}/page/${safePage}/quran-tajweed`),
    fetch(`${BASE_URL}/page/${safePage}/en.sahih`),
    fetch(`${BASE_URL}/page/${safePage}/${reciterId}`),
  ]);

  if (!tajRes.ok) {
    throw new Error(`Could not load Mushaf page ${safePage}. Please try again.`);
  }

  const tajJson = await tajRes.json();
  const engJson = engRes.ok ? await engRes.json() : null;
  const audJson = audRes.ok ? await audRes.json() : null;

  const tajAyahs = (tajJson?.data?.ayahs ?? []) as RawPageAyah[];
  const engAyahs = (engJson?.data?.ayahs ?? []) as RawPageAyah[];
  const audAyahs = (audJson?.data?.ayahs ?? []) as RawPageAyah[];

  const ayahs: MushafAyah[] = tajAyahs.map((a, idx) => ({
    reference: `${a.surah.number}:${a.numberInSurah}`,
    surahNumber: a.surah.number,
    surahName: a.surah.name,
    surahEnglishName: a.surah.englishName,
    numberInSurah: a.numberInSurah,
    juz: a.juz,
    tajweedText: a.text,
    translation: engAyahs[idx]?.text ?? '',
    audioUrl: audAyahs[idx]?.audio ?? null,
  }));

  const bundle: MushafPageBundle = {
    pageNumber: safePage,
    juz: ayahs[0]?.juz ?? 1,
    reciterId,
    ayahs,
  };
  cachedPages.set(key, bundle);
  return bundle;
}

export async function fetchSurahStartPage(surahNumber: number): Promise<number> {
  const cached = cachedSurahStartPages.get(surahNumber);
  if (cached) return cached;
  const res = await fetch(`${BASE_URL}/ayah/${surahNumber}:1/quran-uthmani`);
  if (!res.ok) return 1;
  const json = await res.json();
  const page = Number(json?.data?.page);
  const safe = Number.isFinite(page) && page >= 1 && page <= 604 ? page : 1;
  cachedSurahStartPages.set(surahNumber, safe);
  return safe;
}

