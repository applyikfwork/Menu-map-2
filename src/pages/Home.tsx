import React, { useState, useEffect, useMemo } from 'react';
import { 
  Search, 
  MapPin, 
  Crosshair, 
  Sparkles, 
  Utensils, 
  ArrowRight, 
  Check, 
  Clock, 
  Phone, 
  Flame, 
  Star, 
  ChevronRight, 
  ShieldCheck, 
  RotateCw, 
  HelpCircle, 
  Calendar, 
  Coffee,
  CheckCircle2,
  ExternalLink,
  Navigation,
  Compass,
  Bookmark,
  TrendingDown,
  Layers,
  Award,
  Zap,
  Filter,
  Percent,
  Train
} from 'lucide-react';
import { Restaurant, MenuItem } from '../types/database';
import { api, getMasterSeedData } from '../lib/supabase';
import { 
  getUserLocation, 
  calculateDistanceKm, 
  GeoCoordinates,
  getCachedUserCoordinates,
  saveCachedUserCoordinates,
  detectAreaContext,
  formatDistance,
  getRestaurantsForLocation
} from '../lib/location';
import { DelhiLocation, DELHI_LOCATIONS } from '../lib/delhiLocationsData';
import { 
  getDynamicMealContext,
  getRecommendedVenues,
  getRecommendedDishes,
  getLiveHeroTicket
} from '../lib/recommendations';
import { useLocationContext } from '../context/LocationContext';
import { RestaurantCard } from '../components/RestaurantCard';
import { MealCravingStories } from '../components/discovery/MealCravingStories';
import { QuickFilterPills, FilterOption } from '../components/discovery/QuickFilterPills';
import { useToast } from '../components/Toast';
import { toggleBookmark, isBookmarked } from '../lib/bookmarks';
import { getSmartDishImage } from '../lib/dishImageRegistry';

interface HomeProps {
  navigate: (path: string) => void;
}

