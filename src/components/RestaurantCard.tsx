import React, { useState, useEffect, useMemo } from 'react';
import { Star, MapPin, Bookmark, ArrowRight } from 'lucide-react';
import { Restaurant } from '../types/database';
import { isBookmarked, toggleBookmark } from '../lib/bookmarks';
import {
  calculateTravelEstimate,
  getNearestMetroStation,
  GeoCoordinates,
} from '../lib/location';
import { DietaryMark } from './ui/DietaryMark';

interface RestaurantCardProps {
  restaurant: Restaurant;
  navigate?: (path: string) => void;
  onClick?: () => void;
  userDistanceKm?: number;
  userCoords?: GeoCoordinates | null;
}

export const RestaurantCard: React.FC<RestaurantCardProps> = ({
  restaurant,
  navigate,
  onClick,
  userDistanceKm,
}) => {
  const [bookmarked, setBookmarked] = useState(false);

  useEffect(() => {
    setBookmarked(isBookmarked('restaurant', restaurant.id));
  }, [restaurant.id]);

  const travel =
    typeof userDistanceKm === 'number' ? calculateTravelEstimate(userDistanceKm) : null;

  const metroInfo = useMemo(() => {
    if (typeof restaurant.latitude === 'number' && typeof restaurant.longitude === 'number') {
      return getNearestMetroStation(restaurant.latitude, restaurant.longitude);
    }
    return null;
  }, [restaurant.latitude, restaurant.longitude]);

  const handleBookmarkToggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const next = toggleBookmark('restaurant', restaurant.id);
    setBookmarked(next);
  };

  const handleCardClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (onClick) {
      e.preventDefault();
      onClick();
    } else if (navigate) {
      e.preventDefault();
      navigate(`/restaurant/${restaurant.slug}`);
    }
  };

  const isPureVeg = restaurant.dietary_options?.includes('Pure Veg');
  const cost = restaurant.average_cost_for_two || 350;
  const ratingVal = restaurant.rating_avg > 0 ? restaurant.rating_avg : restaurant.rating || 4.5;
  const cuisinesText = restaurant.cuisine_types?.length
    ? restaurant.cuisine_types.slice(0, 2).join(' · ')
    : 'Cafe · Quick Bites';
  const localityText =
    restaurant.city_area || restaurant.landmark || restaurant.city || 'Delhi NCR';

  return (
    <a
      href={`/restaurant/${restaurant.slug}`}
      onClick={handleCardClick}
      className="lift group relative flex flex-col bg-white rounded-[20px] overflow-hidden border border-[#EAE5DD] hover:border-[#D8350F]/35 shadow-[0_1px_3px_rgba(28,25,23,0.03)] cursor-pointer text-left no-underline text-inherit"
    >
      {/* Clean Photo Stage (Max 2 subtle overlays) */}
      <div className="relative aspect-[16/10] overflow-hidden bg-stone-100">
        <img
          src={restaurant.cover_image_url}
          alt={restaurant.name}
          className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500 ease-out"
          loading="lazy"
          onError={(e) => {
            (e.target as HTMLImageElement).src =
              'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&auto=format&fit=crop&q=80';
          }}
        />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 to-transparent pointer-events-none" />

        {/* Overlay 1: Top-Right Bookmark Button */}
        <button
          type="button"
          onClick={handleBookmarkToggle}
          className={`absolute top-3 right-3 z-10 w-8 h-8 rounded-full flex items-center justify-center transition-transform active:scale-90 shadow-xs cursor-pointer ${
            bookmarked
              ? 'bg-[#D8350F] text-white'
              : 'bg-white/90 hover:bg-white text-stone-700 backdrop-blur-md'
          }`}
          title={bookmarked ? 'Remove bookmark' : 'Save restaurant'}
          aria-label={bookmarked ? 'Remove bookmark' : 'Save restaurant'}
        >
          <Bookmark className={`w-3.5 h-3.5 ${bookmarked ? 'fill-white' : ''}`} />
        </button>

        {/* Overlay 2: Bottom-Left Single Context Pill (Distance or Live Status) */}
        <div className="absolute bottom-3 left-3 z-10">
          {travel ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#1C1917]/80 backdrop-blur-md text-white text-[11px] font-semibold price-num shadow-xs">
              <MapPin className="w-3 h-3 text-[#2DD4BF] shrink-0" />
              <span>{travel.distanceLabel}</span>
              <span className="text-white/40">·</span>
              <span>{travel.primaryTimeLabel}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1C1917]/80 backdrop-blur-md text-white text-[11px] font-semibold shadow-xs">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  restaurant.is_open ? 'bg-emerald-400' : 'bg-amber-300'
                }`}
              />
              <span>{restaurant.is_open ? 'Open now' : 'Opens 11 AM'}</span>
            </span>
          )}
        </div>
      </div>

      {/* Editorial 3-Row Body */}
      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1">
          {/* Row 1: Title + Rating */}
          <div className="flex items-start justify-between gap-2.5">
            <h3 className="font-heading text-[16px] font-semibold text-[#1C1917] group-hover:text-[#D8350F] transition-colors line-clamp-1 leading-snug">
              {restaurant.name}
            </h3>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#0F766E] text-white font-bold text-[11px] price-num shrink-0 mt-0.5">
              <Star className="w-2.5 h-2.5 fill-white" />
              <span>{ratingVal.toFixed(1)}</span>
            </span>
          </div>

          {/* Row 2: Cuisines · Locality + Optional Veg Mark */}
          <div className="flex items-center gap-1.5 text-[13px] text-[#6B6560] min-w-0">
            {isPureVeg && <DietaryMark variant="veg" size="sm" />}
            <span className="truncate">
              {cuisinesText} · {localityText}
            </span>
          </div>

          {/* Subtle Metro Line Caption when no GPS travel */}
          {!travel && metroInfo && (
            <p className="text-[11px] font-medium text-[#78716C] truncate">
              Near {metroInfo.name}
            </p>
          )}
        </div>

        {/* Row 3: Clean Price & View Menu Link */}
        <div className="pt-2.5 border-t border-[#F2EEE8] flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-1 price-num">
            <span className="text-[14px] font-bold text-[#1C1917]">₹{cost}</span>
            <span className="text-[11px] font-medium text-[#78716C]">for two</span>
          </div>

          <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#D8350F] group-hover:translate-x-0.5 transition-transform">
            <span>View menu</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>
    </a>
  );
};
