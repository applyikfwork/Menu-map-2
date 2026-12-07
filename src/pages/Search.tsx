import React, { useState, useEffect, useMemo } from 'react';
import { 
  Search as SearchIcon, 
  SlidersHorizontal, 
  X, 
  LayoutGrid, 
  List, 
  Star, 
  Sparkles, 
  Compass, 
  Utensils, 
  MapPin,
  Check,
  Bookmark,
  Heart,
  Dices
} from 'lucide-react';
import { Restaurant, MenuItem, PriceRange, DietaryOption, MealType } from '../types/database';
import { api } from '../lib/supabase';
import { getUserLocation, calculateDistanceKm, GeoCoordinates } from '../lib/location';
import { useLocationContext } from '../context/LocationContext';
import { RestaurantCard } from '../components/RestaurantCard';
import { FoodItemCard } from '../components/FoodItemCard';
import { RestaurantCardSkeleton } from '../components/Skeleton';
import { QuickFilterPills } from '../components/discovery/QuickFilterPills';
import { getBookmarks, BookmarkStore } from '../lib/bookmarks';
import { updatePageSeo } from '../lib/seo';

interface SearchProps {
  navigate: (path: string) => void;
  initialQuery?: string;
  initialCuisine?: string;
  initialTab?: 'all' | 'restaurants' | 'dishes' | 'saved';
}

type TabMode = 'all' | 'restaurants' | 'dishes' | 'saved';
type SortOption = 'relevance' | 'rating' | 'distance' | 'price_low' | 'price_high' | 'newest';

