import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  MapPin,
  Sparkles,
  Utensils,
  ArrowRight,
  Clock,
  Flame,
  Star,
  ChevronRight,
  ShieldCheck,
  Coffee,
  Leaf,
  Train,
  Crosshair,
  MessageCircle,
  CheckCircle2,
} from 'lucide-react';
import { Restaurant, MenuItem } from '../types/database';
import { getMasterSeedData } from '../lib/supabase';
import {
  calculateDistanceKm,
  GeoCoordinates,
  getRestaurantsForLocation,
} from '../lib/location';
import { DELHI_LOCATIONS } from '../lib/delhiLocationsData';
import { useLocationContext } from '../context/LocationContext';
import { useDiscovery } from '../context/DiscoveryContext';
import { RestaurantCard } from '../components/RestaurantCard';
import { FoodItemCard } from '../components/FoodItemCard';
import { updatePageSeo } from '../lib/seo';
import { MealCravingStories } from '../components/discovery/MealCravingStories';
import { QuickFilterPills } from '../components/discovery/QuickFilterPills';
import { getSmartDishImage } from '../lib/dishImageRegistry';

interface HomeProps {
  navigate: (path: string) => void;
}

const FEATURED_NEIGHBORHOODS = [
  {
    id: 'hudson-lane',
    name: 'Hudson Lane',
    subtitle: 'North Campus · Shakes & Cafes',
    metro: 'GTB Nagar Metro',
    image: 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=700&auto=format&fit=crop&q=80',
  },
  {
    id: 'connaught-place',
    name: 'Connaught Place',
    subtitle: 'Heritage Bistros & Bakeries',
    metro: 'Rajiv Chowk Metro',
    image: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=700&auto=format&fit=crop&q=80',
  },
  {
    id: 'hauz-khas-village',
    name: 'Hauz Khas Village',
    subtitle: 'Lakeside & Sunset Rooftops',
    metro: 'Hauz Khas Metro',
    image: 'https://images.unsplash.com/photo-1559339352-11d035aa65de?w=700&auto=format&fit=crop&q=80',
  },
  {
    id: 'majnu-ka-tilla',
    name: 'Majnu Ka Tila',
    subtitle: 'Himalayan Cafes & Laphing',
    metro: 'Vidhan Sabha Metro',
    image: 'https://images.unsplash.com/photo-1625246333195-78d9c38ad449?w=700&auto=format&fit=crop&q=80',
  },
];

