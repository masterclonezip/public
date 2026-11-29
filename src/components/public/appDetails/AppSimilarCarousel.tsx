import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { getOptimizedImageUrl, getOptimizedImageSrcSet } from '../../../seo/utils';
import { preloadAppDetails } from '../../../lib/preloadHelper';

export interface RelatedAppItem {
  id: string | number;
  name: string;
  slug: string;
  icon_url: string;
  is_new?: boolean;
  is_hot?: boolean;
  serial_number?: number;
}

interface AppSimilarCarouselProps {
  relatedApps: RelatedAppItem[];
  specificCategory: string;
  totalCategoryCount?: number;
  isLoading?: boolean;
}

interface SimilarAppIconProps {
  src?: string;
  srcSet?: string;
  name: string;
}

const SimilarAppIcon: React.FC<SimilarAppIconProps> = ({ src, srcSet, name }) => {
  const [failed, setFailed] = React.useState(false);
  const initialLetter = (name || 'A').trim().substring(0, 1).toUpperCase();

  if (!src || failed) {
    return (
      <div className="w-[60px] h-[60px] xxs:w-[66px] xxs:h-[66px] xs:w-[72px] xs:h-[72px] ml:w-[78px] ml:h-[78px] sm:w-[84px] sm:h-[84px] md:w-[88px] md:h-[88px] lg:w-[92px] lg:h-[92px] rounded-[22%] shadow-[0_2px_8px_rgba(0,0,0,0.07)] bg-zinc-100 dark:bg-zinc-800 border border-black/[0.08] dark:border-white/[0.12] flex items-center justify-center text-base sm:text-xl font-bold text-zinc-500 dark:text-zinc-400 select-none pointer-events-none">
        {initialLetter}
      </div>
    );
  }

  return (
    <div className="w-[60px] h-[60px] xxs:w-[66px] xxs:h-[66px] xs:w-[72px] xs:h-[72px] ml:w-[78px] ml:h-[78px] sm:w-[84px] sm:h-[84px] md:w-[88px] md:h-[88px] lg:w-[92px] lg:h-[92px] rounded-[22%] overflow-hidden bg-zinc-100 dark:bg-zinc-800 border border-black/[0.08] dark:border-white/[0.12] shadow-[0_2px_8px_rgba(0,0,0,0.07)]">
      <img
        src={src}
        srcSet={srcSet}
        sizes="(max-width: 379px) 66px, (max-width: 419px) 72px, (max-width: 639px) 78px, (max-width: 1023px) 88px, 92px"
        alt={name}
        width={92}
        height={92}
        decoding="async"
        fetchPriority="low"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200 block pointer-events-none select-none"
        loading="lazy"
      />
    </div>
  );
};