export const Search: React.FC<SearchProps> = ({ 
  navigate, 
  initialQuery = '', 
  initialCuisine = '',
  initialTab
}) => {
  // Read query params from URL if present
  const urlTab = typeof window !== 'undefined' 
    ? (new URLSearchParams(window.location.search).get('tab') as TabMode | null)
    : null;

  const CURATED_SEARCH_IDEAS = [
    'Momos in Majnu Ka Tila',
    'Artisan Cold Brew',
    'Butter Chicken in Old Delhi',
    'Chur Chur Naan',
    'Rooftop Cafes in Hudson Lane',
    'Late Night Shakes in Satya Niketan',
    'Woodfired Sourdough Pizza',
    'Authentic South Indian Dosa',
    'Pocket Friendly Thali',
    'Korean Fried Chicken & Boba',
    'Specialty Pour Over Coffee',
    'Soya Chaap Roll',
    'Belgian Waffles & Sundaes',
    'Loaded Fries in North Campus',
    'Connaught Place Heritage Cafes',
    'Dimsums & Bao',
    'Craft Burgers & Shakes',
    'Amritsari Kulcha with Chole'
  ];

  const [query, setQuery] = useState(initialQuery);
  const [tabMode, setTabMode] = useState<TabMode>(initialTab || urlTab || 'all');
  const [visibleRestLimit, setVisibleRestLimit] = useState(24);
  const [visibleDishLimit, setVisibleDishLimit] = useState(24);
  const [savedSubTab, setSavedSubTab] = useState<'all' | 'places' | 'dishes'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'list' : 'grid'
  );
  const [showFiltersDrawer, setShowFiltersDrawer] = useState(false);

  // Dynamic Randomly Suggested Search Keywords
  const [suggestedKeywords, setSuggestedKeywords] = useState<string[]>(() => {
    const shuffled = [...CURATED_SEARCH_IDEAS].sort(() => 0.5 - Math.random());
    return shuffled.slice(0, 6);
  });
  const [isShufflingKeywords, setIsShufflingKeywords] = useState(false);

  const handleShuffleKeywords = () => {
    setIsShufflingKeywords(true);
    setTimeout(() => {
      const shuffled = [...CURATED_SEARCH_IDEAS].sort(() => 0.5 - Math.random());
      setSuggestedKeywords(shuffled.slice(0, 6));
      setIsShufflingKeywords(false);
    }, 300);
  };

  // Bookmarks State for Saved tab integration
  const [bookmarks, setBookmarks] = useState<BookmarkStore>(() => getBookmarks());

  useEffect(() => {
    const updateBookmarks = () => {
      setBookmarks(getBookmarks());
    };
    window.addEventListener('menumap_bookmarks_updated', updateBookmarks);
    return () => window.removeEventListener('menumap_bookmarks_updated', updateBookmarks);
  }, []);

  // Data
  const [loading, setLoading] = useState(true);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const { currentLocation, detectLiveGps } = useLocationContext();

  const userCoords: GeoCoordinates | null = useMemo(() => {
    if (currentLocation.latitude && currentLocation.longitude) {
      return {
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
      };
    }
    return null;
  }, [currentLocation]);

  // Filters State
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>(
    initialCuisine ? [initialCuisine] : []
  );
  const [selectedMealTypes, setSelectedMealTypes] = useState<MealType[]>([]);
  const [selectedPriceRanges, setSelectedPriceRanges] = useState<PriceRange[]>([]);
  const [minRating, setMinRating] = useState<number>(0);
  const [selectedDietary, setSelectedDietary] = useState<DietaryOption[]>([]);
  const [selectedFacilities, setSelectedFacilities] = useState<string[]>([]);
  const [onlyOpenNow, setOnlyOpenNow] = useState(false);
  const [onlyDelivery, setOnlyDelivery] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('relevance');

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setSelectedCuisines(initialCuisine ? [initialCuisine] : []);
  }, [initialCuisine]);

  useEffect(() => {
    const urlT = new URLSearchParams(window.location.search).get('tab') as TabMode | null;
    if (initialTab) setTabMode(initialTab);
    else if (urlT) setTabMode(urlT);
  }, [initialTab]);

  useEffect(() => {
    setVisibleRestLimit(24);
    setVisibleDishLimit(24);
  }, [query, tabMode, selectedCuisines.length, selectedPriceRanges.length, minRating, onlyOpenNow]);

  useEffect(() => {
    updatePageSeo({
      title: query ? `Search "${query}" | Menu Maps Delhi NCR` : 'Search Cafes, Dishes & Real Menus | Menu Maps',
      description: 'Search across 770+ verified Delhi NCR cafes and 6,795+ counter menu dishes with 0% delivery app markup.',
      canonicalUrl: 'https://menumaps.in/search',
      ogType: 'website',
    });
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [restData, itemData] = await Promise.all([
        api.getRestaurants(true),
        api.getMenuItems(),
      ]);
      setRestaurants(restData);
      setMenuItems(itemData.filter((i) => i.is_available));
    } finally {
      setLoading(false);
    }
  };

  const savedRestaurants = useMemo(() => {
    return restaurants.filter((r) => bookmarks.restaurants.includes(r.id));
  }, [restaurants, bookmarks]);

  const savedItems = useMemo(() => {
    return menuItems.filter((i) => bookmarks.dishes.includes(i.id));
  }, [menuItems, bookmarks]);

  const savedCount = savedRestaurants.length + savedItems.length + bookmarks.collections.length;

  // Derive unique lists for filter options
  const allCuisines = useMemo(() => {
    const set = new Set<string>();
    restaurants.forEach((r) => r.cuisine_types?.forEach((c) => set.add(c)));
    return Array.from(set);
  }, [restaurants]);

  const allFacilities = useMemo(() => {
    const set = new Set<string>();
    restaurants.forEach((r) => r.facilities?.forEach((f) => set.add(f)));
    return Array.from(set);
  }, [restaurants]);

  // Log analytics debounced
  useEffect(() => {
    const timeout = setTimeout(() => {
      if (query.trim()) {
        api.logSearchAnalytic(query, filteredRestaurants.length + filteredItems.length, {
          cuisines: selectedCuisines,
          sortBy,
        });
      }
    }, 1500);
    return () => clearTimeout(timeout);
  }, [query, selectedCuisines, sortBy]);

  // Upgraded Multi-factor Restaurant Search (Name, Cuisine, Locality, Landmark, Metro, Signature Dishes)
  const filteredRestaurants = useMemo(() => {
    const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);

    return restaurants.filter((r) => {
      // Query match across multiple metadata points
      if (tokens.length > 0) {
        const rText = `${r.name} ${r.city || ''} ${r.address_line1 || ''} ${r.landmark || ''} ${r.metro_station || ''} ${(r.cuisine_types || []).join(' ')} ${(r.known_for_dishes || []).join(' ')} ${r.short_description || ''}`.toLowerCase();
        const allMatch = tokens.every((token) => rText.includes(token));
        if (!allMatch) return false;
      }

      // Cuisines
      if (selectedCuisines.length > 0) {
        const hasCuisine = selectedCuisines.some((c) => r.cuisine_types?.includes(c));
        if (!hasCuisine) return false;
      }

      // Meal Types
      if (selectedMealTypes.length > 0) {
        const hasMeal = selectedMealTypes.some((m) => r.meal_types?.includes(m));
        if (!hasMeal) return false;
      }

      // Price Range
      if (selectedPriceRanges.length > 0 && !selectedPriceRanges.includes(r.price_range)) {
        return false;
      }

      // Rating
      if (minRating > 0 && r.rating_avg < minRating) {
        return false;
      }

      // Dietary Options
      if (selectedDietary.length > 0) {
        const hasDietary = selectedDietary.some((d) => r.dietary_options?.includes(d));
        if (!hasDietary) return false;
      }

      // Facilities
      if (selectedFacilities.length > 0) {
        const hasAllFacilities = selectedFacilities.every((f) => r.facilities?.includes(f));
        if (!hasAllFacilities) return false;
      }

      // Open now
      if (onlyOpenNow && (!r.is_open || r.is_temporarily_closed)) {
        return false;
      }

      // Delivery
      if (onlyDelivery && !r.delivery_available) {
        return false;
      }

      return true;
    });
  }, [
    restaurants,
    query,
    selectedCuisines,
    selectedMealTypes,
    selectedPriceRanges,
    minRating,
    selectedDietary,
    selectedFacilities,
    onlyOpenNow,
    onlyDelivery,
  ]);

  // Sort Restaurants
  const sortedRestaurants = useMemo(() => {
    const list = [...filteredRestaurants];
    if (sortBy === 'rating') {
      return list.sort((a, b) => b.rating_avg - a.rating_avg);
    }
    if (sortBy === 'distance' && userCoords) {
      return list.sort((a, b) => {
        const distA = calculateDistanceKm(userCoords.latitude, userCoords.longitude, a.latitude, a.longitude);
        const distB = calculateDistanceKm(userCoords.latitude, userCoords.longitude, b.latitude, b.longitude);
        return distA - distB;
      });
    }
    if (sortBy === 'price_low') {
      return list.sort((a, b) => a.average_cost_for_two - b.average_cost_for_two);
    }
    if (sortBy === 'price_high') {
      return list.sort((a, b) => b.average_cost_for_two - a.average_cost_for_two);
    }
    if (sortBy === 'newest') {
      return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }
    // relevance: featured first, then rating
    return list.sort((a, b) => (b.is_featured ? 1 : 0) - (a.is_featured ? 1 : 0) || b.rating_avg - a.rating_avg);
  }, [filteredRestaurants, sortBy, userCoords]);

  // Restaurant Name Map for smart dish search
  const restaurantNameMap = useMemo(() => {
    const map = new Map<string, string>();
    restaurants.forEach((r) => map.set(r.id, r.name.toLowerCase()));
    return map;
  }, [restaurants]);

  // Upgraded Multi-factor Menu Items Search (Dish Name, Description, Category, Restaurant Name)
  const filteredItems = useMemo(() => {
    const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);

    return menuItems.filter((item) => {
      if (tokens.length > 0) {
        const restName = restaurantNameMap.get(item.restaurant_id) || '';
        const itemText = `${item.name} ${item.description || ''} ${(item.dietary_tags || []).join(' ')} ${restName}`.toLowerCase();
        const allMatch = tokens.every((token) => itemText.includes(token));
        if (!allMatch) return false;
      }
      return true;
    });
  }, [menuItems, query, restaurantNameMap]);

  const handleTriggerNearMe = async () => {
    try {
      if (currentLocation.isAllDelhi || !userCoords) {
        await detectLiveGps();
      }
      setSortBy('distance');
      setTabMode('restaurants');
    } catch {
      // ignore
    }
  };

  const clearAllFilters = () => {
    setSelectedCuisines([]);
    setSelectedMealTypes([]);
    setSelectedPriceRanges([]);
    setMinRating(0);
    setSelectedDietary([]);
    setSelectedFacilities([]);
    setOnlyOpenNow(false);
    setOnlyDelivery(false);
  };

  const hasActiveFilters =
    selectedCuisines.length > 0 ||
    selectedMealTypes.length > 0 ||
    selectedPriceRanges.length > 0 ||
    minRating > 0 ||
    selectedDietary.length > 0 ||
    selectedFacilities.length > 0 ||
    onlyOpenNow ||
    onlyDelivery;

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedCuisines.length > 0) count += selectedCuisines.length;
    if (selectedMealTypes.length > 0) count += selectedMealTypes.length;
    if (selectedPriceRanges.length > 0) count += selectedPriceRanges.length;
    if (minRating > 0) count++;
    if (selectedDietary.length > 0) count += selectedDietary.length;
    if (selectedFacilities.length > 0) count += selectedFacilities.length;
    if (onlyOpenNow) count++;
    if (onlyDelivery) count++;
    return count;
  }, [
    selectedCuisines,
    selectedMealTypes,
    selectedPriceRanges,
    minRating,
    selectedDietary,
    selectedFacilities,
    onlyOpenNow,
    onlyDelivery,
  ]);

  const renderFilterContent = () => (
    <>
      {/* Quick Toggles */}
      <div className="space-y-2.5">
        <label className="flex items-center justify-between cursor-pointer text-xs font-semibold text-stone-700 py-1">
          <span>Open Right Now</span>
          <input
            type="checkbox"
            checked={onlyOpenNow}
            onChange={(e) => setOnlyOpenNow(e.target.checked)}
            className="w-4 h-4 text-[#FF5A36] rounded-md focus:ring-[#FF5A36] accent-[#FF5A36]"
          />
        </label>
        <label className="flex items-center justify-between cursor-pointer text-xs font-semibold text-stone-700 py-1">
          <span>Delivery Available</span>
          <input
            type="checkbox"
            checked={onlyDelivery}
            onChange={(e) => setOnlyDelivery(e.target.checked)}
            className="w-4 h-4 text-[#FF5A36] rounded-md focus:ring-[#FF5A36] accent-[#FF5A36]"
          />
        </label>
      </div>

      {/* Rating Filter */}
      <div className="space-y-2.5 pt-4 border-t border-stone-100">
        <h4 className="text-xs font-extrabold text-stone-500 uppercase tracking-wider">
          Minimum Rating
        </h4>
        <div className="flex items-center gap-2">
          {[0, 3.5, 4.0, 4.5].map((val) => (
            <button
              key={val}
              onClick={() => setMinRating(val)}
              className={`flex-1 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                minRating === val
                  ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                  : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-[#E7E2DA]'
              }`}
            >
              {val === 0 ? 'Any' : `${val}+ ★`}
            </button>
          ))}
        </div>
      </div>

      {/* Price Range */}
      <div className="space-y-2.5 pt-4 border-t border-stone-100">
        <h4 className="text-xs font-extrabold text-stone-500 uppercase tracking-wider">
          Price Range
        </h4>
        <div className="flex gap-2">
          {(['₹', '₹₹', '₹₹₹'] as PriceRange[]).map((p) => {
            const active = selectedPriceRanges.includes(p);
            return (
              <button
                key={p}
                onClick={() => {
                  setSelectedPriceRanges((prev) =>
                    active ? prev.filter((item) => item !== p) : [...prev, p]
                  );
                }}
                className={`flex-1 py-1.5 rounded-xl text-xs font-extrabold border transition-all ${
                  active
                    ? 'bg-[#14110F] text-white border-[#14110F]'
                    : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-[#E7E2DA]'
                }`}
              >
                {p}
              </button>
            );
          })}
        </div>
      </div>

      {/* Cuisines multi-select */}
      {allCuisines.length > 0 && (
        <div className="space-y-2.5 pt-4 border-t border-stone-100">
          <h4 className="text-xs font-extrabold text-stone-500 uppercase tracking-wider">
            Cuisine Types
          </h4>
          <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
            {allCuisines.map((cuisine) => {
              const checked = selectedCuisines.includes(cuisine);
              return (
                <label
                  key={cuisine}
                  className="flex items-center gap-2 text-xs font-medium text-stone-700 hover:text-stone-950 cursor-pointer py-1"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => {
                      setSelectedCuisines((prev) =>
                        checked ? prev.filter((c) => c !== cuisine) : [...prev, cuisine]
                      );
                    }}
                    className="w-3.5 h-3.5 text-[#FF5A36] rounded-sm accent-[#FF5A36]"
                  />
                  <span>{cuisine}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* Dietary options */}
      <div className="space-y-2.5 pt-4 border-t border-stone-100">
        <h4 className="text-xs font-extrabold text-stone-500 uppercase tracking-wider">
          Dietary Options
        </h4>
        {(['Pure Veg', 'Vegan Options', 'Gluten-Free Options'] as DietaryOption[]).map((diet) => {
          const checked = selectedDietary.includes(diet);
          return (
            <label
              key={diet}
              className="flex items-center gap-2 text-xs font-medium text-stone-700 hover:text-stone-950 cursor-pointer py-1"
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => {
                  setSelectedDietary((prev) =>
                    checked ? prev.filter((d) => d !== diet) : [...prev, diet]
                  );
                }}
                className="w-3.5 h-3.5 text-[#FF5A36] rounded-sm accent-[#FF5A36]"
              />
              <span>{diet}</span>
            </label>
          );
        })}
      </div>

      {/* Facilities */}
      {allFacilities.length > 0 && (
        <div className="space-y-2.5 pt-4 border-t border-stone-100">
          <h4 className="text-xs font-extrabold text-stone-500 uppercase tracking-wider">
            Facilities & Vibes
          </h4>
          <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
            {allFacilities.map((fac) => {
              const checked = selectedFacilities.includes(fac);
              return (
                <label
                  key={fac}
                  className="flex items-center gap-2 text-xs font-medium text-stone-700 hover:text-stone-950 cursor-pointer py-1"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => {
                      setSelectedFacilities((prev) =>
                        checked ? prev.filter((f) => f !== fac) : [...prev, fac]
                      );
                    }}
                    className="w-3.5 h-3.5 text-[#FF5A36] rounded-sm accent-[#FF5A36]"
                  />
                  <span>{fac}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-5">
      
      {/* 1. Tier 1: Unified Search Command Bar */}
      <div className="bg-white rounded-[20px] p-2.5 sm:p-3 border border-[#EAE5DD] shadow-2xs flex flex-col md:flex-row items-center gap-2.5">
        <div className="flex-1 flex items-center gap-3 px-3 w-full">
          <SearchIcon className="w-4 h-4 text-[#78716C] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search cafes, dishes, hubs (e.g. Hudson Lane, Momos, Cold Coffee)..."
            className="w-full bg-transparent text-[#1C1917] placeholder-stone-400 text-sm sm:text-[15px] font-medium outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 hover:bg-stone-100 rounded-full text-stone-400 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Action Buttons: Tab Switcher + Filters Trigger */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between w-full md:w-auto gap-2 border-t md:border-t-0 pt-2 md:pt-0 border-stone-100">
          {/* Segmented Tab Selector */}
          <div className="flex items-center bg-[#FAF8F5] border border-[#EAE5DD] p-1 rounded-[14px] text-xs font-semibold text-[#57534E] overflow-x-auto no-scrollbar whitespace-nowrap max-w-full">
            <button
              type="button"
              onClick={() => setTabMode('all')}
              className={`px-3 py-1.5 rounded-[10px] transition-all cursor-pointer min-h-[32px] shrink-0 price-num ${
                tabMode === 'all' ? 'bg-[#1C1917] text-white shadow-2xs' : 'hover:text-[#1C1917]'
              }`}
            >
              All ({filteredRestaurants.length + filteredItems.length})
            </button>
            <button
              type="button"
              onClick={() => setTabMode('restaurants')}
              className={`px-3 py-1.5 rounded-[10px] transition-all cursor-pointer min-h-[32px] shrink-0 price-num ${
                tabMode === 'restaurants' ? 'bg-[#1C1917] text-white shadow-2xs' : 'hover:text-[#1C1917]'
              }`}
            >
              Places ({filteredRestaurants.length})
            </button>
            <button
              type="button"
              onClick={() => setTabMode('dishes')}
              className={`px-3 py-1.5 rounded-[10px] transition-all cursor-pointer min-h-[32px] shrink-0 price-num ${
                tabMode === 'dishes' ? 'bg-[#1C1917] text-white shadow-2xs' : 'hover:text-[#1C1917]'
              }`}
            >
              Dishes ({filteredItems.length})
            </button>
            <button
              type="button"
              onClick={() => setTabMode('saved')}
              className={`px-3 py-1.5 rounded-[10px] transition-all cursor-pointer min-h-[32px] shrink-0 flex items-center gap-1.5 price-num ${
                tabMode === 'saved' ? 'bg-[#D8350F] text-white shadow-2xs' : 'hover:text-[#D8350F]'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${tabMode === 'saved' ? 'fill-white' : 'text-[#D8350F]'}`} />
              <span>Saved</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                tabMode === 'saved' ? 'bg-white/20 text-white' : 'bg-orange-100 text-[#D8350F]'
              }`}>
                {savedCount}
              </span>
            </button>
          </div>

          {/* Adjacent Filter Button */}
          <button
            type="button"
            onClick={() => setShowFiltersDrawer(true)}
            className={`flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-[14px] text-xs font-semibold border transition-all cursor-pointer shadow-2xs active:scale-95 shrink-0 ${
              hasActiveFilters
                ? 'bg-[#D8350F] text-white border-[#D8350F]'
                : 'bg-[#FAF8F5] hover:bg-stone-100 text-stone-800 border-[#EAE5DD]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filters</span>
            {hasActiveFilters && (
              <span className="w-5 h-5 rounded-full bg-white text-[#D8350F] text-[10px] font-bold flex items-center justify-center price-num">
                {activeFiltersCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* 2. Tier 2: Dynamic Discovery Suggestions + Essential Quick Filters */}
      <div className="space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-[#EAE5DD] rounded-[16px] p-2.5 sm:px-3.5 shadow-2xs">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 flex-1">
            <span className="text-[11px] font-bold text-[#6B6560] uppercase tracking-wider shrink-0 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-[#D8350F]" />
              <span>Ideas:</span>
            </span>
            {suggestedKeywords.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() => setQuery(kw)}
                className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all shrink-0 cursor-pointer ${
                  query.toLowerCase() === kw.toLowerCase()
                    ? 'bg-[#1C1917] text-white border-[#1C1917]'
                    : 'bg-[#FAF8F5] text-stone-700 border-[#EAE5DD] hover:bg-orange-50 hover:border-[#D8350F]/40 hover:text-[#D8350F]'
                }`}
              >
                {kw}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleShuffleKeywords}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF8F5] hover:bg-stone-200/70 border border-[#EAE5DD] text-stone-700 text-xs font-semibold cursor-pointer transition-colors active:scale-95 self-end sm:self-auto"
            title="Shuffle new search ideas"
          >
            <Dices className={`w-3.5 h-3.5 text-[#D8350F] ${isShufflingKeywords ? 'animate-spin' : ''}`} />
            <span>Shuffle Ideas</span>
          </button>
        </div>

        <QuickFilterPills
          filters={[
            { id: 'near_me', label: 'Near Me (GPS)', icon: 'near', active: sortBy === 'distance' },
            { id: 'pure_veg', label: 'Pure Veg', icon: 'veg', active: selectedDietary.includes('Pure Veg') },
            { id: 'budget', label: 'Under ₹200', icon: 'budget', active: selectedPriceRanges.includes('₹') },
            { id: 'rating_4', label: '4.0+ Rated', icon: 'rating', active: minRating >= 4.0 },
            { id: 'open_now', label: 'Open Now', icon: 'open', active: onlyOpenNow },
          ]}
          onToggle={(id) => {
            if (id === 'near_me') {
              handleTriggerNearMe();
            } else if (id === 'pure_veg') {
              setSelectedDietary((prev) =>
                prev.includes('Pure Veg') ? prev.filter((d) => d !== 'Pure Veg') : [...prev, 'Pure Veg']
              );
            } else if (id === 'budget') {
              setSelectedPriceRanges((prev) =>
                prev.includes('₹') ? prev.filter((p) => p !== '₹') : [...prev, '₹']
              );
            } else if (id === 'rating_4') {
              setMinRating((prev) => (prev >= 4.0 ? 0 : 4.0));
            } else if (id === 'open_now') {
              setOnlyOpenNow((prev) => !prev);
            }
          }}
        />
      </div>

      {/* 4. Slide-Out Filter Drawer Modal (Both Desktop & Mobile) */}
      {showFiltersDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/50 backdrop-blur-xs animate-fade-in">
          <div className="w-full max-w-md h-full bg-white shadow-2xl flex flex-col justify-between overflow-hidden">
            {/* Drawer Header */}
            <div className="flex items-center justify-between p-5 border-b border-[#E7E2DA] bg-[#FAF8F5]">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-5 h-5 text-[#FF5A36]" />
                <h3 className="font-heading font-black text-lg text-[#1C1917]">Filters</h3>
                {hasActiveFilters && (
                  <span className="px-2 py-0.5 rounded-full bg-[#FF5A36] text-white text-[11px] font-black">
                    {activeFiltersCount}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="text-xs font-bold text-[#FF5A36] hover:underline cursor-pointer"
                  >
                    Reset all
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowFiltersDrawer(false)}
                  className="w-8 h-8 rounded-full bg-stone-200 hover:bg-stone-300 text-stone-700 flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Close filters"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Filter Controls */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {renderFilterContent()}
            </div>

            {/* Drawer Footer */}
            <div
              className="p-4 border-t border-[#E7E2DA] bg-[#FAF8F5] sticky bottom-0 shadow-lg"
              style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
            >
              <button
                type="button"
                onClick={() => setShowFiltersDrawer(false)}
                className="w-full py-3.5 bg-[#1C1917] hover:bg-black text-white font-black text-sm rounded-2xl shadow-md transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Show {filteredRestaurants.length + filteredItems.length} Results</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Full-Width Main Results Area */}
      <main className="w-full space-y-6">
        
        {/* Controls Bar: Sort + Grid/List Toggle */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-stone-200/80 shadow-2xs">
            <span className="text-xs font-semibold text-slate-500">
              Showing{' '}
              <strong className="text-slate-800">
                {tabMode === 'saved'
                  ? savedCount
                  : tabMode === 'dishes'
                  ? filteredItems.length
                  : tabMode === 'restaurants'
                  ? sortedRestaurants.length
                  : sortedRestaurants.length + filteredItems.length}
              </strong>{' '}
              results
            </span>

            <div className="flex items-center gap-3">
              {/* Sort By Dropdown */}
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400 font-medium">Sort by:</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="bg-stone-50 border border-stone-200 rounded-xl px-2.5 py-1.5 font-bold text-slate-700 focus:outline-hidden"
                >
                  <option value="relevance">Relevance</option>
                  <option value="rating">Rating: High to Low</option>
                  {userCoords && <option value="distance">Distance</option>}
                  <option value="price_low">Price: Low to High</option>
                  <option value="price_high">Price: High to Low</option>
                  <option value="newest">Newest</option>
                </select>
              </div>

              {/* Grid / List View Toggle */}
              <div className="flex items-center bg-stone-100 p-1 rounded-xl text-slate-500">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-lg cursor-pointer ${viewMode === 'grid' ? 'bg-white text-slate-900 shadow-2xs' : ''}`}
                  title="Grid view"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 rounded-lg cursor-pointer ${viewMode === 'list' ? 'bg-white text-slate-900 shadow-2xs' : ''}`}
                  title="List view"
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Results Loading Skeleton */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <RestaurantCardSkeleton key={n} />
              ))}
            </div>
          ) : (
            <div className="space-y-10">
              
              {/* 1. Restaurants Section */}
              {(tabMode === 'all' || tabMode === 'restaurants') && (
                <div className="space-y-4">
                  {tabMode === 'all' && sortedRestaurants.length > 0 && (
                    <div className="flex items-center gap-2 text-xs font-extrabold text-slate-400 uppercase tracking-wider">
                      <Compass className="w-4 h-4 text-orange-500" />
                      <span>Restaurants & Cafes ({sortedRestaurants.length})</span>
                    </div>
                  )}

                  {sortedRestaurants.length > 0 ? (
                    <div
                      className={
                        viewMode === 'grid'
                          ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6'
                          : 'grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4'
                      }
                    >
                      {sortedRestaurants.slice(0, visibleRestLimit).map((restaurant) => (
                        <RestaurantCard
                          key={restaurant.id}
                          restaurant={restaurant}
                          navigate={navigate}
                          layout={viewMode === 'list' ? 'horizontal' : 'vertical'}
                          userDistanceKm={
                            userCoords
                              ? calculateDistanceKm(
                                  userCoords.latitude,
                                  userCoords.longitude,
                                  restaurant.latitude,
                                  restaurant.longitude
                                )
                              : undefined
                          }
                          userCoords={userCoords}
                        />
                      ))}
                    </div>
                  ) : tabMode === 'restaurants' ? (
                    <div className="bg-stone-50 border border-stone-200/80 rounded-3xl p-10 text-center space-y-3">
                      <Compass className="w-10 h-10 text-stone-400 mx-auto" />
                      <h3 className="font-heading font-bold text-base text-slate-800">
                        No restaurants matched your filters
                      </h3>
                      <p className="text-xs text-slate-500">
                        Try clearing some filters or searching for a different keyword.
                      </p>
                      {hasActiveFilters && (
                        <button
                          onClick={clearAllFilters}
                          className="px-4 py-2 bg-[#FF5A36]/10 text-[#FF5A36] font-bold rounded-xl text-xs hover:bg-[#FF5A36]/20 transition-colors"
                        >
                          Clear Filters
                        </button>
                      )}
                    </div>
                  ) : null}

                  {sortedRestaurants.length > visibleRestLimit && (
                    <div className="pt-2 text-center">
                      <button
                        type="button"
                        onClick={() => setVisibleRestLimit((n) => n + 24)}
                        className="px-6 py-2.5 rounded-full bg-white hover:bg-stone-100 border border-[#E7E2DA] text-xs font-extrabold text-[#1C1917] shadow-2xs transition-colors cursor-pointer"
                      >
                        Show More Cafes ({sortedRestaurants.length - visibleRestLimit} remaining)
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* 2. Menu Items (Dishes) Section */}
              {(tabMode === 'all' || tabMode === 'dishes') && (
                <div className="space-y-4">
                  {tabMode === 'all' && filteredItems.length > 0 && (
                    <div className="flex items-center gap-2 text-xs font-extrabold text-slate-400 uppercase tracking-wider pt-4 border-t border-stone-200">
                      <Utensils className="w-4 h-4 text-teal-500" />
                      <span>Dishes & Menu Items ({filteredItems.length})</span>
                    </div>
                  )}

                  {filteredItems.length > 0 ? (
                    <div
                      className={
                        viewMode === 'list'
                          ? 'grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4'
                          : 'grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6'
                      }
                    >
                      {filteredItems.slice(0, visibleDishLimit).map((dish) => {
                        const rest = restaurants.find((r) => r.id === dish.restaurant_id);
                        return (
                          <FoodItemCard
                            key={dish.id}
                            item={dish}
                            restaurant={rest}
                            navigate={navigate}
                            compact={viewMode === 'list'}
                            density="grid-compact"
                          />
                        );
                      })}
                    </div>
                  ) : tabMode === 'dishes' ? (
                    <div className="bg-stone-50 border border-stone-200/80 rounded-3xl p-10 text-center space-y-3">
                      <Utensils className="w-10 h-10 text-stone-400 mx-auto" />
                      <h3 className="font-heading font-bold text-base text-slate-800">
                        No dishes found for this search
                      </h3>
                      <p className="text-xs text-slate-500">
                        Try querying with common names like 'Pasta', 'Cold Coffee', or 'Paneer'.
                      </p>
                    </div>
                  ) : null}

                  {filteredItems.length > visibleDishLimit && (
                    <div className="pt-2 text-center">
                      <button
                        type="button"
                        onClick={() => setVisibleDishLimit((n) => n + 24)}
                        className="px-6 py-2.5 rounded-full bg-white hover:bg-stone-100 border border-[#E7E2DA] text-xs font-extrabold text-[#1C1917] shadow-2xs transition-colors cursor-pointer"
                      >
                        Show More Dishes ({filteredItems.length - visibleDishLimit} remaining)
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* 3. Saved Bookmarks Section */}
              {tabMode === 'saved' && (
                <div className="space-y-6">
                  {/* Saved Sub-filters: All, Cafes, Dishes */}
                  <div className="flex items-center justify-between gap-3 border-b border-stone-200 pb-3">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setSavedSubTab('all')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          savedSubTab === 'all'
                            ? 'bg-[#D8350F] text-white shadow-xs'
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                        }`}
                      >
                        All Saved ({savedCount})
                      </button>
                      <button
                        onClick={() => setSavedSubTab('places')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          savedSubTab === 'places'
                            ? 'bg-[#D8350F] text-white shadow-xs'
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                        }`}
                      >
                        Cafes ({savedRestaurants.length})
                      </button>
                      <button
                        onClick={() => setSavedSubTab('dishes')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          savedSubTab === 'dishes'
                            ? 'bg-[#D8350F] text-white shadow-xs'
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                        }`}
                      >
                        Dishes ({savedItems.length})
                      </button>
                    </div>
                  </div>

                  {savedCount === 0 ? (
                    <div className="bg-stone-50 border-2 border-dashed border-stone-200 rounded-3xl p-12 text-center space-y-4">
                      <div className="w-16 h-16 rounded-3xl bg-rose-50 text-[#D8350F] flex items-center justify-center mx-auto shadow-inner">
                        <Bookmark className="w-8 h-8" />
                      </div>
                      <div className="space-y-1.5 max-w-md mx-auto">
                        <h3 className="font-heading font-extrabold text-xl text-stone-900">
                          No Saved Cafes or Dishes Yet
                        </h3>
                        <p className="text-xs sm:text-sm text-stone-500 leading-relaxed">
                          Whenever you find a cafe you want to visit or a dish you want to try, tap the bookmark icon to save it here for quick access with verified counter rates.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setTabMode('restaurants');
                        }}
                        className="btn bg-[#D8350F] hover:bg-[#b02b0c] text-white font-bold rounded-2xl text-xs sm:text-sm px-6 py-3 shadow-md transition-all active:scale-95 cursor-pointer inline-flex items-center gap-2"
                      >
                        <span>Explore Cafes Near You &rarr;</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-8">
                      {/* Saved Cafes */}
                      {(savedSubTab === 'all' || savedSubTab === 'places') && savedRestaurants.length > 0 && (
                        <div className="space-y-4">
                          <div className="flex items-center gap-2 text-xs font-extrabold text-stone-500 uppercase tracking-wider">
                            <Compass className="w-4 h-4 text-[#D8350F]" />
                            <span>Saved Cafes ({savedRestaurants.length})</span>
                          </div>
                          <div className={viewMode === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6' : 'space-y-4'}>
                            {savedRestaurants.map((restaurant) => (
                              <RestaurantCard
                                key={restaurant.id}
                                restaurant={restaurant}
                                navigate={navigate}
                                userDistanceKm={
                                  userCoords
                                    ? calculateDistanceKm(
                                        userCoords.latitude,
                                        userCoords.longitude,
                                        restaurant.latitude,
                                        restaurant.longitude
                                      )
                                    : undefined
                                }
                                userCoords={userCoords}
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Saved Dishes */}
                      {(savedSubTab === 'all' || savedSubTab === 'dishes') && savedItems.length > 0 && (
                        <div className="space-y-4">
                          <div className="flex items-center gap-2 text-xs font-extrabold text-stone-500 uppercase tracking-wider pt-2">
                            <Utensils className="w-4 h-4 text-teal-600" />
                            <span>Saved Dishes ({savedItems.length})</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                            {savedItems.map((dish) => {
                              const rest = restaurants.find((r) => r.id === dish.restaurant_id);
                              return (
                                <FoodItemCard
                                  key={dish.id}
                                  item={dish}
                                  restaurant={rest}
                                  navigate={navigate}
                                />
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Total empty state when neither matches */}
              {tabMode !== 'saved' && sortedRestaurants.length === 0 && filteredItems.length === 0 && (
                <div className="bg-stone-50 border-2 border-dashed border-stone-200 rounded-3xl p-12 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center mx-auto">
                    <SearchIcon className="w-7 h-7" />
                  </div>
                  <h3 className="font-heading font-extrabold text-xl text-slate-800">
                    No results found for "{query}"
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                    We couldn't find any cafe or dish matching your search criteria. Check your spelling or reset filters.
                  </p>
                  {hasActiveFilters && (
                    <button
                      onClick={clearAllFilters}
                      className="px-5 py-2.5 bg-[#FF5A36] hover:bg-[#E84E2A] text-white font-bold rounded-2xl text-xs shadow-md shadow-[#FF5A36]/20 transition-colors"
                    >
                      Reset All Filters
                    </button>
                  )}
                </div>
              )}

            </div>
          )}

        </main>
    </div>
  );
};
