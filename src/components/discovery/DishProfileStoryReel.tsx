import React, { useRef } from 'react';
import { Sparkles, Flame, Star, ChevronLeft, ChevronRight } from 'lucide-react';
import { MenuItem } from '../../types/database';
import { getSmartDishImage } from '../../lib/dishImageRegistry';

export interface StoryDishGroup {
  id: string;
  canonicalName: string;
  sampleDish: MenuItem;
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
  restaurantCount: number;
  demandBadge?: string;
  demandPoints?: number;
  totalClicks?: number;
  isVeg: boolean;
}

interface DishProfileStoryReelProps {
  storyGroups: StoryDishGroup[];
  selectedGroupId: string | null;
  onSelectGroup: (group: StoryDishGroup) => void;
  activeLocationName: string;
}

export const DishProfileStoryReel: React.FC<DishProfileStoryReelProps> = ({
  storyGroups,
  selectedGroupId,
  onSelectGroup,
  activeLocationName,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const scroll = (direction: 'left' | 'right') => {
    if (scrollContainerRef.current) {
      const scrollAmount = direction === 'left' ? -260 : 260;
      scrollContainerRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  if (!storyGroups || storyGroups.length === 0) return null;

  return (
    <div className="relative w-full bg-white border-b border-[#EAE5DD] pt-4 pb-5">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#D8350F]" />
            <h3 className="font-heading font-bold text-sm sm:text-base text-[#1C1917] tracking-tight">
              Trending Cravings in <span className="text-[#D8350F]">{activeLocationName}</span>
            </h3>
            <span className="text-[11px] font-medium text-[#78716C] hidden sm:inline">
              · Tap any dish to compare cafe rates
            </span>
          </div>

          {/* Desktop Arrow Controls */}
          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scroll('left')}
              className="w-7 h-7 rounded-full bg-white border border-[#E7E2DA] hover:border-stone-400 text-stone-600 flex items-center justify-center transition-all cursor-pointer shadow-xs active:scale-95"
              aria-label="Scroll left"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scroll('right')}
              className="w-7 h-7 rounded-full bg-white border border-[#E7E2DA] hover:border-stone-400 text-stone-600 flex items-center justify-center transition-all cursor-pointer shadow-xs active:scale-95"
              aria-label="Scroll right"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Horizontal Profile Story Avatar Reel */}
        <div
          ref={scrollContainerRef}
          className="flex items-start gap-4 sm:gap-6 overflow-x-auto no-scrollbar scroll-smooth py-1 px-0.5"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {storyGroups.map((group, index) => {
            const isSelected = selectedGroupId === group.id;
            const imageUrl = getSmartDishImage(
              group.canonicalName,
              group.sampleDish.category_id || '',
              group.sampleDish.image_url
            );

            return (
              <button
                key={group.id}
                type="button"
                onClick={() => onSelectGroup(group)}
                className="group flex flex-col items-center shrink-0 w-[78px] sm:w-[94px] cursor-pointer focus:outline-none transition-transform active:scale-95 text-center"
              >
                {/* Circular Profile Avatar Container */}
                <div className="relative">
                  {/* Subtle Editorial Ring */}
                  <div
                    className={`rounded-full p-[2px] transition-all duration-300 ${
                      isSelected
                        ? 'bg-[#D8350F] shadow-md scale-105'
                        : 'bg-[#EAE5DD] group-hover:bg-[#FF5A36] group-hover:scale-105'
                    }`}
                  >
                    <div className="w-[64px] h-[64px] sm:w-[74px] sm:h-[74px] rounded-full overflow-hidden bg-stone-100 border-2 border-white relative shadow-2xs">
                      <img
                        src={imageUrl}
                        alt={group.canonicalName}
                        className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                        loading="lazy"
                      />
                    </div>
                  </div>

                  {/* Micro Badge Overlay (Top rank or Price) */}
                  <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 z-10 whitespace-nowrap">
                    {index === 0 ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#D8350F] text-white text-[9px] font-bold uppercase tracking-wider flex items-center gap-0.5 shadow-xs">
                        <Flame className="w-2.5 h-2.5 fill-current" />
                        <span>#1</span>
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#1C1917] text-white text-[9px] font-bold price-num shadow-xs">
                        ₹{group.minPrice}+
                      </span>
                    )}
                  </div>
                </div>

                {/* Dish Name Underneath */}
                <span
                  className={`mt-2.5 text-xs font-bold leading-tight line-clamp-2 max-w-[86px] transition-colors ${
                    isSelected ? 'text-[#D8350F] font-black' : 'text-[#1C1917] group-hover:text-[#FF5A36]'
                  }`}
                >
                  {group.canonicalName}
                </span>

                {/* Restaurant Availability Count & Starting Price */}
                <span className="text-[10px] text-stone-500 font-semibold mt-0.5">
                  {group.restaurantCount} {group.restaurantCount === 1 ? 'cafe' : 'cafes'} • ₹{group.minPrice}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
