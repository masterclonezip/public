import React, { useState } from 'react';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { AppConfig } from '../../types';
import { getOptimizedImageUrl, getOptimizedImageSrcSet } from '../../seo/utils';

interface AppHeaderProps {
  app: AppConfig;
}

export default function AppHeader({ app }: AppHeaderProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const initialLetter = (app.name || 'A').trim().substring(0, 1).toUpperCase();
  const rawUrl = app.icon_url || '';
  const optimizedUrl = rawUrl ? (getOptimizedImageUrl(rawUrl, 256) || rawUrl) : '';
  const iconSrcSet = rawUrl && failedUrl !== optimizedUrl
    ? (getOptimizedImageSrcSet(rawUrl, [160, 240, 320]) || undefined)
    : undefined;
  const currentSrc = failedUrl === optimizedUrl ? rawUrl : optimizedUrl;
  const isFailed = Boolean(rawUrl && failedUrl === rawUrl);

  const handleImageError = () => {
    if (failedUrl !== optimizedUrl && optimizedUrl !== rawUrl) {
      setFailedUrl(optimizedUrl);
    } else {
      setFailedUrl(rawUrl);
    }
  };

  return (
    <div className="flex w-full items-center gap-3.5 xs:gap-4 ml:gap-4.5 sm:gap-6 mb-4 ml:mb-5 sm:mb-6 px-0 sm:px-4 md:px-6 mt-1 sm:mt-2">
      {/* App Icon Container */}
      <div className="relative w-[72px] h-[72px] xxs:w-[76px] xxs:h-[76px] xs:w-[84px] xs:h-[84px] ml:w-[92px] ml:h-[92px] sm:w-[112px] sm:h-[112px] md:w-[124px] md:h-[124px] lg:w-[132px] lg:h-[132px] shrink-0">
        <div className="w-full h-full rounded-[18px] xs:rounded-[20px] ml:rounded-[22px] sm:rounded-[26px] md:rounded-[28px] overflow-hidden shadow-sm bg-zinc-100 dark:bg-zinc-800 border border-black/[0.08] dark:border-white/[0.12] relative">
          {rawUrl && !isFailed ? (
            <img 
              src={currentSrc} 
              srcSet={iconSrcSet}
              sizes="(max-width: 379px) 76px, (max-width: 419px) 84px, (max-width: 639px) 92px, (max-width: 1023px) 124px, 132px"
              alt={`${app.name} app icon`} 
              itemProp="image"
              loading="eager" 
              fetchPriority="high" 
              decoding="async"
              width={132} 
              height={132} 
              className="w-full h-full object-cover block relative z-10" 
              onError={handleImageError}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-xl xs:text-2xl sm:text-3xl font-bold text-zinc-500 dark:text-zinc-400 select-none">
              {initialLetter}
            </div>
          )}
        </div>
      </div>
      
      <div className="flex flex-col justify-center flex-1 min-w-0">
        <h1 className="text-[19px] xxs:text-[20px] xs:text-[22px] ml:text-[24px] sm:text-3xl md:text-4xl font-black sm:font-extrabold tracking-tight text-zinc-900 dark:text-zinc-100 leading-snug sm:leading-tight mb-0.5 xs:mb-1 break-words">
          {app.name}
        </h1>
        <div className="text-[13px] xs:text-sm ml:text-[15px] sm:text-base font-semibold text-blue-600 dark:text-blue-400 mb-1 truncate">
          {app.developer || "Developer"}
        </div>
        <div className="text-[11px] ml:text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-2 xs:gap-x-2.5 gap-y-1 mt-0.5 font-medium">
          {app.is_hot && app.is_new ? (
            <span className="inline-flex items-center rounded overflow-hidden shadow-xs font-black uppercase tracking-wider text-[9px] xs:text-[10px]">
              <span className="bg-[#d32f2f] text-white px-1.5 py-0.5">HOT</span>
              <span className="bg-[#008738] text-white px-1.5 py-0.5">NEW</span>
            </span>
          ) : app.is_hot ? (
            <span className="bg-[#d32f2f] text-white px-1.5 py-0.5 rounded uppercase font-black tracking-wider text-[9px] xs:text-[10px] shadow-xs">
              HOT
            </span>
          ) : app.is_new ? (
            <span className="bg-[#008738] text-white px-1.5 py-0.5 rounded uppercase font-black tracking-wider text-[9px] xs:text-[10px] shadow-xs">
              NEW
            </span>
          ) : null}
          {app.safety_status === 'Verified' ? (
            <span className="flex items-center text-emerald-600 dark:text-emerald-400 gap-1 font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 xs:w-4 xs:h-4 text-emerald-500" /> Verified
            </span>
          ) : (
            <span className="flex items-center text-orange-500 gap-1 font-semibold">
              <ShieldAlert className="w-3.5 h-3.5 xs:w-4 xs:h-4 text-orange-500" /> {app.safety_status}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
