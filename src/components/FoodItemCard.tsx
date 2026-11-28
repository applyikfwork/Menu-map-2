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

  // Compact row representation (for menus, drawers, mini carts)
  if (compact) {
    return (
      <a
        href={`/food/${item.slug}`}
        onClick={handleCardClick}
        className="group flex items-center justify-between p-3.5 bg-white rounded-[16px] border border-[#EAE5DD] hover:border-[#D8350F]/40 hover:shadow-sm transition-all cursor-pointer gap-3 no-underline text-inherit"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-xl overflow-hidden bg-stone-100 border border-[#EAE5DD] shrink-0">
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
            <div className="flex items-center gap-2 text-xs text-[#6B6560]">
              <span className="font-bold text-[#1C1917] price-num">₹{item.price}</span>
              {item.portion_size && (
                <span className="text-stone-400">· {item.portion_size}</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onAddToOrder && (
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
          )}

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

  // Flagship Unified Editorial Dish Card (16:10 clean photo + 3-row hierarchy)
  const displaySubtitle =
    customSubtitle ||
    (restaurant
      ? `${restaurant.name}${restaurant.city_area ? ` · ${restaurant.city_area}` : ''}`
      : 'Verified Counter Menu');

  return (
    <a
      href={`/food/${item.slug}`}
      onClick={handleCardClick}
      className="lift group relative bg-white rounded-[20px] overflow-hidden border border-[#EAE5DD] hover:border-[#D8350F]/35 shadow-[0_1px_3px_rgba(28,25,23,0.03)] flex flex-col cursor-pointer no-underline text-inherit"
    >
      {/* Dish Photo Stage */}
      <div className="relative aspect-[16/10] bg-stone-100 overflow-hidden">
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
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 to-transparent pointer-events-none" />

        {/* Overlay 1: Top-Left FSSAI Dietary Mark + Optional Single Highlight Pill */}
        <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
          <span className="p-1 rounded-md bg-white/95 backdrop-blur-sm shadow-xs flex items-center justify-center">
            <DietaryMark variant={dietaryVariant} size="sm" />
          </span>

          {(customBadgeText || item.is_must_try || item.is_featured) && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#1C1917]/85 backdrop-blur-md text-white shadow-xs inline-flex items-center gap-1">
              <Flame className="w-2.5 h-2.5 text-[#FF8A6B] fill-current" />
              <span>{customBadgeText || 'Popular'}</span>
            </span>
          )}
        </div>

        {/* Overlay 2: Top-Right Bookmark */}
        <button
          type="button"
          onClick={handleBookmarkToggle}
          className={`absolute top-3 right-3 z-10 w-8 h-8 rounded-full flex items-center justify-center transition-transform active:scale-90 cursor-pointer shadow-xs ${
            bookmarked
              ? 'bg-[#D8350F] text-white'
              : 'bg-white/90 hover:bg-white text-stone-700 backdrop-blur-md'
          }`}
          title={bookmarked ? 'Remove bookmark' : 'Save dish'}
          aria-label={bookmarked ? 'Remove bookmark' : 'Save dish'}
        >
          <Bookmark className={`w-3.5 h-3.5 ${bookmarked ? 'fill-white' : ''}`} />
        </button>

        {/* Overlay 3: Bottom-Right Price Pill */}
        <div className="absolute bottom-3 right-3 z-10">
          <span className="px-2.5 py-1 rounded-xl bg-[#1C1917]/85 backdrop-blur-md text-white text-[13px] font-bold price-num shadow-xs">
            {customPriceText || `₹${item.price}`}
          </span>
        </div>
      </div>

      {/* Editorial 3-Row Body */}
      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1">
          <h4 className="font-heading font-semibold text-[15px] text-[#1C1917] group-hover:text-[#D8350F] transition-colors line-clamp-1 leading-snug">
            {item.name}
          </h4>

          <p className="text-[13px] text-[#6B6560] line-clamp-1">
            {displaySubtitle}
          </p>
        </div>

        {/* Footer Action */}
        <div className="pt-2.5 border-t border-[#F2EEE8] flex items-center justify-between text-xs gap-2">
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
              <span className="text-[11px] font-semibold text-[#0F766E] truncate">
                {customFooterLeft || 'Counter verified'}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-[#D8350F] shrink-0 group-hover:translate-x-0.5 transition-transform">
                <span>{customFooterCta || 'View dish'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </>
          )}
        </div>
      </div>
    </a>
  );
};
