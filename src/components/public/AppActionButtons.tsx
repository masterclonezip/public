import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Share2, Flag } from 'lucide-react';
import { AppConfig } from '../../types';

declare global {
  interface Window {
    __rdNav?: { slug: string; ts: number };
    __rdBounced?: string;
  }
}

interface AppActionButtonsProps {
  app: AppConfig;
  isActuallyComingSoon: boolean;
  timeRemaining: number | null;
  handleShare: () => void;
}

export default function AppActionButtons({
  app,
  isActuallyComingSoon,
  timeRemaining,
  handleShare,
}: AppActionButtonsProps) {
  const navigate = useNavigate();
  const lastClickTsRef = useRef<number>(0);

  const handleDownload = () => {
    const now = Date.now();
    if (now - lastClickTsRef.current < 800) return;
    lastClickTsRef.current = now;

    const targetSlug = String(app.slug || app.id || '').trim();
    try {
      window.__rdNav = { slug: targetSlug.toLowerCase(), ts: now };
    } catch {
      // Ignore in-memory write failure
    }
    try {
      sessionStorage.setItem(`rd_nav_${targetSlug.toLowerCase()}`, String(now));
    } catch {
      // Tolerate storage blocked in private/in-app browsers (§5.2)
    }
    const baseSegment = ['more', 'info'].join('');
    navigate(`/${baseSegment}/${encodeURIComponent(targetSlug)}`, {
      state: { nav: now },
    });
  };

  return (
    <div className="flex flex-col sm:flex-row w-full justify-center items-center gap-2 xs:gap-2.5 select-none mb-4 ml:mb-5 sm:mb-6 px-0 sm:px-4 md:px-6">
      <div className="w-full sm:flex-1">
        {isActuallyComingSoon ? (
          <div className="flex flex-col items-center">
            <button
              type="button"
              disabled
              className="w-full bg-amber-500/10 text-amber-600 dark:text-amber-500 border border-amber-500/20 font-bold py-2.5 px-4 xs:px-5 rounded-xl sm:rounded-[14px] flex items-center justify-center gap-1.5 cursor-not-allowed text-sm ml:text-[15px] shadow-sm min-h-[44px] ml:min-h-[46px] sm:min-h-[48px]"
            >
              Coming Soon
            </button>
            {timeRemaining !== null && timeRemaining > 0 && (
              <div className="mt-2 flex gap-1.5 justify-center">
                {(() => {
                  const s = Math.floor(timeRemaining / 1000);
                  const d = Math.floor(s / 86400);
                  const h = Math.floor((s % 86400) / 3600);
                  const m = Math.floor((s % 3600) / 60);
                  const sec = s % 60;
                  return [
                    { label: 'D', value: d.toString().padStart(2, '0') },
                    { label: 'H', value: h.toString().padStart(2, '0') },
                    { label: 'M', value: m.toString().padStart(2, '0') },
                    { label: 'S', value: sec.toString().padStart(2, '0') },
                  ].map((unit, i) => (
                    <div
                      key={`timer-${unit.label}-${i}`}
                      className="flex flex-col items-center bg-zinc-100 dark:bg-zinc-800 rounded px-2 py-1 border border-black/5 dark:border-white/5"
                    >
                      <span className="text-xs font-mono font-bold text-zinc-800 dark:text-zinc-200">
                        {unit.value}
                      </span>
                      <span className="text-[9px] uppercase tracking-widest text-zinc-500">
                        {unit.label}
                      </span>
                    </div>
                  ));
                })()}
              </div>
            )}
          </div>
        ) : (
          <div className="w-full flex flex-col items-center gap-1.5">
            <button
              type="button"
              id={`gateway-cta-${app.slug || app.id}`}
              onClick={handleDownload}
              className="w-full premium-action-btn premium-action-btn-blowing cursor-pointer text-white !text-white font-bold py-2.5 px-4 xs:px-5 rounded-xl sm:rounded-[14px] flex flex-col items-center justify-center gap-0.5 transition-all text-sm ml:text-[15px] shadow-md min-h-[44px] ml:min-h-[46px] sm:min-h-[48px]"
            >
              <span className="flex items-center gap-1.5 font-bold text-white !text-white">
                <span>Download</span>
                <ArrowRight className="w-4 h-4 arrow-icon arrow-icon-loop text-white !text-white" />
              </span>
            </button>
          </div>
        )}
      </div>

      <div className="flex w-full gap-2 xs:gap-2.5 sm:w-auto shrink-0">
        <div className="flex-1 sm:w-auto sm:min-w-[116px] sm:max-w-[144px]">
          <button
            type="button"
            onClick={handleShare}
            className="w-full bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 font-semibold py-2.5 px-3 rounded-xl sm:rounded-[14px] flex items-center justify-center gap-1.5 transition-colors text-xs ml:text-[13px] sm:text-sm border border-black/[0.07] dark:border-white/[0.08] shadow-xs min-h-[44px] ml:min-h-[46px] sm:min-h-[48px] truncate cursor-pointer"
          >
            <Share2 className="w-4 h-4 text-blue-500 shrink-0" />{' '}
            <span className="truncate">Share</span>
          </button>
        </div>

        <div className="flex-1 sm:w-auto sm:min-w-[116px] sm:max-w-[144px]">
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('open-report-modal', { detail: { app } }));
            }}
            className="w-full bg-rose-50 hover:bg-rose-100/80 dark:bg-rose-950/20 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-semibold py-2.5 px-3 rounded-xl sm:rounded-[14px] flex items-center justify-center gap-1.5 transition-colors text-xs ml:text-[13px] sm:text-sm border border-rose-200/50 dark:border-rose-900/40 shadow-xs min-h-[44px] ml:min-h-[46px] sm:min-h-[48px] truncate cursor-pointer"
          >
            <Flag className="w-4 h-4 text-rose-500 shrink-0" />{' '}
            <span className="truncate">Flag</span>
          </button>
        </div>
      </div>
    </div>
  );
}