export const Home: React.FC<HomeProps> = ({ navigate }) => {
  const { showToast } = useToast();

  // Search input & active states
  const [searchQuery, setSearchQuery] = useState('');

  // Database Data - Synchronously pre-hydrated with master seed data so there is 0ms empty state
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

  // Centralized Global Location from Navbar
  const { currentLocation, openLocationModal, isLocating } = useLocationContext();

  const userCoords: GeoCoordinates | null = useMemo(() => {
    if (currentLocation.latitude && currentLocation.longitude) {
      return {
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
      };
    }
    return null;
  }, [currentLocation]);

  // Filter tabs for restaurants
  const [restaurantFilter, setRestaurantFilter] = useState<'All' | 'Pure Veg' | 'Rooftop' | 'Late night' | 'Budget'>('All');

  // Real-time Meal context (Breakfast, Lunch, Evening, Dinner, Late Night)
  const mealContext = useMemo(() => getDynamicMealContext(), []);

  useEffect(() => {
    loadHomeData();
  }, []);

  const loadHomeData = async () => {
    try {
      const [restData, itemData] = await Promise.all([
        api.getRestaurants(true),
        api.getMenuItems(),
      ]);
      if (restData && restData.length > 0) {
        setRestaurants(restData);
      }
      if (itemData && itemData.length > 0) {
        setMenuItems(itemData.filter((i) => i.is_available));
      }
    } catch (e) {
      console.error('Error loading home data:', e);
    } finally {
      setLoading(false);
    }
  };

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

  const activeDelhiLocation: DelhiLocation = useMemo(() => {
    if (!currentLocation.isAllDelhi) {
      const found = DELHI_LOCATIONS.find(
        (loc) => loc.id === currentLocation.id || loc.name.toLowerCase() === currentLocation.name.toLowerCase()
      );
      if (found) return found;
    }
    if (userCoords) {
      const ctx = detectAreaContext(userCoords, restaurants);
      if (ctx.closestLocation) return ctx.closestLocation;
    }
    return DELHI_LOCATIONS[0];
  }, [currentLocation, userCoords, restaurants]);

  // Detected Area Context
  const detectedAreaContext = useMemo(() => {
    if (!userCoords) {
      const defaultLoc = activeDelhiLocation;
      return {
        areaName: activeAreaName,
        tagline: defaultLoc.tagline,
        headline: `Best Cafes & Verified Menus in ${activeAreaName}`,
        subheadline: 'Explore student-budget cafes, study tables with power outlets & Wi-Fi, and late-night addas.',
        distanceKm: 0,
        isDUCampus: /campus|hudson|kamla/i.test(activeAreaName),
        isHeritage: /chandni|purani|chawri/i.test(activeAreaName),
        isCentralDelhi: /connaught|cp|mandi/i.test(activeAreaName),
        isWestDelhi: /punjabi|rajouri|janakpuri/i.test(activeAreaName),
        isNorthWestDelhi: /pitampura|rohini|nsp/i.test(activeAreaName),
        isSouthDelhi: /hauz|gk|saket/i.test(activeAreaName),
        isEastDelhi: /laxmi|preet|anand/i.test(activeAreaName),
        nearestMetro: defaultLoc.metroStation,
        zone: defaultLoc.zone,
        closestLocation: defaultLoc,
      };
    }
    return detectAreaContext(userCoords, restaurants);
  }, [userCoords, restaurants, activeDelhiLocation, activeAreaName]);

  // 1. All restaurants dynamically scoped to the active universal location (or balanced All Delhi)
  const locationRestaurants = useMemo(() => {
    return getRestaurantsForLocation(restaurants, currentLocation, userCoords);
  }, [restaurants, currentLocation, userCoords]);

  // 2. Restaurants filtered by user tab filter (Pure Veg, Rooftop, Late night, Budget)
  const areaRestaurants = useMemo(() => {
    return locationRestaurants.filter((r) => {
      if (restaurantFilter === 'Pure Veg') {
        return r.dietary_options?.includes('Pure Veg');
      }
      if (restaurantFilter === 'Rooftop') {
        return r.facilities?.some((f) => /rooftop|outdoor|balcony/i.test(f));
      }
      if (restaurantFilter === 'Late night') {
        return r.best_for_tags?.some((t) => /late/i.test(t)) || r.meal_types?.includes('Late Night');
      }
      if (restaurantFilter === 'Budget') {
        return (r.average_cost_for_two || 500) <= 400;
      }
      return true;
    });
  }, [locationRestaurants, restaurantFilter]);

  // Dishes available in this active location / top cafes
  const activeLocationDishes = useMemo(() => {
    const topAreaRestIds = new Set(locationRestaurants.slice(0, 15).map((r) => r.id));
    const areaItems = menuItems.filter((i) => topAreaRestIds.has(i.restaurant_id));
    const pool = areaItems.length >= 3 ? areaItems : (locationRestaurants.length > 0 && areaItems.length > 0 ? areaItems : menuItems);

    const gradients = [
      'linear-gradient(135deg, #FF6B4A 0%, #D8350F 100%)',
      'linear-gradient(135deg, #0F766E 0%, #115E59 100%)',
      'linear-gradient(135deg, #F59E0B 0%, #B45309 100%)',
      'linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)',
    ];

    if (pool.length === 0) {
      return [
        {
          id: 'demo-1',
          name: 'Crispy Kurkure Paneer Momos',
          restaurant: 'Ricos Cafe & Bistro',
          restaurantSlug: 'ricos-cafe-bistro',
          area: activeAreaName,
          counterPrice: 169,
          appPrice: 260,
          savings: 'Save ₹91 (35%)',
          desc: 'Crunchy golden panko coating with spiced cottage cheese stuffing and fire-roasted garlic dip.',
          gradient: gradients[0],
          isVeg: true,
          imageUrl: getSmartDishImage('Crispy Kurkure Paneer Momos', 'Momos'),
        },
        {
          id: 'demo-2',
          name: 'Ferrero Rocher Monster Shake',
          restaurant: 'Big Yellow Door',
          restaurantSlug: 'big-yellow-door',
          area: activeAreaName,
          counterPrice: 219,
          appPrice: 320,
          savings: 'Save ₹101 (32%)',
          desc: 'Layered Nutella fudge, vanilla soft-serve, roasted hazelnuts and whole Ferrero Rocher chocolates.',
          gradient: gradients[1],
          isVeg: true,
          imageUrl: getSmartDishImage('Ferrero Rocher Monster Shake', 'Beverages'),
        },
        {
          id: 'demo-3',
          name: 'Cheesy Peri Peri Fries Platter',
          restaurant: 'Woodbox Cafe',
          restaurantSlug: 'woodbox-cafe',
          area: activeAreaName,
          counterPrice: 189,
          appPrice: 280,
          savings: 'Save ₹91 (32%)',
          desc: 'Double-fried crisp potato fingers tossed in African bird’s eye seasoning with bubbling melted cheddar.',
          gradient: gradients[2],
          isVeg: true,
          imageUrl: getSmartDishImage('Cheesy Peri Peri Fries Platter', 'Sides'),
        },
        {
          id: 'demo-4',
          name: 'Baked Pink Sauce Penne',
          restaurant: 'Hudson Cafe',
          restaurantSlug: 'hudson-cafe',
          area: activeAreaName,
          counterPrice: 249,
          appPrice: 360,
          savings: 'Save ₹111 (31%)',
          desc: 'Crushed Italian plum tomatoes, dairy cream, fresh basil baked under a thick golden mozzarella crust.',
          gradient: gradients[3],
          isVeg: true,
          imageUrl: getSmartDishImage('Baked Pink Sauce Penne', 'Pastas'),
        },
      ];
    }

    return pool.slice(0, 6).map((item, idx) => {
      const rest = restaurants.find((r) => r.id === item.restaurant_id);
      const appPrice = Math.round(item.price * 1.34 + 32);
      const savingsAmt = Math.max(20, appPrice - item.price);
      const savingsPct = Math.round((savingsAmt / appPrice) * 100);

      return {
        id: item.id,
        name: item.name,
        restaurant: rest?.name || 'Verified Cafe',
        restaurantSlug: rest?.slug || '',
        area: rest?.landmark || rest?.city || activeAreaName,
        counterPrice: item.price,
        appPrice,
        savings: `Save ₹${savingsAmt} (${savingsPct}%)`,
        desc: item.description || `Freshly prepared ${item.name} at verified in-store counter pricing.`,
        gradient: gradients[idx % gradients.length],
        isVeg: item.dietary_tags?.includes('Veg') ?? true,
        imageUrl: getSmartDishImage(item.name, undefined, item.image_url),
      };
    });
  }, [areaRestaurants, menuItems, restaurants, activeAreaName]);

  return (
    <div className="w-full bg-[#FAF8F5] text-[#1C1917] overflow-hidden selection:bg-[#FFE0D6] selection:text-[#9A2208]">
      {/* ========================================================
          1. CLEAN, MODERN DISCOVERY HERO
      ======================================================== */}
      <section className="relative bg-gradient-to-b from-[#F5EFEB] via-[#FAF8F5] to-[#FAF8F5] border-b border-[#E7E2DA] pt-8 sm:pt-12 pb-12 sm:pb-16">
        {/* Soft Organic Ambience Glows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-32 w-[650px] h-[650px] rounded-full bg-[radial-gradient(circle,rgba(255,90,54,0.10),transparent_65%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-32 top-1/2 -translate-y-1/2 w-[550px] h-[550px] rounded-full bg-[radial-gradient(circle,rgba(15,118,110,0.06),transparent_65%)]"
        />

        <div className="relative max-w-[1280px] mx-auto px-4 sm:px-8">
          <div className="max-w-3xl text-left">
            {/* Active Location Indicator Pill */}
            <button
              type="button"
              onClick={openLocationModal}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-[#E7E2DA] shadow-xs text-xs font-bold text-stone-700 hover:border-stone-400 transition-all cursor-pointer group"
              title="Click to change your neighborhood"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
              <span className="text-stone-500 font-medium">Exploring:</span>
              <span className="text-[#D8350F] font-black group-hover:underline">{activeAreaName}</span>
              <span className="text-[10px] text-stone-400 font-semibold bg-stone-100 px-1.5 py-0.5 rounded">Change ▾</span>
            </button>

            {/* Editorial Headline */}
            <h1 className="hd mt-4 text-3xl sm:text-5xl lg:text-6xl font-black text-[#1C1917] leading-[1.1] tracking-tight">
              Discover top cafes &amp; food in <span className="text-[#FF5A36]">{activeAreaName}</span>
            </h1>

            {/* Clean Subtitle */}
            <p className="mt-3 text-sm sm:text-base lg:text-lg text-[#57534E] leading-relaxed max-w-2xl font-normal">
              Find verified dine-in counter menus, compare popular dishes, and discover neighborhood dining spots near you.
            </p>

            {/* Universal Menu & Dish Search Card */}
            <div className="mt-6 bg-white rounded-3xl p-2.5 sm:p-3 shadow-xl border border-[#E7E2DA] max-w-2xl">
              <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1 flex items-center gap-3 px-4 min-h-[52px] rounded-2xl bg-[#FAF8F5] border border-transparent focus-within:border-[#FF5A36]/40 transition-colors">
                  <Search className="w-5 h-5 text-[#78716C] shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search cafes, momos, coffee, ${activeAreaName.split(/[\s,/]+/)[0]}…`}
                    className="flex-1 min-w-0 bg-transparent text-[#1C1917] placeholder:text-stone-400 text-sm sm:text-base outline-none font-medium"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="text-xs font-bold text-stone-400 hover:text-stone-700 px-1 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="btn bg-[#D8350F] hover:bg-[#FF5A36] text-white min-h-[52px] px-8 rounded-2xl font-extrabold text-sm sm:text-base shrink-0 w-full sm:w-auto cursor-pointer shadow-md transition-all active:scale-95"
                >
                  Find menus
                </button>
              </form>

              {/* Instant Tap Cravings Strip */}
              <div className="mt-2.5 pt-2 border-t border-[#E7E2DA]/70 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <span className="text-[10px] font-extrabold tracking-wider uppercase text-[#78716C] shrink-0 mr-1">
                  Try:
                </span>
                {[
                  { label: '🥟 Momos', query: 'Momos' },
                  { label: '🥤 Shakes', query: 'Shake' },
                  { label: '🫓 Chur Chur Naan', query: 'Naan' },
                  { label: '🍟 Loaded Fries', query: 'Fries' },
                  { label: '☕ Artisan Coffee', query: 'Coffee' },
                  { label: '🌿 Pure Veg', query: 'Veg' },
                  { label: '🌙 Late Night', query: 'Late Night' },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => {
                      setSearchQuery(chip.query);
                      navigate(`/search?q=${encodeURIComponent(chip.query)}`);
                    }}
                    className="text-xs px-2.5 py-1 rounded-xl bg-stone-100 hover:bg-orange-50 hover:text-[#D8350F] text-[#44403C] font-bold whitespace-nowrap transition-colors shrink-0 cursor-pointer"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================
          1.4. MEAL CRAVING STORIES (INSTANT TAP-TO-DISCOVER REEL)
      ======================================================== */}
      <section className="bg-white border-b border-[#E7E2DA] py-3.5 sm:py-5 px-4 sm:px-8">
        <div className="max-w-[1280px] mx-auto">
          <div className="flex items-center justify-between gap-3 mb-2 px-1">
            <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-[#78716C] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#FF5A36]" />
              <span>Explore Top Cravings</span>
            </span>
            <button 
              type="button" 
              className="text-[11px] font-bold text-[#D8350F] hover:underline cursor-pointer bg-transparent border-none p-0" 
              onClick={() => navigate('/search')}
            >
              View all &rarr;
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
          2. TOP VERIFIED CAFES IN THIS LOCATION
      ======================================================== */}
      <section id="cafes" className="sec pt-10 pb-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <div className="eyebrow text-[#D8350F]">Verified Counter Menus</div>
            <h2 className="h2 mt-2">
              Top cafes & restaurants in {activeAreaName}
            </h2>
            <p className="mt-1.5 text-sm text-[#78716C] font-semibold flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>Showing verified dining spots with 100% digital counter menus</span>
            </p>

            {currentLocation.isLiveGps && (
              <div className="mt-3 inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                <span className="flex h-2 w-2 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600"></span>
                </span>
                <span>Live Ground GPS: Near {currentLocation.name}</span>
                {currentLocation.accuracyMeters && (
                  <span className="text-[11px] text-emerald-700 font-semibold bg-white/90 px-2 py-0.5 rounded-full border border-emerald-100">
                    ±{currentLocation.accuracyMeters}m ground accuracy
                  </span>
                )}
                {currentLocation.nearestMetro && (
                  <span className="text-[11px] text-stone-600 font-semibold flex items-center gap-1">
                    <Train className="w-3 h-3 text-[#D8350F]" />
                    <span>
                      {typeof currentLocation.nearestMetro === 'string'
                        ? currentLocation.nearestMetro
                        : `${currentLocation.nearestMetro.name} (${currentLocation.nearestMetro.walkingMinutes}m walk)`}
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Quick Filter Pills (High-Contrast Touch Controls) */}
          <div className="w-full sm:w-auto mt-2 sm:mt-0">
            <QuickFilterPills
              filters={[
                { id: 'All', label: 'All Cafes', active: restaurantFilter === 'All' },
                { id: 'Pure Veg', label: 'Pure Veg', icon: 'veg', active: restaurantFilter === 'Pure Veg' },
                { id: 'Rooftop', label: 'Rooftop / Vibe', icon: 'trending', active: restaurantFilter === 'Rooftop' },
                { id: 'Late night', label: 'Late Night', icon: 'open', active: restaurantFilter === 'Late night' },
                { id: 'Budget', label: 'Under ₹400', icon: 'budget', active: restaurantFilter === 'Budget' },
              ]}
              onToggle={(id) => setRestaurantFilter(id as any)}
            />
          </div>
        </div>

        {/* Restaurant Cards Grid: 4 Cafes Per Line on Large Screen */}
        {loading && areaRestaurants.length === 0 ? (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[...Array(8)].map((_, i) => (
              <div
                key={i}
                className="h-80 rounded-3xl bg-stone-100 animate-pulse border border-[#E7E2DA]"
              />
            ))}
          </div>
        ) : areaRestaurants.length > 0 ? (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {areaRestaurants.slice(0, 8).map((restaurant) => {
              const userDist = userCoords
                ? calculateDistanceKm(userCoords.latitude, userCoords.longitude, restaurant.latitude, restaurant.longitude)
                : undefined;

              return (
                <RestaurantCard
                  key={restaurant.id}
                  restaurant={restaurant}
                  navigate={navigate}
                  userDistanceKm={userDist}
                  userCoords={userCoords}
                />
              );
            })}
          </div>
        ) : (
          <div className="mt-8 bg-stone-50 rounded-2xl p-8 text-center border border-[#E7E2DA]">
            <p className="text-base font-bold text-stone-700">
              {restaurantFilter === 'All'
                ? `No dining spots currently mapped in ${activeAreaName}`
                : `No ${restaurantFilter.toLowerCase()} dining spots found in ${activeAreaName}`}
            </p>
            <p className="text-xs text-stone-500 mt-1">Try switching to &quot;All&quot; to see all verified menus in this area.</p>
            <button
              type="button"
              onClick={() => setRestaurantFilter('All')}
              className="btn mt-4 bg-[#D8350F] text-white px-5 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              Show all cafes in {activeAreaName}
            </button>
          </div>
        )}

        <div className="mt-10 text-center">
          <button
            onClick={() => navigate('/restaurants')}
            className="btn bg-[#1C1917] text-white hover:bg-stone-800 min-h-[50px] px-8 rounded-full font-bold shadow-sm transition-all active:scale-95 cursor-pointer"
          >
            {locationRestaurants.length > 0 && !currentLocation.isAllDelhi
              ? `View all ${locationRestaurants.length} verified counter menus in ${activeAreaName} →`
              : `View all ${restaurants.length || 770} verified counter menus in Delhi NCR →`}
          </button>
        </div>
      </section>

      {/* ========================================================
          3. POPULAR DISHES IN THIS LOCATION
      ======================================================== */}
      <section id="dishes" className="sec bg-white py-16 border-y border-[#E7E2DA]">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div className="max-w-2xl">
            <div className="eyebrow text-[#0F766E]">Trending Bites</div>
            <h2 className="h2 mt-1 sm:mt-2">
              Popular dishes in {activeAreaName}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#78716C] font-medium">
              Top-rated local favorites with verified dine-in counter rates.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/dishes')}
            className="text-xs sm:text-sm font-bold text-[#D8350F] hover:underline cursor-pointer flex items-center gap-1"
          >
            <span>Explore all dishes</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {activeLocationDishes.slice(0, 8).map((dish) => (
            <div
              key={dish.id}
              onClick={() => {
                if (dish.restaurantSlug) {
                  navigate(`/${dish.restaurantSlug}`);
                } else {
                  navigate(`/search?q=${encodeURIComponent(dish.name)}`);
                }
              }}
              className="group bg-white rounded-3xl border border-[#E7E2DA] hover:border-[#FF5A36] p-4 sm:p-5 shadow-xs hover:shadow-lg transition-all cursor-pointer flex flex-col justify-between active:scale-[0.99]"
            >
              <div>
                <div className="aspect-[16/10] rounded-2xl overflow-hidden bg-stone-100 relative mb-3.5 border border-stone-200">
                  <img
                    src={dish.imageUrl}
                    alt={dish.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <span className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center shrink-0 ${
                      dish.isVeg ? 'border-emerald-700 bg-white' : 'border-rose-700 bg-white'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${dish.isVeg ? 'bg-emerald-700' : 'bg-rose-700'}`} />
                    </span>
                  </div>
                  <div className="absolute bottom-2.5 right-2.5 bg-black/75 backdrop-blur-md px-2.5 py-1 rounded-xl text-white text-xs font-black">
                    ₹{dish.counterPrice}
                  </div>
                </div>

                <h3 className="font-heading font-black text-base sm:text-lg text-[#1C1917] group-hover:text-[#D8350F] transition-colors line-clamp-1">
                  {dish.name}
                </h3>
                <p className="text-xs text-stone-500 mt-1 line-clamp-1 flex items-center gap-1">
                  <span>at</span>
                  <strong className="text-stone-700 font-bold">{dish.restaurant}</strong>
                  <span>·</span>
                  <span>{dish.area}</span>
                </p>
                {dish.desc && (
                  <p className="text-xs text-stone-600 mt-2 line-clamp-2 leading-relaxed">
                    {dish.desc}
                  </p>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between">
                <span className="text-[11px] font-extrabold text-[#0F766E] bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/60">
                  Verified In-Store
                </span>
                <span className="text-xs font-bold text-[#D8350F] flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                  View Menu <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ========================================================
          4. CLEAN EXPLORE FOOTER CALLOUT
      ======================================================== */}
      <section className="sec py-12">
        <div className="bg-stone-100 rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6 border border-[#E7E2DA]">
          <div className="space-y-1 text-center md:text-left">
            <h3 className="font-heading font-black text-xl text-[#1C1917]">
              Can't decide what to eat today?
            </h3>
            <p className="text-xs sm:text-sm text-stone-600">
              Browse our curated food decision guides or explore all {restaurants.length || 770}+ verified dining spots across Delhi NCR.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/guides')}
              className="btn bg-white hover:bg-stone-50 text-stone-900 border border-stone-300 min-h-[46px] px-5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
            >
              Food Decision Guides
            </button>
            <button
              type="button"
              onClick={() => navigate('/restaurants')}
              className="btn bg-[#D8350F] hover:bg-[#b02b0c] text-white min-h-[46px] px-6 rounded-xl text-xs sm:text-sm font-bold cursor-pointer shadow-sm"
            >
              Explore All Cafes &rarr;
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
