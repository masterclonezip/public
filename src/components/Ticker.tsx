/**
 * Ticker real-time news alerts ticker
 * Seamless two-track infinite loop summarizing portal announcements.
 */

import { useData } from '../contexts/DataContextPublic';

export default function Ticker() {
  const { settings } = useData();
  if (settings?.ticker_enabled === false || !settings?.ticker_text) return null;

  return (
    <div
      className="bg-transparent py-2.5 sm:py-3 overflow-hidden border-t border-black/5 dark:border-white/5 flex items-center relative z-10 select-none pointer-events-none cv-auto"
      style={{ contain: 'paint' }}
    >
      <div className="absolute left-0 top-0 bottom-0 w-10 bg-gradient-to-r from-[var(--bg-primary)] via-[var(--bg-primary)]/90 to-transparent z-20 flex items-center pl-3.5">
        <span className="bg-blue-500 w-2 h-2 rounded-full shrink-0" />
      </div>

      <div className="flex whitespace-nowrap overflow-hidden pl-10 w-full relative">
        <div className="animate-marquee flex shrink-0 font-medium text-[13px] sm:text-[14px] tracking-wide text-zinc-600 dark:text-zinc-400">
          <div className="flex shrink-0 items-center">
            <span className="mx-8">{settings.ticker_text}</span>
            <span className="mx-8">{settings.ticker_text}</span>
            <span className="mx-8">{settings.ticker_text}</span>
          </div>
          <div className="flex shrink-0 items-center" aria-hidden="true">
            <span className="mx-8">{settings.ticker_text}</span>
            <span className="mx-8">{settings.ticker_text}</span>
            <span className="mx-8">{settings.ticker_text}</span>
          </div>
        </div>
      </div>

      <div className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-[var(--bg-primary)] to-transparent z-20" />
    </div>
  );
}
