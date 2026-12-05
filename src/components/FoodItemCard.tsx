import React, { useState, useEffect } from 'react';
import { Bookmark, Flame, ArrowRight, Plus, Check } from 'lucide-react';
import { MenuItem, Restaurant } from '../types/database';
import { isBookmarked, toggleBookmark } from '../lib/bookmarks';
import { getSmartDishImage, IMAGE_DISCLAIMER_TEXT } from '../lib/dishImageRegistry';
import { DietaryMark } from './ui/DietaryMark';

interface FoodItemCardProps {
  item: MenuItem;
  restaurant?: Restaurant;
  navigate: (path: string) => void;
  compact?: boolean;
  density?: 'standard' | 'grid-compact';
  onAddToOrder?: (item: MenuItem) => void;
  orderQuantity?: number;
  // Optional overrides for cross-cafe comparison / DishRadar views
  onCardClick?: () => void;
  customSubtitle?: string;
  customPriceText?: string;
  customBadgeText?: string;
  customFooterLeft?: string;
  customFooterCta?: string;
  overrideIsVeg?: boolean;
  overrideIsEgg?: boolean;
}

export const FoodItemCard: React.FC<FoodItemCardProps> = ({
  item,
  restaurant,
  navigate,
  compact = false,
  density = 'standard',
  onAddToOrder,
  orderQuantity = 0,
  onCardClick,
  customSubtitle,
  customPriceText,
  customBadgeText,
  customFooterLeft,
  customFooterCta,
  overrideIsVeg,
  overrideIsEgg,
}) => {
  const [bookmarked, setBookmarked] = useState(false);

  useEffect(() => {
    setBookmarked(isBookmarked('dish', item.id));
  }, [item.id]);

  const handleBookmarkToggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const next = toggleBookmark('dish', item.id);
    setBookmarked(next);
  };

  const handleAddClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onAddToOrder) {
      onAddToOrder(item);
    }
  };

  const handleCardClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (onCardClick) {
      e.preventDefault();
      onCardClick();
    } else if (navigate) {
      e.preventDefault();
      navigate(`/food/${item.slug}`);
    }
  };

  const isVeg =
    typeof overrideIsVeg === 'boolean'
      ? overrideIsVeg
      : item.dietary_tags?.includes('Veg') ||
        item.dietary_tags?.includes('Pure Veg') ||
        item.dietary_tags?.includes('Vegan') ||
        item.dietary_tags?.includes('Vegetarian');
  const isEgg =
    typeof overrideIsEgg === 'boolean'
      ? overrideIsEgg
      : item.dietary_tags?.some((t) => /egg/i.test(t));

  const dietaryVariant: 'veg' | 'egg' | 'non_veg' = isVeg
    ? 'veg'
    : isEgg
    ? 'egg'
    : 'non_veg';

  const resolvedImage = getSmartDishImage(item.name, undefined, item.image_url);
  const displaySubtitle =
    customSubtitle ||
    (restaurant
      ? `${restaurant.name}${restaurant.city_area ? ` · ${restaurant.city_area}` : ''}`
      : 'Verified Counter Menu');

  // Compact row representation (for menus, drawers, mini carts, and mobile list toggle)
  if (compact) {
    return (
      <a
        href={`/food/${item.slug}`}
        onClick={handleCardClick}
        className="group flex items-center justify-between p-3 bg-white rounded-[16px] border border-[#EAE5DD] hover:border-[#D8350F]/40 hover:shadow-sm transition-all cursor-pointer gap-3 no-underline text-inherit"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-16 h-16 sm:w-14 sm:h-14 rounded-xl overflow-hidden bg-stone-100 border border-[#EAE5DD] shrink-0">
            <img
              src={resolvedImage}
              alt={item.name}
              title={IMAGE_DISCLAIMER_TEXT}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
              onError={(e) => {
                (e.target as HTMLImageElement).src =
                  'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=800&auto=format&fit=crop&q=80';
              }}
            />
          </div>

          <DietaryMark variant={dietaryVariant} size="sm" />

          <div className="min-w-0">
            <h4 className="font-heading font-semibold text-sm text-[#1C1917] group-hover:text-[#D8350F] truncate transition-colors">
              {item.name}
            </h4>
            <p className="text-[11px] text-[#6B6560] truncate mt-0.5">
              {customSubtitle || (restaurant ? restaurant.name : item.portion_size || 'Counter Rate')}
            </p>
            <div className="flex items-center gap-2 text-xs text-[#6B6560] mt-0.5">
              <span className="font-bold text-[#1C1917] price-num">{customPriceText || `₹${item.price}`}</span>
              {customFooterLeft && (
                <span className="text-[10px] font-semibold text-[#0F766E] truncate hidden xs:inline">
                  · {customFooterLeft}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onAddToOrder ? (
            <button
              type="button"
              onClick={handleAddClick}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1 active:scale-95 cursor-pointer ${
                orderQuantity > 0
                  ? 'bg-[#0F766E] text-white shadow-xs'
                  : 'bg-[#D8350F] hover:bg-[#FF5A36] text-white shadow-xs'
              }`}
            >
              {orderQuantity > 0 ? (
                <>
                  <Check className="w-3 h-3" />
                  <span>{orderQuantity}</span>
                </>
              ) : (
                <>
                  <Plus className="w-3 h-3" />
                  <span>Add</span>
                </>
              )}
            </button>
          ) : customFooterCta ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#FAF8F5] border border-[#EAE5DD] text-[11px] font-semibold text-[#D8350F]">
              <span>{customFooterCta}</span>
              <ArrowRight className="w-3 h-3" />
            </span>
          ) : null}

          <button
            type="button"
            onClick={handleBookmarkToggle}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              bookmarked ? 'text-[#D8350F]' : 'text-stone-400 hover:text-stone-600'
            }`}
            title="Save dish"
          >
            <Bookmark className={`w-4 h-4 ${bookmarked ? 'fill-[#D8350F]' : ''}`} />
          </button>
        </div>
      </a>
    );
  }

  // Flagship Unified Editorial Dish Card (supports compact 2x2 mobile grid mode)
  const isGridCompact = density === 'grid-compact';

  return (
    <a
      href={`/food/${item.slug}`}
      onClick={handleCardClick}
      className={`lift group relative bg-white overflow-hidden border border-[#EAE5DD] hover:border-[#D8350F]/35 shadow-[0_1px_3px_rgba(28,25,23,0.03)] flex flex-col cursor-pointer no-underline text-inherit ${
        isGridCompact ? 'rounded-[16px] sm:rounded-[20px]' : 'rounded-[20px]'
      }`}
    >
      {/* Dish Photo Stage */}
      <div
        className={`relative bg-stone-100 overflow-hidden ${
          isGridCompact ? 'aspect-[5/4] sm:aspect-[16/10]' : 'aspect-[16/10]'
        }`}
      >
        <img
          src={resolvedImage}
          alt={item.name}
          title={IMAGE_DISCLAIMER_TEXT}
          className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500 ease-out"
          loading="lazy"
          onError={(e) => {
            (e.target as HTMLImageElement).src =
              'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=800&auto=format&fit=crop&q=80';
          }}
        />
        <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/45 to-transparent pointer-events-none" />

        {/* Overlay 1: Top-Left FSSAI Dietary Mark + Optional Desktop Highlight Pill */}
        <div className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 z-10 flex items-center gap-1.5">
          <span className="p-0.5 sm:p-1 rounded-md bg-white/95 backdrop-blur-sm shadow-xs flex items-center justify-center">
            <DietaryMark variant={dietaryVariant} size="sm" />
          </span>

          {(customBadgeText || item.is_must_try || item.is_featured) && (
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#1C1917]/85 backdrop-blur-md text-white shadow-xs items-center gap-1 ${
                isGridCompact ? 'hidden sm:inline-flex' : 'inline-flex'
              }`}
            >
              <Flame className="w-2.5 h-2.5 text-[#FF8A6B] fill-current" />
              <span>{customBadgeText || 'Popular'}</span>
            </span>
          )}
        </div>

        {/* Overlay 2: Top-Right Bookmark */}
        <button
          type="button"
          onClick={handleBookmarkToggle}
          className={`absolute top-2.5 right-2.5 sm:top-3 sm:right-3 z-10 rounded-full flex items-center justify-center transition-transform active:scale-90 cursor-pointer shadow-xs ${
            isGridCompact ? 'w-7 h-7 sm:w-8 sm:h-8' : 'w-8 h-8'
          } ${
            bookmarked
              ? 'bg-[#D8350F] text-white'
              : 'bg-white/90 hover:bg-white text-stone-700 backdrop-blur-md'
          }`}
          title={bookmarked ? 'Remove bookmark' : 'Save dish'}
          aria-label={bookmarked ? 'Remove bookmark' : 'Save dish'}
        >
          <Bookmark className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${bookmarked ? 'fill-white' : ''}`} />
        </button>

        {/* Overlay 3: Bottom-Right Price Pill */}
        <div className="absolute bottom-2.5 right-2.5 sm:bottom-3 sm:right-3 z-10">
          <span
            className={`rounded-lg sm:rounded-xl bg-[#1C1917]/85 backdrop-blur-md text-white font-bold price-num shadow-xs ${
              isGridCompact ? 'px-2 py-0.5 text-[11px] sm:px-2.5 sm:py-1 sm:text-[13px]' : 'px-2.5 py-1 text-[13px]'
            }`}
          >
            {customPriceText || `₹${item.price}`}
          </span>
        </div>
      </div>

      {/* Editorial 3-Row Body */}
      <div className={`flex-1 flex flex-col justify-between ${isGridCompact ? 'p-3 sm:p-4 gap-2 sm:gap-3' : 'p-4 gap-3'}`}>
        <div className="space-y-0.5 sm:space-y-1">
          <h4
            className={`font-heading font-semibold text-[#1C1917] group-hover:text-[#D8350F] transition-colors line-clamp-1 leading-snug ${
              isGridCompact ? 'text-[13px] sm:text-[15px]' : 'text-[15px]'
            }`}
          >
            {item.name}
          </h4>

          <p
            className={`text-[#6B6560] line-clamp-1 ${
              isGridCompact ? 'text-[11px] sm:text-[13px]' : 'text-[13px]'
            }`}
          >
            {displaySubtitle}
          </p>
        </div>

        {/* Footer Action */}
        <div className="pt-2 sm:pt-2.5 border-t border-[#F2EEE8] flex items-center justify-between text-xs gap-2">
          {onAddToOrder ? (
            <button
              type="button"
              onClick={handleAddClick}
              className={`w-full py-2 px-3 rounded-full font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                orderQuantity > 0
                  ? 'bg-[#0F766E] hover:bg-[#0D9488] text-white'
                  : 'bg-[#D8350F] hover:bg-[#FF5A36] text-white'
              }`}
            >
              {orderQuantity > 0 ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Added ({orderQuantity})</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add at Counter Price</span>
                </>
              )}
            </button>
          ) : (
            <>
              <span
                className={`font-semibold text-[#0F766E] truncate ${
                  isGridCompact ? 'hidden sm:inline text-[11px]' : 'text-[11px]'
                }`}
              >
                {customFooterLeft || 'Counter verified'}
              </span>
              <span
                className={`inline-flex items-center gap-1 font-semibold text-[#D8350F] shrink-0 group-hover:translate-x-0.5 transition-transform ${
                  isGridCompact ? 'text-[11px] sm:text-xs ml-auto sm:ml-0' : 'text-xs'
                }`}
              >
                <span>{customFooterCta || 'View dish'}</span>
                <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              </span>
            </>
          )}
        </div>
      </div>
    </a>
  );
};
