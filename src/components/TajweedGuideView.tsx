import { ArrowRight } from 'lucide-react';
import { TAJWEED_RULES } from '../lib/tajweed';

interface TajweedGuideViewProps {
  onPracticeExample: (reference: string) => void;
}

export function TajweedGuideView({ onPracticeExample }: TajweedGuideViewProps) {
  return (
    <div className="mx-auto max-w-4xl px-4 pb-20 pt-8 sm:px-6 lg:px-8">
      <div className="border-b border-[#E4E0D6] pb-7">
        <h1 className="font-display text-4xl font-bold tracking-tight text-[#171916] sm:text-5xl">
          Tajweed Color Guide
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#5A5D56]">
          Every verse in Talaqqā highlights Tajweed rules automatically using live color coding. Tap any example below to hear and practice it with the microphone checker.
        </p>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {TAJWEED_RULES.map((rule) => (
          <article
            key={rule.group}
            className="flex flex-col justify-between rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] p-5"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className="inline-block h-4 w-4 rounded-full shrink-0"
                    style={{ backgroundColor: rule.color }}
                    aria-hidden="true"
                  />
                  <h2 className="text-base font-bold text-[#171916]">
                    {rule.name}
                  </h2>
                </div>
                <span
                  className="font-arabic text-2xl leading-none shrink-0"
                  style={{ color: rule.color }}
                >
                  {rule.arabicName}
                </span>
              </div>

              <p className="mt-3 text-sm font-medium text-[#171916]">
                {rule.shortTip}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5A5D56]">
                {rule.detail}
              </p>

              {rule.letters && (
                <p className="mt-3 text-xs text-[#787A72]">
                  Key letters:{' '}
                  <span className="font-arabic text-base text-[#171916]">{rule.letters}</span>
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onPracticeExample(rule.exampleRef)}
              className="mt-5 inline-flex min-h-[40px] items-center justify-between rounded-xl border border-[#E4E0D6] bg-[#F9F8F5] px-4 py-2 text-xs font-semibold text-[#1D7A4E] cursor-pointer transition-colors hover:border-[#1D7A4E]"
            >
              <span>Practice in {rule.exampleLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
