import type {
  TajweedRuleGroup,
  TajweedRuleInfo,
  TajweedSegment,
} from '../types/hifz';

export const TAJWEED_RULES: TajweedRuleInfo[] = [
  {
    group: 'ghunna',
    name: 'Ghunnah (Nasal Sound)',
    arabicName: 'غنة',
    color: '#D9681A',
    shortTip: 'Hold the hum through your nose for 2 counts.',
    detail:
      'Whenever Noon (نّ) or Meem (مّ) has a shaddah, let the sound vibrate gently through your nose for 2 beats.',
    letters: 'نّ · مّ',
    exampleRef: '114:1',
    exampleLabel: 'An-Naas 114:1',
  },
  {
    group: 'qalqalah',
    name: 'Qalqalah (Echo Bounce)',
    arabicName: 'قلقلة',
    color: '#C9182B',
    shortTip: 'Give the letter a light, quick bouncing echo.',
    detail:
      'When any of these 5 letters carries a sukūn (or you pause on it), release it with a subtle, crisp bounce — without adding a vowel.',
    letters: 'ق · ط · ب · ج · د',
    exampleRef: '112:1',
    exampleLabel: 'Al-Ikhlas 112:1',
  },
  {
    group: 'madd',
    name: 'Madd (Vowel Stretch)',
    arabicName: 'مدّ',
    color: '#2563EB',
    shortTip: 'Stretch the long vowel smoothly for 2–6 counts.',
    detail:
      'Elongate the vowel clearly: 2 counts for normal Madd, 4–5 when followed by hamzah, and 6 counts for necessary Madd.',
    letters: 'ا · و · ي',
    exampleRef: '1:7',
    exampleLabel: 'Al-Fatihah 1:7',
  },
  {
    group: 'ikhfa',
    name: 'Ikhfa (Hidden Sound)',
    arabicName: 'إخفاء',
    color: '#8E24AA',
    shortTip: 'Hide the "n" lightly while humming softly.',
    detail:
      'Instead of pronouncing a sharp "n" on Noon Sākinah or Tanwīn, soften it halfway toward the next letter with a 2-count nasal hum.',
    letters: '15 letters after نْ',
    exampleRef: '113:2',
    exampleLabel: 'Al-Falaq 113:2',
  },
  {
    group: 'idgham',
    name: 'Idgham (Blended Sound)',
    arabicName: 'إدغام',
    color: '#15803D',
    shortTip: 'Merge the "n" smoothly into the next letter.',
    detail:
      'Blend Noon Sākinah or Tanwīn into letters ي ر م ل و ن. Letters ي ن م و carry a nasal hum; ر and ل merge cleanly without humming.',
    letters: 'ي · ر · م · ل · و · ن',
    exampleRef: '111:3',
    exampleLabel: 'Al-Masad 111:3',
  },
  {
    group: 'iqlab',
    name: 'Iqlab (Turn N to M)',
    arabicName: 'إقلاب',
    color: '#0284C7',
    shortTip: 'Change the "n" into a soft hummed "m" before ب.',
    detail:
      'When Noon Sākinah or Tanwīn comes right before Bā (ب), close your lips gently to turn it into a hidden Meem for 2 counts.',
    letters: 'نْ / ً ٍ ٌ + ب',
    exampleRef: '104:4',
    exampleLabel: 'Al-Humazah 104:4',
  },
  {
    group: 'silent',
    name: 'Silent / Connecting Letter',
    arabicName: 'همزة الوصل / لام شمسية',
    color: '#8B908A',
    shortTip: 'Skip this faded letter when reading straight through.',
    detail:
      'Grey letters mark Hamzat ul-Wasl, silent letters, and Laam Shamsiyyah — do not pronounce them when connecting from the word before.',
    letters: 'ٱ · ل (solar)',
    exampleRef: '1:1',
    exampleLabel: 'Al-Fatihah 1:1',
  },
];

export const TAJWEED_RULE_MAP = new Map<TajweedRuleGroup, TajweedRuleInfo>(
  TAJWEED_RULES.map((r) => [r.group, r])
);

