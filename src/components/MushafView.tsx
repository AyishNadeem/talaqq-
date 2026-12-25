import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Pause,
  Play,
} from 'lucide-react';
import {
  fetchMushafPage,
  fetchSurahStartPage,
  type MushafAyah,
  type MushafPageBundle,
} from '../lib/quranApi';
import { parseTajweedWords } from '../lib/tajweed';
import type { SurahMeta } from '../types/hifz';

interface MushafViewProps {
  surahs: SurahMeta[];
  reciterId: string;
  initialPage?: number;
  onPracticeVerse: (surahNumber: number, ayahNumber: number) => void;
  onOpenTajweed: () => void;
}

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

function toArabicNumeral(num: number): string {
  return String(num)
    .split('')
    .map((ch) => ARABIC_DIGITS[Number(ch)] ?? ch)
    .join('');
}

export function MushafView({
  surahs,
  reciterId,
  initialPage = 1,
  onPracticeVerse,
  onOpenTajweed,
}: MushafViewProps) {
  const [pageNumber, setPageNumber] = useState(initialPage);
  const [pageInput, setPageInput] = useState(String(initialPage));
  const [pageData, setPageData] = useState<MushafPageBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showTajweed, setShowTajweed] = useState(true);
  const [hideMode, setHideMode] = useState(false);
  const [revealedRefs, setRevealedRefs] = useState<Set<string>>(new Set());
  const [showEnglish, setShowEnglish] = useState(false);
  const [selectedAyah, setSelectedAyah] = useState<MushafAyah | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingRef, setPlayingRef] = useState<string | null>(null);

  const loadPage = useCallback(
    async (page: number) => {
      setLoading(true);
      setError(null);
      setRevealedRefs(new Set());
      setSelectedAyah(null);
      setPlayingRef(null);
      if (audioRef.current) {
        audioRef.current.pause();
      }
      try {
        const data = await fetchMushafPage(page, reciterId);
        setPageData(data);
        setPageInput(String(data.pageNumber));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load Mushaf page.');
      } finally {
        setLoading(false);
      }
    },
    [reciterId]
  );

  useEffect(() => {
    loadPage(pageNumber);
  }, [pageNumber, loadPage]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  // Group continuous ayahs into surah sections in order as printed on the Madani page
  const sections = useMemo(() => {
    if (!pageData) return [];
    const groups: Array<{
      surahNumber: number;
      surahName: string;
      surahEnglishName: string;
      startsWithBismillah: boolean;
      ayahs: MushafAyah[];
    }> = [];

    for (const ayah of pageData.ayahs) {
      const last = groups[groups.length - 1];
      if (!last || last.surahNumber !== ayah.surahNumber) {
        groups.push({
          surahNumber: ayah.surahNumber,
          surahName: ayah.surahName,
          surahEnglishName: ayah.surahEnglishName,
          // Surah 1 already has Bismillah as verse 1; Surah 9 has none
          startsWithBismillah:
            ayah.numberInSurah === 1 && ayah.surahNumber !== 1 && ayah.surahNumber !== 9,
          ayahs: [ayah],
        });
      } else {
        last.ayahs.push(ayah);
      }
    }
    return groups;
  }, [pageData]);

  const handleJumpSurah = async (surahNum: number) => {
    const startPage = await fetchSurahStartPage(surahNum);
    setPageNumber(startPage);
  };

  const handleJumpPageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(pageInput);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 604) {
      setPageNumber(Math.round(parsed));
    }
  };

  const handleAyahClick = (ayah: MushafAyah) => {
    setSelectedAyah(ayah);
    if (hideMode) {
      setRevealedRefs((prev) => {
        const next = new Set(prev);
        if (next.has(ayah.reference)) next.delete(ayah.reference);
        else next.add(ayah.reference);
        return next;
      });
    }
  };

  const handleTogglePlayAyah = (ayah: MushafAyah) => {
    const el = audioRef.current;
    if (!el || !ayah.audioUrl) return;
    if (playingRef === ayah.reference) {
      el.pause();
      setPlayingRef(null);
      return;
    }
    el.src = ayah.audioUrl;
    el.play()
      .then(() => setPlayingRef(ayah.reference))
      .catch(() => setPlayingRef(null));
  };

  const firstSurahOnPage = pageData?.ayahs[0]?.surahNumber ?? 1;

  return (
    <section className="mx-auto max-w-4xl px-4 pb-24 pt-6 sm:px-6 lg:px-8">
      <audio ref={audioRef} onEnded={() => setPlayingRef(null)} preload="none" />

      {/* Top Mushaf Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
        <div>
          <p className="text-xs font-semibold text-[#1D7A4E]">Madani Mushaf</p>
          <h1 className="font-display text-2xl font-bold text-[#171916] sm:text-3xl">
            Page {pageNumber}{' '}
            <span className="font-mono text-sm font-normal text-[#787A72] tabular-nums">
              / 604{pageData ? ` · Juz ${pageData.juz}` : ''}
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Jump to chapter"
            value={firstSurahOnPage}
            onChange={(e) => void handleJumpSurah(Number(e.target.value))}
            className="min-h-[38px] max-w-[190px] rounded-xl border-2 border-[#E4E0D6] bg-[#FFFFFF] px-3 py-1 font-medium text-[#171916] cursor-pointer focus:border-[#1D7A4E] focus:outline-none"
          >
            {surahs.map((s) => (
              <option key={s.number} value={s.number}>
                {s.number}. {s.englishName}
              </option>
            ))}
          </select>

          <form onSubmit={handleJumpPageSubmit} className="flex items-center gap-1">
            <input
              type="number"
              min={1}
              max={604}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              aria-label="Go to Mushaf page number"
              className="min-h-[38px] w-16 rounded-xl border-2 border-[#E4E0D6] bg-[#FFFFFF] px-2 text-center font-mono text-xs tabular-nums focus:border-[#1D7A4E] focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[38px] rounded-xl border-2 border-[#E4E0D6] bg-[#F9F8F5] px-2.5 font-semibold text-[#5A5D56] cursor-pointer hover:text-[#171916]"
            >
              Go
            </button>
          </form>
        </div>
      </div>

      {/* Reading & Hifz Mode Toolbar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowTajweed((v) => !v)}
            className={`min-h-[36px] rounded-xl border px-3 py-1 font-semibold cursor-pointer transition-colors ${
              showTajweed
                ? 'border-[#1D7A4E]/40 bg-[#EAF5EF] text-[#1D7A4E]'
                : 'border-[#DDD8CE] bg-[#FFFFFF] text-[#5A5D56]'
            }`}
          >
            Tajweed: {showTajweed ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={() => {
              setHideMode((v) => !v);
              setRevealedRefs(new Set());
            }}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1 font-semibold cursor-pointer transition-colors ${
              hideMode
                ? 'border-[#D48A18]/60 bg-[#FDF5E6] text-[#9A6008]'
                : 'border-[#DDD8CE] bg-[#FFFFFF] text-[#5A5D56]'
            }`}
          >
            {hideMode ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {hideMode ? 'Hifz Hide: On' : 'Hide for Recall'}
          </button>

          <button
            type="button"
            onClick={() => setShowEnglish((v) => !v)}
            className="min-h-[36px] rounded-xl border border-[#DDD8CE] bg-[#FFFFFF] px-3 py-1 font-medium text-[#5A5D56] cursor-pointer hover:text-[#171916]"
          >
            {showEnglish ? 'Hide English' : 'English'}
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenTajweed}
          className="text-xs font-medium text-[#1D7A4E] cursor-pointer hover:underline"
        >
          Tajweed color guide
        </button>
      </div>

      {/* Continuous Parchment Madani Page Frame */}
      {loading && (
        <div className="rounded-3xl border-2 border-[#E4E0D6] bg-[#FFFDF8] p-16 text-center">
          <p className="font-display text-2xl text-[#171916]">Opening page {pageNumber}…</p>
        </div>
      )}

      {!loading && error && (
        <div className="rounded-3xl border-2 border-[#E4E0D6] bg-[#FFFFFF] p-10 text-center">
          <p className="text-sm text-[#992F24]">{error}</p>
          <button
            type="button"
            onClick={() => void loadPage(pageNumber)}
            className="mt-4 min-h-[42px] rounded-xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-5 py-2 text-xs font-bold text-white cursor-pointer"
          >
            Try Again
          </button>
        </div>
      )}

      {!loading && !error && pageData && (
        <article className="rounded-3xl border-2 border-[#DDD6C7] border-b-[5px] bg-[#FFFDF8] px-5 py-7 shadow-xs sm:px-10 sm:py-10">
          <div className="space-y-8">
            {sections.map((section) => (
              <div key={`${section.surahNumber}-${section.ayahs[0].numberInSurah}`}>
                {/* Ornamental Surah Header Band when a Surah begins on this page */}
                {section.ayahs[0].numberInSurah === 1 && (
                  <div className="mb-5 text-center">
                    <div className="rounded-2xl border-2 border-[#C8DFD3] bg-[#F2F8F5] px-4 py-3">
                      <p className="font-arabic text-3xl text-[#155B3A]" dir="rtl">
                        {section.surahName}
                      </p>
                      <p className="mt-0.5 text-xs font-medium text-[#5A5D56]">
                        {section.surahNumber}. {section.surahEnglishName}
                      </p>
                    </div>
                    {section.startsWithBismillah && (
                      <p
                        dir="rtl"
                        className="mt-4 font-arabic text-[1.9rem] leading-relaxed text-[#171916]"
                      >
                        بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
                      </p>
                    )}
                  </div>
                )}

                {/* Continuous Right-to-Left Mushaf Flow */}
                <div
                  dir="rtl"
                  className="text-justify font-arabic text-[1.95rem] leading-[2.35] text-[#171916] sm:text-[2.25rem]"
                >
                  {section.ayahs.map((ayah) => {
                    const isHidden = hideMode && !revealedRefs.has(ayah.reference);
                    const isSelected = selectedAyah?.reference === ayah.reference;
                    const isPlaying = playingRef === ayah.reference;
                    const wordSegs = parseTajweedWords(ayah.tajweedText);

                    return (
                      <span
                        key={ayah.reference}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleAyahClick(ayah)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleAyahClick(ayah);
                          }
                        }}
                        className={`inline cursor-pointer rounded-lg px-0.5 transition-colors ${
                          isPlaying
                            ? 'bg-[#1D7A4E]/15'
                            : isSelected
                              ? 'bg-[#F3F1EC]'
                              : 'hover:bg-[#F6F3EC]'
                        } ${isHidden ? 'select-none text-transparent [text-shadow:0_0_12px_rgba(90,93,86,0.45)]' : ''}`}
                      >
                        {wordSegs.map((segs, wIdx) => (
                          <span key={wIdx}>
                            {segs.map((seg, sIdx) => (
                              <span
                                key={sIdx}
                                style={
                                  showTajweed && seg.color && !isHidden
                                    ? { color: seg.color }
                                    : undefined
                                }
                              >
                                {seg.text}
                              </span>
                            ))}{' '}
                          </span>
                        ))}
                        <span
                          className="mx-1 inline-block text-[0.72em] text-[#1D7A4E]"
                          style={{ textShadow: 'none' }}
                        >
                          ﴿{toArabicNumeral(ayah.numberInSurah)}﴾
                        </span>{' '}
                      </span>
                    );
                  })}
                </div>

                {showEnglish && (
                  <div className="mt-5 space-y-2 border-t border-[#EFEAE0] pt-4 text-left text-sm leading-relaxed text-[#4A5048]">
                    {section.ayahs.map((ayah) => (
                      <p key={`en-${ayah.reference}`}>
                        <span className="mr-1.5 font-mono text-xs text-[#1D7A4E] tabular-nums">
                          {ayah.reference}
                        </span>
                        {ayah.translation}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <p className="mt-8 border-t border-[#EFEAE0] pt-3 text-center font-mono text-xs text-[#787A72] tabular-nums">
            Page {pageNumber} · Juz {pageData.juz}
          </p>
        </article>
      )}

      {/* Selected Ayah Quick Action Bar */}
      {selectedAyah && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] px-5 py-3.5 text-sm">
          <div>
            <p className="font-semibold text-[#171916]">
              {selectedAyah.surahEnglishName} ·{' '}
              <span className="font-mono text-xs text-[#1D7A4E] tabular-nums">
                {selectedAyah.reference}
              </span>
            </p>
            <p className="max-w-lg truncate text-xs text-[#5A5D56]">
              {selectedAyah.translation}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {selectedAyah.audioUrl && (
              <button
                type="button"
                onClick={() => handleTogglePlayAyah(selectedAyah)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[#E4E0D6] bg-[#F9F8F5] px-3.5 py-1.5 text-xs font-semibold text-[#171916] cursor-pointer hover:border-[#1D7A4E]/40"
              >
                {playingRef === selectedAyah.reference ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    Listen
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onPracticeVerse(selectedAyah.surahNumber, selectedAyah.numberInSurah)
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-4 py-1.5 text-xs font-bold text-white cursor-pointer hover:bg-[#16643F]"
            >
              Practice verse
            </button>
          </div>
        </div>
      )}

      {/* RTL Page Navigation (Next page is on the LEFT, matching physical Mushaf!) */}
      <div className="mt-6 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setPageNumber((p) => Math.min(604, p + 1))}
          disabled={pageNumber >= 604}
          className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] px-5 py-2 text-sm font-semibold text-[#171916] cursor-pointer hover:border-[#1D7A4E]/40 disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" />
          Next page
        </button>

        <button
          type="button"
          onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
          disabled={pageNumber <= 1}
          className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] px-5 py-2 text-sm font-semibold text-[#171916] cursor-pointer hover:border-[#1D7A4E]/40 disabled:opacity-40"
        >
          Previous page
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}
