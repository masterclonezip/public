import React from 'react';
import { ArrowLeft } from 'lucide-react';

export function AppDetailsSkeleton() {
  return (
    <div className="w-full max-w-5xl mx-auto select-none animate-fade-in" aria-busy="true" aria-label="Loading application details">
      {/* 1. Back button & News button matching AppDetails exact position */}
      <div className="flex items-center justify-between gap-2 xs:gap-3 px-0 sm:px-4 md:px-6 mb-2.5 xs:mb-3.5">
        <div className="inline-flex items-center gap-1.5 min-h-[36px] text-xs xs:text-sm font-medium text-blue-500/60 dark:text-blue-400/60">
          <div className="p-1 rounded-full bg-blue-50 dark:bg-blue-900/20">
            <ArrowLeft className="w-3.5 h-3.5 text-blue-400/60" />
          </div>
          <span>Back to storefront</span>
        </div>
        <div className="h-8 w-20 rounded-full bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
      </div>

      <div className="w-full">
        {/* 2. AppHeader Skeleton: EXACT 1:1 match with AppHeader.tsx */}
        <div className="flex w-full items-center gap-3.5 xs:gap-4 ml:gap-4.5 sm:gap-6 mb-4 ml:mb-5 sm:mb-6 px-0 sm:px-4 md:px-6 mt-1 sm:mt-2">
          {/* App Icon rounded box */}
          <div className="w-[72px] h-[72px] xxs:w-[76px] xxs:h-[76px] xs:w-[84px] xs:h-[84px] ml:w-[92px] ml:h-[92px] sm:w-[112px] sm:h-[112px] md:w-[124px] md:h-[124px] lg:w-[132px] lg:h-[132px] shrink-0 rounded-[18px] xs:rounded-[20px] ml:rounded-[22px] sm:rounded-[26px] md:rounded-[28px] bg-zinc-200 dark:bg-zinc-800 animate-pulse border border-black/[0.08] dark:border-white/[0.12] shadow-sm" />
          
          {/* Title, Developer, and Safety Badges */}
          <div className="flex flex-col justify-center flex-1 min-w-0 space-y-2">
            <div className="h-6 sm:h-8 w-44 sm:w-64 bg-zinc-200 dark:bg-zinc-800 rounded-lg animate-pulse" />
            <div className="h-4 w-28 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
            <div className="flex items-center gap-2 pt-0.5">
              <div className="h-3.5 w-16 bg-zinc-200 dark:bg-zinc-800 rounded-full animate-pulse" />
              <div className="h-3.5 w-14 bg-zinc-200 dark:bg-zinc-800 rounded-full animate-pulse" />
            </div>
          </div>
        </div>

        {/* 3. AppSpecsBar Skeleton: EXACT 4-column layout matching AppSpecsBar.tsx */}
        <div className="w-full grid grid-cols-4 py-3 xs:py-3.5 ml:py-4 sm:py-4.5 mb-4 ml:mb-5 sm:mb-6 border-y border-zinc-200/70 dark:border-zinc-800/70 bg-zinc-50/20 dark:bg-zinc-900/15">
          {/* Col 1: Rating */}
          <div className="flex flex-col items-center justify-center px-2">
            <div className="h-4 sm:h-5 w-8 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse mb-1.5" />
            <div className="h-2.5 sm:h-3 w-10 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
          </div>
          {/* Col 2: Size */}
          <div className="flex flex-col items-center justify-center px-2 border-l border-zinc-200 dark:border-zinc-800/80">
            <div className="h-4 sm:h-5 w-12 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse mb-1.5" />
            <div className="h-2.5 sm:h-3 w-8 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
          </div>
          {/* Col 3: Type */}
          <div className="flex flex-col items-center justify-center px-2 border-l border-zinc-200 dark:border-zinc-800/80">
            <div className="h-4 sm:h-5 w-14 bg-zinc-200 dark:bg-zinc-800 rounded-full animate-pulse mb-1.5" />
            <div className="h-2.5 sm:h-3 w-8 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
          </div>
          {/* Col 4: Version */}
          <div className="flex flex-col items-center justify-center px-2 border-l border-zinc-200 dark:border-zinc-800/80">
            <div className="h-4 sm:h-5 w-10 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse mb-1.5" />
            <div className="h-2.5 sm:h-3 w-10 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
          </div>
        </div>

        {/* 4. AppActionButtons Skeleton: Full width primary button + action pills */}
        <div className="flex flex-col sm:flex-row w-full justify-center items-center gap-2 xs:gap-2.5 mb-4 ml:mb-5 sm:mb-6 px-0 sm:px-4 md:px-6">
          <div className="w-full sm:flex-1 h-[44px] ml:h-[46px] sm:h-[48px] rounded-xl sm:rounded-[14px] bg-blue-600/25 dark:bg-blue-600/20 border border-blue-500/20 animate-pulse" />
          <div className="flex gap-2 xs:gap-2.5 w-full sm:w-auto">
            <div className="flex-1 sm:w-28 h-[44px] ml:h-[46px] sm:h-[48px] rounded-xl sm:rounded-[14px] bg-zinc-100 dark:bg-zinc-800 animate-pulse border border-black/[0.07] dark:border-white/[0.08]" />
            <div className="flex-1 sm:w-28 h-[44px] ml:h-[46px] sm:h-[48px] rounded-xl sm:rounded-[14px] bg-zinc-100 dark:bg-zinc-800 animate-pulse border border-black/[0.07] dark:border-white/[0.08] shrink-0" />
          </div>
        </div>

        {/* 5. Similar Applications Section Skeleton */}
        <div className="my-5 xs:my-6 px-0 sm:px-4 md:px-6">
          <div className="flex items-center justify-between mb-3">
            <div className="h-5 sm:h-6 w-40 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
            <div className="h-3.5 w-16 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
          </div>
          <div className="grid grid-rows-2 grid-flow-col auto-cols-[calc((100%-1.5rem)/4.15)] xs:auto-cols-[calc((100%-2.25rem)/4.25)] ml:auto-cols-[calc((100%-2.5rem)/4.35)] sm:auto-cols-[calc((100%-3.75rem)/5.5)] md:auto-cols-[calc((100%-4.5rem)/6.5)] lg:auto-cols-[calc((100%-5.25rem)/8)] gap-x-2 xs:gap-x-3 gap-y-3 xs:gap-y-3.5 sm:gap-y-4 overflow-hidden -mx-2.5 px-2.5 xs:-mx-3 xs:px-3 ml:-mx-4 ml:px-4 sm:mx-0 sm:px-0">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={`sim-skel-${i}`} className="flex flex-col items-center gap-1.5 w-full shrink-0">
                <div className="w-[60px] h-[60px] xxs:w-[66px] xxs:h-[66px] xs:w-[72px] xs:h-[72px] ml:w-[78px] ml:h-[78px] sm:w-[84px] sm:h-[84px] md:w-[88px] md:h-[88px] lg:w-[92px] lg:h-[92px] rounded-[22%] bg-zinc-200 dark:bg-zinc-800 animate-pulse border border-black/[0.06] dark:border-white/[0.08]" />
                <div className="h-3 w-14 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
              </div>
            ))}
          </div>
        </div>

        {/* 6. Screenshots Gallery Skeleton */}
        <div className="my-6 px-0 sm:px-4 md:px-6">
          <div className="h-5 sm:h-6 w-32 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse mb-3" />
          <div className="flex gap-2.5 xs:gap-3 ml:gap-3.5 sm:gap-4 overflow-hidden -mx-2.5 px-2.5 xs:-mx-3 xs:px-3 ml:-mx-4 ml:px-4 sm:mx-0 sm:px-0">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={`shot-skel-${i}`} className="w-[144px] xxs:w-[156px] xs:w-[172px] ml:w-[188px] sm:w-[216px] md:w-[236px] lg:w-[248px] aspect-[9/16] rounded-xl ml:rounded-[14px] sm:rounded-2xl bg-zinc-200 dark:bg-zinc-800 animate-pulse shrink-0 border border-black/[0.08] dark:border-white/[0.12]" />
            ))}
          </div>
        </div>

        {/* 7. About Section Skeleton */}
        <div className="py-6 px-0 sm:px-4 md:px-6 border-t border-black/5 dark:border-white/5 space-y-3">
          <div className="h-5 sm:h-6 w-36 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse mb-4" />
          <div className="h-3.5 w-full bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
          <div className="h-3.5 w-[94%] bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
          <div className="h-3.5 w-[88%] bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
          <div className="h-3.5 w-[76%] bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
        </div>
      </div>
    </div>
  );
}

export default AppDetailsSkeleton;
