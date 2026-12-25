import { useMemo, useState } from 'react';
import { ArrowRight, Bookmark, ListChecks, Search } from 'lucide-react';
import { ESSENTIAL_SURAH_NUMBERS } from '../data/catalog';
import { getSurahProgress } from '../lib/srs';
import type { FullCheckTarget, HifzStore, SurahMeta } from '../types/hifz';

interface LibraryViewProps {
  surahs: SurahMeta[];
  loading: boolean;
  error: string | null;
  store: HifzStore;
  onPracticeSurah: (surahNumber: number) => void;
  onStartFullCheck: (target: FullCheckTarget) => void;
  onTogglePin: (surahNumber: number) => void;
  onRetry: () => void;
}

type LibraryFilter = 'essential' | 'juz-amma' | 'all';

export function LibraryView({
  surahs,
  loading,
  error,
  store,
  onPracticeSurah,
  onStartFullCheck,
  onTogglePin,
  onRetry,
}: LibraryViewProps) {
  const [filter, setFilter] = useState<LibraryFilter>('essential');
  const [search, setSearch] = useState('');

  const visibleSurahs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return surahs.filter((s) => {
      if (filter === 'essential' && !ESSENTIAL_SURAH_NUMBERS.includes(s.number)) {
        return false;
      }
      if (filter === 'juz-amma' && s.number < 78) {
        return false;
      }
      if (!q) return true;
      return (
        s.englishName.toLowerCase().includes(q) ||
        s.englishNameTranslation.toLowerCase().includes(q) ||
        String(s.number).includes(q)
      );
    });
  }, [surahs, filter, search]);

  if (loading) {
    return (
      <section className="mx-auto max-w-5xl px-4 py-16 text-center sm:px-6 lg:px-8">
        <p className="font-display text-2xl text-[#171916]">Loading all 114 chapters…</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="mx-auto max-w-5xl px-4 py-16 text-center sm:px-6 lg:px-8">
        <p className="font-display text-xl text-[#171916]">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 rounded-xl bg-[#1D7A4E] px-5 py-2 text-xs font-medium text-[#FFFFFF] cursor-pointer"
        >
          Try Again
        </button>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-[#DDD8CE] pb-7">
        <h1 className="font-display text-4xl font-semibold tracking-tight text-[#171916] sm:text-5xl">
          Choose a Chapter
        </h1>
        <p className="mt-2 max-w-xl text-sm text-[#585A54]">
          Start with short everyday surahs or pick any of the 114 chapters. Pin your favorites to keep them right on your Path.
        </p>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex rounded-lg bg-[#EFECE6] p-1">
          {(
            [
              { id: 'essential', label: 'Essential' },
              { id: 'juz-amma', label: 'Juz Amma' },
              { id: 'all', label: 'All 114' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors sm:text-sm ${
                filter === tab.id
                  ? 'bg-[#FFFFFF] text-[#1D7A4E] shadow-xs'
                  : 'text-[#585A54] hover:text-[#171916]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <label className="relative flex w-full max-w-xs items-center">
          <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#787A72]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search chapter name or number…"
            className="min-h-[44px] w-full rounded-md border border-[#DDD8CE] bg-[#FFFFFF] py-2 pl-9 pr-3 text-sm text-[#171916] placeholder:text-[#8E9087] focus:border-[#1D7A4E] focus:outline-none"
          />
        </label>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visibleSurahs.map((surah) => {
          const progress = getSurahProgress(store, surah.number, surah.numberOfAyahs);
          const isPinned = store.pinnedSurahs.includes(surah.number);

          return (
            <article
              key={surah.number}
              className="flex flex-col justify-between rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] p-5 transition-colors hover:border-[#CFCAC0]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-xs text-[#787A72] tabular-nums">
                    {surah.number} · {surah.numberOfAyahs} verses
                  </p>
                  <h2 className="mt-1 font-display text-xl font-semibold text-[#171916]">
                    {surah.englishName}
                  </h2>
                  <p className="text-xs text-[#585A54]">
                    {surah.englishNameTranslation}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <span className="font-arabic text-2xl text-[#585A54]">
                    {surah.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => onTogglePin(surah.number)}
                    aria-label={
                      isPinned
                        ? `Unpin ${surah.englishName} from Path`
                        : `Pin ${surah.englishName} to Path`
                    }
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                      isPinned
                        ? 'border-[#1D7A4E]/40 bg-[#EAF5EF] text-[#1D7A4E]'
                        : 'border-[#E4E0D6] bg-[#F9F8F5] text-[#787A72] hover:text-[#171916]'
                    }`}
                  >
                    <Bookmark className={`h-3 w-3 ${isPinned ? 'fill-current' : ''}`} />
                    {isPinned ? 'Pinned' : 'Pin'}
                  </button>
                </div>
              </div>

              <div className="mt-5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE6]">
                  <div
                    className="h-full rounded-full bg-[#1D7A4E] transition-all"
                    style={{ width: `${progress.pct}%` }}
                  />
                </div>
                <p className="mt-2 text-xs text-[#787A72] tabular-nums">
                  {progress.practiced > 0
                    ? `${progress.practiced}/${surah.numberOfAyahs} practiced`
                    : 'Not started'}
                </p>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#F0EDE5] pt-3">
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
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#5A5D56] cursor-pointer hover:text-[#1D7A4E]"
                  >
                    <ListChecks className="h-3.5 w-3.5" />
                    Full check
                  </button>

                  <button
                    type="button"
                    onClick={() => onPracticeSurah(surah.number)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#1D7A4E] cursor-pointer hover:underline"
                  >
                    Practice
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
