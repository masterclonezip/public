import React from 'react';
import { Star } from 'lucide-react';
import { Link } from 'react-router-dom';

interface AppSpecsBarProps {
  rating?: number;
  hasReviews?: boolean;
  file_size?: string;
  category?: string;
  version?: string;
}

export function AppSpecsBar({ rating, hasReviews, file_size, category, version }: AppSpecsBarProps) {
  // Extract specific meaningful category
  const displayCategory = React.useMemo(() => {
    if (!category) return 'General';
    const parts = category.split(',').map(c => c.trim()).filter(Boolean);
    const nonGeneric = parts.filter(c => {
      const lower = c.toLowerCase();
      return lower !== 'all apps' && lower !== 'all' && lower !== 'apps' && lower !== 'general';
    });
    return nonGeneric.length > 0 ? nonGeneric[0] : (parts[0] || 'General');
  }, [category]);

  const isRated = typeof rating === 'number' && rating > 0;

  return (
    <div className="w-full grid grid-cols-4 py-3 xs:py-3.5 ml:py-4 sm:py-4.5 mb-4 ml:mb-5 sm:mb-6 border-y border-zinc-200/70 dark:border-zinc-800/70 bg-zinc-50/20 dark:bg-zinc-900/15">
      {/* Column 1: Rating */}
      <div className="flex flex-col items-center justify-center px-1 xs:px-2 text-center min-w-0">
        <div className="min-h-[26px] flex items-center justify-center gap-0.5 font-extrabold tabular-nums text-[13px] xs:text-sm ml:text-[15px] sm:text-base lg:text-[17px] text-zinc-900 dark:text-zinc-100">
          <span>{isRated ? rating.toFixed(1) : '--'}</span>
          <Star className={`w-3 h-3 ml:w-3.5 ml:h-3.5 sm:w-4 sm:h-4 ${isRated ? 'fill-current text-orange-500' : 'text-zinc-300 dark:text-zinc-600'}`} />
        </div>
        <div className="text-[10px] xs:text-[11px] ml:text-[11.5px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mt-1 truncate max-w-full">
          {isRated ? 'Rating' : 'Unrated'}
        </div>
      </div>

      {/* Column 2: Size */}
      <div className="flex flex-col items-center justify-center px-1 xs:px-2 text-center border-l border-zinc-200 dark:border-zinc-800/80 min-w-0">
        <div className="min-h-[26px] flex items-center justify-center font-extrabold tabular-nums text-[13px] xs:text-sm ml:text-[15px] sm:text-base lg:text-[17px] text-zinc-900 dark:text-zinc-100 truncate max-w-full">
          {file_size || '45 MB'}
        </div>
        <div className="text-[10px] xs:text-[11px] ml:text-[11.5px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mt-1">Size</div>
      </div>

      {/* Column 3: Type */}
      <div className="flex flex-col items-center justify-center px-1 xs:px-2 text-center border-l border-zinc-200 dark:border-zinc-800/80 min-w-0">
        <Link 
          to={`/?tab=${encodeURIComponent(displayCategory)}`}
          className="inline-flex items-center justify-center min-h-[26px] font-extrabold text-[11px] xs:text-xs ml:text-[12.5px] sm:text-sm text-blue-600 dark:text-blue-400 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 px-2 xs:px-2.5 sm:px-3 py-1 rounded-full leading-none truncate max-w-full transition-colors"
          title={`View all ${displayCategory} apps`}
        >
          {displayCategory}
        </Link>
        <div className="text-[10px] xs:text-[11px] ml:text-[11.5px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mt-1">Type</div>
      </div>

      {/* Column 4: Version */}
      <div className="flex flex-col items-center justify-center px-1 xs:px-2 text-center border-l border-zinc-200 dark:border-zinc-800/80 min-w-0">
        <div className="min-h-[26px] flex items-center justify-center font-extrabold tabular-nums text-[13px] xs:text-sm ml:text-[15px] sm:text-base lg:text-[17px] text-zinc-900 dark:text-zinc-100 truncate max-w-full">
          {version || '2.0.6'}
        </div>
        <div className="text-[10px] xs:text-[11px] ml:text-[11.5px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mt-1">Version</div>
      </div>
    </div>
  );
}

export default AppSpecsBar;