export const Home: React.FC<HomeProps> = ({ navigate }) => {
  const [searchQuery, setSearchQuery] = useState('');

  const [restaurants, setRestaurants] = useState<Restaurant[]>(() => {
    try {
      const seed = getMasterSeedData();
      return seed.restaurants || [];
    } catch {
      return [];
    }
  });

  const [menuItems, setMenuItems] = useState<MenuItem[]>(() => {
    try {
      const seed = getMasterSeedData();
      return (seed.menuItems || []).filter((i) => i.is_available);
    } catch {
      return [];
    }
  });

  const [loading, setLoading] = useState(false);

  const { currentLocation, selectLocality, openLocationModal, detectLiveGps, isLocating } =
    useLocationContext();
  const { engine, isReady } = useDiscovery();

  const userCoords: GeoCoordinates | null = useMemo(() => {
    if (currentLocation.latitude && currentLocation.longitude) {
      return {
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
      };
    }
    return null;
  }, [currentLocation]);

  const [restaurantFilter, setRestaurantFilter] = useState<
    'All' | 'Pure Veg' | 'Rooftop' | 'Late night' | 'Budget'
  >('All');

  useEffect(() => {
    updatePageSeo({
      title: 'Menu Maps – Real Menus, Cafes & Restaurant Discovery',
      description: 'Discover the best cafes, restaurants, and trending dishes across Delhi NCR with real counter menus, verified prices, and interactive discovery.',
      canonicalUrl: 'https://menumaps.in/',
      ogType: 'website',
    });
  }, []);

  // Sync smoothly once DiscoveryContext completes full lazy 770-venue + cloud hydration (zero duplicate API fetches)
  useEffect(() => {
    const allRests = engine.getAllRestaurants();
    const allItems = engine.getAllDishes();
    if (allRests.length > 0) setRestaurants(allRests);
    if (allItems.length > 0) setMenuItems(allItems.filter((i) => i.is_available));
    setLoading(false);
  }, [engine, isReady]);

  const handleSearchSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      navigate('/restaurants');
    }
  };

  const activeAreaName = useMemo(() => {
    if (currentLocation.isAllDelhi) return 'Delhi NCR';
    return currentLocation.name || 'Delhi NCR';
  }, [currentLocation]);

  const locationRestaurants = useMemo(() => {
    return getRestaurantsForLocation(restaurants, currentLocation, userCoords);
  }, [restaurants, currentLocation, userCoords]);

  const areaRestaurants = useMemo(() => {
    return locationRestaurants.filter((r) => {
      if (restaurantFilter === 'Pure Veg') {
        return r.dietary_options?.includes('Pure Veg');
      }
      if (restaurantFilter === 'Rooftop') {
        return r.facilities?.some((f) => /rooftop|outdoor|balcony/i.test(f));
      }
      if (restaurantFilter === 'Late night') {
        return (
          r.best_for_tags?.some((t) => /late/i.test(t)) ||
          r.meal_types?.includes('Late Night')
        );
      }
      if (restaurantFilter === 'Budget') {
        return (r.average_cost_for_two || 500) <= 400;
      }
      return true;
    });
  }, [locationRestaurants, restaurantFilter]);

  const activeLocationDishes = useMemo(() => {
    const topAreaRestIds = new Set(locationRestaurants.slice(0, 15).map((r) => r.id));
    const areaItems = menuItems.filter((i) => topAreaRestIds.has(i.restaurant_id));
    const pool =
      areaItems.length >= 4
        ? areaItems
        : locationRestaurants.length > 0 && areaItems.length > 0
        ? areaItems
        : menuItems;

    return pool.slice(0, 8).map((item) => {
      const rest = restaurants.find((r) => r.id === item.restaurant_id);
      return { item, restaurant: rest };
    });
  }, [locationRestaurants, menuItems, restaurants]);

  // Featured Bento Showcase Items for Hero Right Column
  const heroSpotlightCafe = locationRestaurants[0] || restaurants[0];
  const heroSpotlightDish = activeLocationDishes[0]?.item || menuItems[0];
  const heroSpotlightDishImg = heroSpotlightDish
    ? getSmartDishImage(heroSpotlightDish.name, undefined, heroSpotlightDish.image_url)
    : 'https://images.unsplash.com/photo-1625246333195-78d9c38ad449?w=600&auto=format&fit=crop&q=80';

  const handleSelectHub = (hubId: string) => {
    const found = DELHI_LOCATIONS.find((l) => l.id === hubId);
    if (found) {
      selectLocality(found);
    }
    navigate('/restaurants');
  };

  return (
    <div className="w-full bg-[#FAF8F5] text-[#1C1917] overflow-hidden selection:bg-[#FFE0D6] selection:text-[#9A2208]">
      {/* ========================================================
          1. SPLIT EDITORIAL HERO (BALANCED TWO-COLUMN BENTO)
      ======================================================== */}
      <section className="relative bg-gradient-to-b from-[#F4EDE5] via-[#FAF8F5] to-[#FAF8F5] border-b border-[#EAE5DD] pt-8 sm:pt-12 pb-12 sm:pb-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-28 w-[560px] h-[560px] rounded-full bg-[radial-gradient(circle,rgba(255,90,54,0.08),transparent_65%)]"
        />

        <div className="relative max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Column: Editorial Headline + Unified Search */}
          <div className="lg:col-span-7 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openLocationModal}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-[#EAE5DD] shadow-2xs text-xs font-semibold text-stone-700 hover:border-stone-400 transition-all cursor-pointer group"
                title="Click to change your neighborhood"
              >
                <MapPin className="w-3.5 h-3.5 text-[#D8350F] shrink-0" />
                <span className="text-stone-500">Exploring:</span>
                <span className="text-[#1C1917] font-bold group-hover:text-[#D8350F] transition-colors">
                  {activeAreaName}
                </span>
                <span className="text-[10px] text-stone-500 font-semibold bg-stone-100 px-1.5 py-0.5 rounded">
                  Change
                </span>
              </button>

              <button
                type="button"
                onClick={() => detectLiveGps(false)}
                disabled={isLocating}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-all cursor-pointer active:scale-95 ${
                  currentLocation.isLiveGps
                    ? 'bg-emerald-50 border-emerald-200 text-[#0F766E]'
                    : 'bg-white hover:bg-orange-50 border-[#EAE5DD] hover:border-[#D8350F]/40 text-[#D8350F]'
                }`}
                title="Detect cafes within walking distance using GPS"
              >
                <Crosshair className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`} />
                <span>{isLocating ? 'Locating…' : currentLocation.isLiveGps ? 'GPS Active' : 'Near Me (GPS)'}</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/map')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1C1917] hover:bg-[#D8350F] text-white text-xs font-bold transition-all cursor-pointer active:scale-95 shadow-2xs"
                title="Open interactive Cafe Map & Prompt Assistant"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#FF8A65]" />
                <span>Live Cafe Map</span>
              </button>
            </div>

            <h1 className="hd mt-4 text-3xl sm:text-5xl lg:text-[54px] font-bold text-[#1C1917] leading-[1.08] tracking-tight">
              Discover real cafe menus in{' '}
              <span className="text-[#D8350F]">{activeAreaName}</span>
            </h1>

            <p className="mt-3 text-sm sm:text-base lg:text-[17px] text-[#57534E] leading-relaxed max-w-xl font-normal">
              See verified dine-in counter prices, compare dishes across local cafes, and skip delivery app markups.
            </p>

            {/* Unified Search Bar */}
            <div className="mt-6 bg-white rounded-[20px] p-2 shadow-[0_8px_30px_rgba(28,25,23,0.06)] border border-[#EAE5DD] max-w-2xl">
              <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1 flex items-center gap-3 px-3.5 min-h-[48px] rounded-[14px] bg-[#FAF8F5] border border-transparent focus-within:border-[#D8350F]/35 transition-colors">
                  <Search className="w-4 h-4 text-[#78716C] shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search cafes, momos, coffee, ${activeAreaName.split(/[\s,/]+/)[0]}…`}
                    className="flex-1 min-w-0 bg-transparent text-[#1C1917] placeholder:text-stone-400 text-sm sm:text-[15px] outline-none font-medium"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="text-xs font-semibold text-stone-400 hover:text-stone-700 px-1 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="btn bg-[#D8350F] hover:bg-[#FF5A36] text-white min-h-[48px] px-7 rounded-[14px] font-bold text-sm shrink-0 w-full sm:w-auto cursor-pointer"
                >
                  Find menus
                </button>
              </form>

              {/* Clean SVG Cravings Quick Strip */}
              <div className="mt-2 pt-2 border-t border-[#F2EEE8] flex items-center gap-1.5 overflow-x-auto no-scrollbar px-1">
                <span className="text-[11px] font-semibold text-[#78716C] shrink-0 mr-1">
                  Popular:
                </span>
                {[
                  { label: 'Momos', query: 'Momos', icon: Flame },
                  { label: 'Artisan Coffee', query: 'Coffee', icon: Coffee },
                  { label: 'Loaded Fries', query: 'Fries', icon: Utensils },
                  { label: 'Pure Veg', query: 'Veg', icon: Leaf },
                  { label: 'Late Night', query: 'Late Night', icon: Clock },
                ].map((chip) => {
                  const Icon = chip.icon;
                  return (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => {
                        setSearchQuery(chip.query);
                        navigate(`/search?q=${encodeURIComponent(chip.query)}`);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-[#FAF8F5] hover:bg-orange-50 hover:text-[#D8350F] text-[#44403C] border border-[#EAE5DD] font-semibold whitespace-nowrap transition-colors shrink-0 cursor-pointer"
                    >
                      <Icon className="w-3 h-3 text-[#D8350F]" />
                      <span>{chip.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3-Point Mobile & Desktop Clarity Value Strip */}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] sm:text-xs font-semibold text-[#57534E]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                <span>{restaurants.length || 770}+ Verified Menus</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#D8350F] shrink-0" />
                <span>0% Delivery App Markup</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                <span>Walk-in &amp; Direct WhatsApp</span>
              </span>
            </div>
          </div>

          {/* Right Column: Desktop Culinary Bento Showcase */}
          <div className="hidden lg:grid lg:col-span-5 grid-cols-12 gap-3.5 items-stretch">
            {/* Tall Featured Cafe Photography Card */}
            {heroSpotlightCafe && (
              <div
                onClick={() => navigate(`/restaurant/${heroSpotlightCafe.slug}`)}
                className="col-span-7 relative rounded-[24px] overflow-hidden border border-[#EAE5DD] bg-stone-900 shadow-lg cursor-pointer group min-h-[310px]"
              >
                <img
                  src={heroSpotlightCafe.cover_image_url}
                  alt={heroSpotlightCafe.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src =
                      'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&auto=format&fit=crop&q=80';
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />

                <div className="absolute top-3.5 left-3.5 px-2.5 py-1 rounded-full bg-white/95 backdrop-blur-md text-[#1C1917] text-[11px] font-bold flex items-center gap-1 shadow-xs">
                  <Sparkles className="w-3 h-3 text-[#D8350F]" />
                  <span>Top in {heroSpotlightCafe.city_area || activeAreaName}</span>
                </div>

                <div className="absolute bottom-4 inset-x-4 text-white">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-heading font-bold text-lg leading-tight truncate">
                      {heroSpotlightCafe.name}
                    </h3>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0F766E] text-[11px] font-bold price-num shrink-0">
                      <Star className="w-2.5 h-2.5 fill-white" />
                      {(heroSpotlightCafe.rating_avg || heroSpotlightCafe.rating || 4.6).toFixed(1)}
                    </span>
                  </div>
                  <p className="text-xs text-stone-200 mt-1 truncate">
                    {heroSpotlightCafe.cuisine_types?.slice(0, 2).join(' · ') || 'Cafe & Kitchen'} · ₹
                    {heroSpotlightCafe.average_cost_for_two || 450} for two
                  </p>
                </div>
              </div>
            )}

            {/* Right Stack: Featured Dish Card + Verified Counter Trust Card */}
            <div className="col-span-5 flex flex-col gap-3.5">
              {heroSpotlightDish && (
                <div
                  onClick={() => navigate(`/food/${heroSpotlightDish.slug}`)}
                  className="flex-1 relative rounded-[20px] overflow-hidden border border-[#EAE5DD] bg-white shadow-md cursor-pointer group min-h-[165px]"
                >
                  <img
                    src={heroSpotlightDishImg}
                    alt={heroSpotlightDish.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                  <div className="absolute bottom-3 inset-x-3 text-white">
                    <span className="inline-block px-2 py-0.5 rounded-md bg-[#D8350F] text-[11px] font-bold price-num mb-1">
                      ₹{heroSpotlightDish.price} counter price
                    </span>
                    <div className="font-heading font-semibold text-xs leading-snug line-clamp-1">
                      {heroSpotlightDish.name}
                    </div>
                  </div>
                </div>
              )}

              {/* Verified Counter Stats Mini Panel */}
              <div
                onClick={() => navigate('/restaurants')}
                className="rounded-[20px] bg-[#1C1917] text-white p-4 shadow-md flex flex-col justify-between cursor-pointer hover:bg-stone-800 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <ShieldCheck className="w-5 h-5 text-[#2DD4BF]" />
                  <ArrowRight className="w-4 h-4 text-stone-400" />
                </div>
                <div className="mt-3">
                  <div className="font-heading font-bold text-xl price-num leading-none">
                    {restaurants.length || 770}+ Cafes
                  </div>
                  <p className="text-[11px] text-stone-300 mt-1 leading-snug">
                    Real dine-in rate cards across Delhi NCR with 0% app markup.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================
          2. CRAVING STORIES REEL
      ======================================================== */}
      <section className="bg-white border-b border-[#EAE5DD] py-4 px-4 sm:px-6 lg:px-8">
        <div className="max-w-[1360px] mx-auto">
          <div className="flex items-center justify-between gap-3 mb-2">
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[#6B6560] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#D8350F]" />
              <span>Explore Top Cravings</span>
            </span>
            <button
              type="button"
              className="text-xs font-semibold text-[#D8350F] hover:underline cursor-pointer bg-transparent border-none p-0 flex items-center gap-1"
              onClick={() => navigate('/dishes')}
            >
              <span>All dishes</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <MealCravingStories
            onSelectStory={(query) => {
              navigate(`/search?q=${encodeURIComponent(query)}`);
            }}
          />
        </div>
      </section>

      {/* ========================================================
          3. TOP VERIFIED CAFES IN THIS LOCATION (4-COLUMN GRID)
      ======================================================== */}
      <section id="cafes" className="sec pb-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <div className="eyebrow text-[#D8350F]">Verified Counter Menus</div>
            <h2 className="h2 mt-1.5 text-[#1C1917]">
              Top cafes &amp; restaurants in {activeAreaName}
            </h2>
          </div>

          <div className="w-full sm:w-auto mt-1 sm:mt-0">
            <QuickFilterPills
              filters={[
                { id: 'All', label: 'All Cafes', active: restaurantFilter === 'All' },
                { id: 'Pure Veg', label: 'Pure Veg', icon: 'veg', active: restaurantFilter === 'Pure Veg' },
                { id: 'Rooftop', label: 'Rooftop', icon: 'trending', active: restaurantFilter === 'Rooftop' },
                { id: 'Late night', label: 'Late Night', icon: 'open', active: restaurantFilter === 'Late night' },
                { id: 'Budget', label: 'Under ₹400', icon: 'budget', active: restaurantFilter === 'Budget' },
              ]}
              onToggle={(id) => setRestaurantFilter(id as any)}
            />
          </div>
        </div>

        {loading && areaRestaurants.length === 0 ? (
          <div className="mt-6 flex overflow-x-auto gap-4 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-6 no-scrollbar">
            {[...Array(8)].map((_, i) => (
              <div
                key={i}
                className="w-[74vw] max-w-[300px] shrink-0 sm:w-auto sm:max-w-none h-72 rounded-[20px] bg-stone-200/60 animate-pulse border border-[#EAE5DD]"
              />
            ))}
          </div>
        ) : areaRestaurants.length > 0 ? (
          <div className="mt-6 flex overflow-x-auto snap-x snap-mandatory gap-4 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-6 no-scrollbar">
            {areaRestaurants.slice(0, 8).map((restaurant) => {
              const userDist = userCoords
                ? calculateDistanceKm(
                    userCoords.latitude,
                    userCoords.longitude,
                    restaurant.latitude,
                    restaurant.longitude
                  )
                : undefined;

              return (
                <div
                  key={restaurant.id}
                  className="w-[74vw] max-w-[300px] shrink-0 snap-start sm:w-auto sm:max-w-none"
                >
                  <RestaurantCard
                    restaurant={restaurant}
                    navigate={navigate}
                    userDistanceKm={userDist}
                    userCoords={userCoords}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-7 bg-white rounded-[20px] p-8 text-center border border-[#EAE5DD]">
            <p className="text-base font-bold text-[#1C1917]">
              {restaurantFilter === 'All'
                ? `No dining spots currently mapped in ${activeAreaName}`
                : `No ${restaurantFilter.toLowerCase()} dining spots found in ${activeAreaName}`}
            </p>
            <p className="text-xs text-[#6B6560] mt-1">
              Try switching to &quot;All&quot; to see all verified menus in this area.
            </p>
            <button
              type="button"
              onClick={() => setRestaurantFilter('All')}
              className="btn mt-4 bg-[#D8350F] text-white px-5 py-2 text-xs font-bold cursor-pointer"
            >
              Show all cafes in {activeAreaName}
            </button>
          </div>
        )}

        <div className="mt-9 text-center">
          <button
            type="button"
            onClick={() => navigate('/restaurants')}
            className="btn bg-[#1C1917] text-white hover:bg-stone-800 px-7 font-bold cursor-pointer"
          >
            <span>
              {locationRestaurants.length > 0 && !currentLocation.isAllDelhi
                ? `View all ${locationRestaurants.length} menus in ${activeAreaName}`
                : `Explore all ${restaurants.length || 770} verified cafes`}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* ========================================================
          4. CURATED NEIGHBORHOOD TRAILS (VISUAL DESTINATIONS)
      ======================================================== */}
      <section className="bg-white border-y border-[#EAE5DD] py-12 sm:py-16">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
            <div>
              <div className="eyebrow text-[#0F766E]">Neighborhood Guides</div>
              <h2 className="h2 mt-1.5 text-[#1C1917]">
                Iconic dining hubs in Delhi NCR
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/guides')}
              className="text-xs sm:text-sm font-semibold text-[#D8350F] hover:underline cursor-pointer flex items-center gap-1"
            >
              <span>Read food guides</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
            {FEATURED_NEIGHBORHOODS.map((hub) => (
              <button
                key={hub.id}
                type="button"
                onClick={() => handleSelectHub(hub.id)}
                className="lift group relative aspect-[4/3] rounded-[16px] sm:rounded-[20px] overflow-hidden bg-stone-900 border border-[#EAE5DD] text-left cursor-pointer"
              >
                <img
                  src={hub.image}
                  alt={hub.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                <div className="absolute bottom-2.5 inset-x-2.5 sm:bottom-4 sm:inset-x-4 text-white">
                  <div className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold text-stone-200 bg-black/50 backdrop-blur-md px-2 py-0.5 rounded-full mb-1.5">
                    <Train className="w-3 h-3 text-[#FF8A6B]" />
                    <span>{hub.metro}</span>
                  </div>
                  <h3 className="font-heading font-bold text-sm sm:text-lg leading-tight group-hover:text-[#FF8A6B] transition-colors">
                    {hub.name}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-stone-300 mt-0.5 line-clamp-1">
                    {hub.subtitle}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ========================================================
          5. POPULAR DISHES IN THIS LOCATION (UNIFIED 4-COL GRID)
      ======================================================== */}
      <section id="dishes" className="py-12 sm:py-16">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
            <div className="max-w-2xl">
              <div className="eyebrow text-[#D8350F]">Trending Bites</div>
              <h2 className="h2 mt-1.5 text-[#1C1917]">
                Popular dishes in {activeAreaName}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/dishes')}
              className="text-xs sm:text-sm font-semibold text-[#D8350F] hover:underline cursor-pointer flex items-center gap-1"
            >
              <span>Compare all dishes</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
            {activeLocationDishes.map(({ item, restaurant }) => (
              <FoodItemCard
                key={item.id}
                item={item}
                restaurant={restaurant}
                navigate={navigate}
                density="grid-compact"
              />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
