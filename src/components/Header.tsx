import { Flame, Sparkles } from 'lucide-react';
import type { AppTab } from '../types/hifz';

interface HeaderProps {
  activeTab: AppTab;
  dueCount: number;
  xp: number;
  streakDays: number;
  onNavigate: (tab: AppTab) => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: 'path', label: 'Path' },
  { id: 'mushaf', label: 'Mushaf' },
  { id: 'drills', label: 'Drills' },
  { id: 'library', label: 'Chapters' },
  { id: 'review', label: 'Review' },
];

export function Header({
  activeTab,
  dueCount,
  xp,
  streakDays,
  onNavigate,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E4E0D6] bg-[#F9F8F5]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onNavigate('path')}
          className="font-display text-[1.4rem] font-bold tracking-tight text-[#1D7A4E] whitespace-nowrap shrink-0 cursor-pointer transition-opacity hover:opacity-85 sm:text-2xl"
        >
          Talaqqā
        </button>

        {/* Desktop Primary Tabs */}
        <nav aria-label="Main navigation" className="hidden md:flex items-center gap-6 lg:gap-7">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const label =
              item.id === 'review' && dueCount > 0
                ? `Review (${dueCount})`
                : item.label;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-1 text-sm whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isActive
                    ? 'font-semibold text-[#1D7A4E]'
                    : 'font-medium text-[#5A5D56] hover:text-[#171916]'
                }`}
              >
                {label}
                {isActive && (
                  <span className="absolute inset-x-0 -bottom-[1.2rem] h-[3px] rounded-t-full bg-[#1D7A4E]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: compact streak/XP summary */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('review')}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border-2 border-[#E4E0D6] border-b-[3px] bg-[#FFFFFF] px-3 py-1 text-xs font-semibold text-[#171916] whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:border-[#1D7A4E]/40 sm:gap-2.5"
          >
            <span className="inline-flex items-center gap-1 text-[#D9681A] tabular-nums">
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              {streakDays}d
            </span>
            <span className="inline-flex items-center gap-1 text-[#1D7A4E] tabular-nums">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {xp} XP
            </span>
          </button>
        </div>
      </div>

      {/* Mobile navigation bar */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center justify-between gap-1 overflow-x-auto border-t border-[#EAE6DC] bg-[#F9F8F5] px-2 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          const label =
            item.id === 'review' && dueCount > 0 ? `Review (${dueCount})` : item.label;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`relative flex min-h-[42px] flex-1 items-center justify-center px-2.5 py-2 text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isActive ? 'font-bold text-[#1D7A4E]' : 'font-medium text-[#5A5D56]'
              }`}
            >
              {label}
              {isActive && (
                <span className="absolute inset-x-2 bottom-0 h-[2.5px] rounded-t-full bg-[#1D7A4E]" />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