export const AppSimilarCarousel: React.FC<AppSimilarCarouselProps> = ({ 
  relatedApps, 
  specificCategory,
  totalCategoryCount,
  isLoading = false
}) => {
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);

  // Guarantee that on mount or app change, horizontal scroll is strictly at the start (column 1)
  React.useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollLeft = 0;
    }
  }, [relatedApps, specificCategory]);

  if ((!relatedApps || relatedApps.length === 0) && !isLoading) return null;

  if ((!relatedApps || relatedApps.length === 0) && isLoading) {
    return (
      <aside data-nosnippet aria-labelledby="related-apps-heading" className="my-5 xs:my-6 px-0 sm:px-4 md:px-6 min-h-[228px] xs:min-h-[248px] sm:min-h-[276px]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 id="related-apps-heading" className="text-base xs:text-lg sm:text-xl font-bold text-zinc-900 dark:text-zinc-100">
            Similar Applications
          </h2>
          <div className="h-8 w-24 rounded-full bg-zinc-200/70 dark:bg-zinc-800/70 animate-pulse" />
        </div>
        <div className="grid grid-rows-2 grid-flow-col auto-cols-[calc((100%-1.5rem)/4.15)] xs:auto-cols-[calc((100%-2.25rem)/4.25)] ml:auto-cols-[calc((100%-2.5rem)/4.35)] sm:auto-cols-[calc((100%-3.75rem)/5.5)] md:auto-cols-[calc((100%-4.5rem)/6.5)] lg:auto-cols-[calc((100%-5.25rem)/8)] gap-x-2 xs:gap-x-3 gap-y-3 xs:gap-y-3.5 sm:gap-y-4 overflow-hidden pt-2.5 pb-2 -mx-2.5 px-2.5 xs:-mx-3 xs:px-3 ml:-mx-4 ml:px-4 sm:mx-0 sm:px-0">
          {Array.from({ length: 16 }).map((_, idx) => (
            <div key={idx} className="flex flex-col items-center gap-1.5 w-full shrink-0">
              <div className="w-[60px] h-[60px] xxs:w-[66px] xxs:h-[66px] xs:w-[72px] xs:h-[72px] ml:w-[78px] ml:h-[78px] sm:w-[84px] sm:h-[84px] md:w-[88px] md:h-[88px] lg:w-[92px] lg:h-[92px] rounded-[22%] bg-zinc-200/70 dark:bg-zinc-800/70 animate-pulse border border-black/[0.06] dark:border-white/[0.08]" />
              <div className="h-3 w-14 rounded bg-zinc-200/70 dark:bg-zinc-800/70 animate-pulse" />
            </div>
          ))}
        </div>
      </aside>
    );
  }

  const displayTotal = totalCategoryCount && totalCategoryCount > 0 
    ? totalCategoryCount 
    : relatedApps.length;

  return (
    <aside data-nosnippet aria-labelledby="related-apps-heading" className="my-5 xs:my-6 px-0 sm:px-4 md:px-6">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5 xs:gap-2 min-w-0">
          <h2 id="related-apps-heading" className="text-base xs:text-lg sm:text-xl font-bold text-zinc-900 dark:text-zinc-100 truncate">
            Similar Applications
          </h2>
          {specificCategory && specificCategory !== 'All Apps' && (
            <Link
              to={`/?tab=${encodeURIComponent(specificCategory)}`}
              className="inline-flex items-center text-[10px] xs:text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 hover:bg-blue-100 active:scale-95 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 px-2 xs:px-2.5 py-0.5 rounded-full border border-blue-200/50 dark:border-blue-800/50 truncate transition-all no-underline shrink-0"
              title={`Browse ${specificCategory} category on storefront`}
            >
              {specificCategory}
            </Link>
          )}
        </div>
        <Link 
          to={`/?tab=${encodeURIComponent(specificCategory)}`}
          className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-full bg-blue-50 hover:bg-blue-100 active:scale-95 dark:bg-blue-950/40 dark:hover:bg-blue-900/60 text-blue-600 dark:text-blue-400 font-bold text-xs transition-all border border-blue-200/70 dark:border-blue-800/70 shadow-2xs group shrink-0"
          title={`Explore all ${displayTotal} ${specificCategory} apps`}
        >
          <span>View all ({displayTotal})</span>
          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
        </Link>
      </div>

      <div 
        ref={scrollContainerRef}
        className="grid grid-rows-2 grid-flow-col auto-cols-[calc((100%-1.5rem)/4.15)] xs:auto-cols-[calc((100%-2.25rem)/4.25)] ml:auto-cols-[calc((100%-2.5rem)/4.35)] sm:auto-cols-[calc((100%-3.75rem)/5.5)] md:auto-cols-[calc((100%-4.5rem)/6.5)] lg:auto-cols-[calc((100%-5.25rem)/8)] gap-x-2 xs:gap-x-3 gap-y-3 xs:gap-y-3.5 sm:gap-y-4 overflow-x-auto pt-2.5 pb-2 -mx-2.5 px-2.5 xs:-mx-3 xs:px-3 ml:-mx-4 ml:px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory touch-pan-x overscroll-x-contain [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x pan-y', overscrollBehaviorX: 'contain' }}
      >
        {relatedApps.slice(0, 16).map((relatedApp, index) => {
          const iconSrc = relatedApp.icon_url ? getOptimizedImageUrl(relatedApp.icon_url, 160) : '';
          const iconSrcSet = relatedApp.icon_url ? (getOptimizedImageSrcSet(relatedApp.icon_url, [120, 180, 240]) || undefined) : undefined;

          return (
            <Link
              key={`${relatedApp.id}-${index}`}
              to={`/app/${relatedApp.slug}`}
              onMouseEnter={() => preloadAppDetails(relatedApp.slug)}
              onFocus={() => preloadAppDetails(relatedApp.slug)}
              className="flex flex-col items-center justify-start gap-1.5 xs:gap-2 w-full snap-start group shrink-0 active:scale-95 transition-transform duration-150 ease-out"
            >
              <div className="relative inline-block shrink-0">
                <SimilarAppIcon src={iconSrc} srcSet={iconSrcSet} name={relatedApp.name} />
                {relatedApp.is_hot && relatedApp.is_new ? (
                  <span className="absolute -top-1.5 -right-1.5 z-20 inline-flex items-center rounded-full overflow-hidden shadow-[0_2px_6px_rgba(0,0,0,0.25)] border border-white dark:border-zinc-900 font-black text-[8px] xs:text-[9px] uppercase tracking-wider leading-none select-none pointer-events-none">
                    <span className="bg-[#d32f2f] text-white px-1 xs:px-1.5 py-0.5">HOT</span>
                    <span className="bg-[#008738] text-white px-1 xs:px-1.5 py-0.5">NEW</span>
                  </span>
                ) : relatedApp.is_hot ? (
                  <span className="absolute -top-1.5 -right-1.5 z-20 bg-[#d32f2f] text-white font-black text-[8px] xs:text-[9px] px-1.5 py-0.5 rounded-full shadow-[0_2px_6px_rgba(0,0,0,0.25)] border border-white dark:border-zinc-900 uppercase tracking-wider leading-none select-none pointer-events-none flex items-center justify-center">
                    HOT
                  </span>
                ) : relatedApp.is_new ? (
                  <span className="absolute -top-1.5 -right-1.5 z-20 bg-[#008738] text-white font-black text-[8px] xs:text-[9px] px-1.5 py-0.5 rounded-full shadow-[0_2px_6px_rgba(0,0,0,0.25)] border border-white dark:border-zinc-900 uppercase tracking-wider leading-none select-none pointer-events-none flex items-center justify-center">
                    NEW
                  </span>
                ) : null}
              </div>
              <span className="text-[11px] xs:text-[11.5px] ml:text-xs sm:text-[12.5px] font-semibold text-center text-zinc-800 dark:text-zinc-200 line-clamp-2 w-full px-0.5 leading-tight group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors pointer-events-none select-none">
                {relatedApp.name}
              </span>
            </Link>
          );
        })}
      </div>
    </aside>
  );
};