const CODE_TO_GROUP: Record<string, TajweedRuleGroup> = {
  g: 'ghunna',
  q: 'qalqalah',
  n: 'madd',
  p: 'madd',
  m: 'madd',
  o: 'madd',
  f: 'ikhfa',
  c: 'ikhfa',
  a: 'idgham',
  u: 'idgham',
  w: 'idgham',
  d: 'idgham',
  b: 'idgham',
  i: 'iqlab',
  h: 'silent',
  l: 'silent',
  s: 'silent',
};

function makeSegment(text: string, code: string | null): TajweedSegment {
  const group = code ? (CODE_TO_GROUP[code] ?? null) : null;
  const color = group ? (TAJWEED_RULE_MAP.get(group)?.color ?? null) : null;
  return { text, code, group, color };
}

/**
 * Full stack-based parser for Al-Quran Cloud `quran-tajweed` inline markup.
 * Handles:
 * - Standard tags: `[h:1[ٱ]`
 * - Tags without numeric ID: `[l[ل]`, `[n[ـٰ]`, `[q[د]`
 * - Nested tags: `[a:5[مِنْ [g[مِّ]ثْلِهِ]`
 * - Multi-word spans across whitespace: `[a:2[مِنۢ ] [g[بَ]عْدِ]`
 * - Unclosed/malformed stray markers cleanly stripped without hiding subsequent colors
 */
export function parseTajweedWords(tajweedRaw: string): TajweedSegment[][] {
  if (!tajweedRaw) return [];

  const allSegments: TajweedSegment[] = [];
  const stack: Array<string | null> = [];
  let buffer = '';

  const flush = () => {
    if (!buffer) return;
    // Innermost active rule on stack wins
    let activeCode: string | null = null;
    for (let k = stack.length - 1; k >= 0; k -= 1) {
      if (stack[k]) {
        activeCode = stack[k];
        break;
      }
    }
    allSegments.push(makeSegment(buffer, activeCode));
    buffer = '';
  };

  let i = 0;
  const len = tajweedRaw.length;

  while (i < len) {
    const ch = tajweedRaw[i];

    if (ch === '[') {
      // Match `[code[:digits][` or `[code[`
      const slice = tajweedRaw.slice(i, Math.min(len, i + 16));
      const openMatch = slice.match(/^\[([a-zA-Z])(?::\d+)?\[/);
      if (openMatch) {
        flush();
        stack.push(openMatch[1].toLowerCase());
        i += openMatch[0].length;
        continue;
      }
      // Handle rare Al-Quran Cloud shorthand `[code` immediately followed by text then `]` (no second `[`)
      const shortMatch = slice.match(/^\[([a-zA-Z])(?::\d+)?\s/);
      if (shortMatch) {
        flush();
        stack.push(shortMatch[1].toLowerCase());
        i += shortMatch[0].length;
        continue;
      }
      // Stray literal '[' — skip if it's part of a broken tag prefix like `[123:`
      if (/^\[\d+:/.test(slice)) {
        i += 1;
        continue;
      }
    }

    if (ch === ']' && stack.length > 0) {
      flush();
      stack.pop();
      i += 1;
      continue;
    }

    buffer += ch;
    i += 1;
  }

  flush();

  // Split flat segments into space-delimited Arabic words while keeping exact colors per character span
  const words: TajweedSegment[][] = [];
  let currentWord: TajweedSegment[] = [];

  for (const seg of allSegments) {
    const parts = seg.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        if (currentWord.length > 0) {
          words.push(currentWord);
          currentWord = [];
        }
      } else {
        currentWord.push({
          text: part,
          code: seg.code,
          group: seg.group,
          color: seg.color,
        });
      }
    }
  }
  if (currentWord.length > 0) {
    words.push(currentWord);
  }

  return words;
}

export function getWordRuleGroups(wordSegments: TajweedSegment[]): TajweedRuleGroup[] {
  const seen = new Set<TajweedRuleGroup>();
  for (const seg of wordSegments) {
    if (seg.group) seen.add(seg.group);
  }
  return Array.from(seen);
}

/**
 * Strips any `[x:1[...]]` Tajweed brackets if plain Arabic text is needed.
 */
export function stripTajweedMarkup(raw: string): string {
  return parseTajweedWords(raw)
    .map((segs) => segs.map((s) => s.text).join(''))
    .join(' ');
}
