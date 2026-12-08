import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Search, 
  MapPin, 
  Crosshair, 
  ChevronDown, 
  X,
  SlidersHorizontal,
  ArrowUpDown,
  Check,
  Train,
  Utensils,
  Sparkles,
  Flame,
  Store,
  Compass,
  ArrowRight,
  ChevronRight,
  Leaf,
  Star,
  Tag,
  Clock,
  Coffee,
  LayoutGrid,
  List
} from 'lucide-react';
import { Restaurant, MenuItem } from '../types/database';
import { api } from '../lib/supabase';
import { RestaurantCard } from '../components/RestaurantCard';
import { 
  getUserLocation, 
  calculateDistanceKm, 
  GeoCoordinates,
  getCachedUserCoordinates,
  saveCachedUserCoordinates,
  getNearestAreaName,
  detectAreaContext,
  getLocationSearchTokens
} from '../lib/location';
import { DELHI_ZONES, DELHI_LOCATIONS, DelhiLocation } from '../lib/delhiLocationsData';
import { AREA_INTENT_FILTERS } from '../lib/seo/programmaticHubs';
import { useToast } from '../components/Toast';
import { useDiscovery } from '../context/DiscoveryContext';
import { useLocationContext } from '../context/LocationContext';
import { updatePageSeo } from '../lib/seo';

interface RestaurantsListProps {
  navigate: (path: string) => void;
  initialMode?: 'near_me' | 'explore';
}

export const RestaurantsList: React.FC<RestaurantsListProps> = ({ 
  navigate,
  initialMode = 'explore' 
}) => {
  const { showToast } = useToast();
  const { engine, mealTimeInfo } = useDiscovery();

  const cachedInitialRests = engine.getAllRestaurants();
  const [loading, setLoading] = useState(cachedInitialRests.length === 0);
  const [restaurants, setRestaurants] = useState<Restaurant[]>(() => cachedInitialRests);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);

  // Centralized Global Location from Navbar
  const { currentLocation, selectLocality, selectAllDelhi, openLocationModal } = useLocationContext();

  const userCoords: GeoCoordinates | null = useMemo(() => {
    if (typeof currentLocation.latitude === 'number' && typeof currentLocation.longitude === 'number') {
      return {
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
      };
    }
    return null;
  }, [currentLocation]);

  // Search & Filter state
  const isNearbyMode = initialMode === 'near_me' || (typeof window !== 'undefined' && window.location.pathname === '/nearby');
  const [searchQuery, setSearchQuery] = useState(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('search') || '';
    }
    return '';
  });
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [selectedCuisine, setSelectedCuisine] = useState<string>('all');
  const [selectedPrice, setSelectedPrice] = useState<'all' | '₹' | '₹₹' | '₹₹₹'>('all');
  const [selectedDiet, setSelectedDiet] = useState<string>('all');
  const [selectedMeal, setSelectedMeal] = useState<string>('all');
  const [selectedAmenity, setSelectedAmenity] = useState<string>('all');
  const [minRating, setMinRating] = useState<number>(0);
  const [onlyOpenNow, setOnlyOpenNow] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'rating' | 'cost_low' | 'cost_high' | 'distance'>(() =>
    isNearbyMode || currentLocation.isLiveGps ? 'distance' : 'rating'
  );
  const [sortDropdownOpen, setSortDropdownOpen] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'compact' | 'cards'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'compact' : 'cards'
  );
  const [visibleCount, setVisibleCount] = useState<number>(24);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleCount(24);
  }, [
    searchQuery,
    currentLocation.id,
    selectedCuisine,
    selectedPrice,
    selectedDiet,
    selectedMeal,
    selectedAmenity,
    minRating,
    onlyOpenNow,
    sortBy,
  ]);

  useEffect(() => {
    const isNearby = initialMode === 'near_me' || window.location.pathname === '/nearby';
    updatePageSeo({
      title: isNearby
        ? 'Best Cafes Near Me – Real Menus & Prices | Menu Maps Delhi NCR'
        : 'Menu Maps Restaurants – Verified Cafes & Menus in Delhi NCR',
      description: isNearby
        ? 'Find the best cafes and restaurants near you with verified menus, real counter prices, and live distance discovery across Delhi NCR.'
        : 'Browse authentic verified cafes and restaurants across Delhi NCR on Menu Maps. View real counter menus, dish prices, and find the best cafes near you.',
      keywords: isNearby
        ? ['best cafes near me', 'restaurants near me with prices', 'cafes near me', 'food near me', 'top rated cafes delhi']
        : ['menu maps restaurants', 'cafes in delhi ncr', 'delhi restaurant menu prices', 'verified cafes'],
      canonicalUrl: isNearby ? 'https://menumaps.in/nearby' : 'https://menumaps.in/restaurants',
      ogType: 'website',
    });

    loadData();
  }, [initialMode]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setSearchDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadData = async () => {
    const cached = engine.getAllRestaurants();
    if (cached.length > 0 && restaurants.length === 0) {
      setRestaurants(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const [data, items] = await Promise.all([
        api.getRestaurants(true),
        api.getMenuItems(),
      ]);
      setRestaurants(data);
      setMenuItems(items.filter((i) => i.is_available));
    } finally {
      setLoading(false);
    }
  };

  const clearAllFilters = () => {
    setSearchQuery('');
    setSelectedCuisine('all');
    setSelectedPrice('all');
    setSelectedDiet('all');
    setSelectedMeal('all');
    setSelectedAmenity('all');
    setMinRating(0);
    setOnlyOpenNow(false);
    setSortBy(isNearbyMode || currentLocation.isLiveGps ? 'distance' : 'rating');
    if (!currentLocation.isAllDelhi) {
      selectAllDelhi();
    }
  };

  // Distance calculation
  const restaurantsWithDistance = useMemo(() => {
    const hasLocCoords = !currentLocation.isAllDelhi && typeof currentLocation.latitude === 'number' && typeof currentLocation.longitude === 'number';

    return restaurants.map((r) => {
      let dist: number | undefined;
      if (hasLocCoords) {
        dist = calculateDistanceKm(currentLocation.latitude!, currentLocation.longitude!, r.latitude, r.longitude);
      }
      return { ...r, distanceKm: dist };
    });
  }, [restaurants, currentLocation]);

  // Cuisines list
  const cuisines = ['Cafe', 'North Indian', 'Chinese', 'Italian', 'Bakery', 'Street Food', 'Mughlai', 'Desserts'];
  const diets = ['Pure Veg', 'Halal', 'Jain', 'Vegan'];
  const meals = ['Breakfast', 'Lunch', 'Dinner', 'Night owls'];
  const amenities = ['AC', 'Outdoor', 'Wi-Fi', 'Rooftop', 'Live music'];

  // Map of restaurant ID -> menu items
  const restaurantItemsMap = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    menuItems.forEach((item) => {
      const existing = map.get(item.restaurant_id) || [];
      existing.push(item);
      map.set(item.restaurant_id, existing);
    });
    return map;
  }, [menuItems]);

  // Expand search tokens with synonyms & Delhi locality acronyms
  const searchTokens = useMemo(() => {
    const lower = searchQuery.toLowerCase().trim();
    if (!lower) return [];
    const tokens = lower.split(/[\s,+/]+/).filter((t) => t.length > 0);
    const expanded = new Set<string>(tokens);
    expanded.add(lower);

    const synonyms: Record<string, string[]> = {
      cp: ['connaught place', 'central delhi', 'rajiv chowk'],
      connaught: ['cp', 'rajiv chowk'],
      nsp: ['netaji subhash place', 'pitampura', 'kohat'],
      pitampura: ['nsp', 'netaji subhash place'],
      hkv: ['hauz khas', 'hauz khas village'],
      hauz: ['hkv', 'hauz khas village'],
      gtb: ['gtb nagar', 'hudson lane', 'north campus', 'delhi university', 'du'],
      hudson: ['hudson lane', 'gtb nagar', 'north campus'],
      du: ['north campus', 'south campus', 'hudson lane', 'satyaniketan'],
      satya: ['satyaniketan', 'south campus'],
      momo: ['momos', 'dimsum', 'dumpling', 'kurkure', 'tandoori'],
      momos: ['momo', 'dimsum', 'dumpling', 'kurkure', 'tandoori'],
      shake: ['shakes', 'thickshake', 'smoothie', 'freakshake', 'beverage'],
      shakes: ['shake', 'thickshake', 'smoothie', 'freakshake'],
      coffee: ['cappuccino', 'latte', 'cold coffee', 'espresso', 'frappe', 'brew', 'cafe'],
      cafe: ['coffee', 'bistro', 'bakery', 'rooftop', 'continental'],
      pizza: ['woodfired', 'margherita', 'crust', 'slice', 'italian'],
      pasta: ['penne', 'spaghetti', 'alfredo', 'arrabbiata', 'lasagna', 'italian'],
      burger: ['burgers', 'patty', 'cheeseburger', 'crispy chicken'],
      chaap: ['malai chaap', 'afghani chaap', 'tandoori chaap', 'soya'],
      naan: ['chur chur naan', 'butter naan', 'garlic naan', 'amritsari'],
      biryani: ['dum biryani', 'hyderabadi', 'murgh', 'gosht', 'rice'],
      paneer: ['cottage cheese', 'shahi paneer', 'paneer tikka', 'kadai paneer'],
      chicken: ['butter chicken', 'tikka', 'tandoori chicken', 'kebab'],
      sweet: ['dessert', 'waffle', 'ice cream', 'pastry', 'cake', 'brownie'],
      waffle: ['waffles', 'belgian', 'pancake', 'dessert'],
      maggi: ['maggie', 'noodles', 'wai wai'],
      veg: ['vegetarian', 'pure veg', 'jain'],
      nonveg: ['non veg', 'chicken', 'mutton', 'meat', 'egg'],
    };

    tokens.forEach((tok) => {
      if (synonyms[tok]) {
        synonyms[tok].forEach((s) => expanded.add(s));
      }
    });

    return Array.from(expanded);
  }, [searchQuery]);

  // Matching dishes based on search
  const matchingDishes = useMemo(() => {
    if (searchTokens.length === 0) return [];
    return menuItems.filter((item) => {
      const name = item.name.toLowerCase();
      const desc = (item.description || '').toLowerCase();
      const cat = (item.category_name || '').toLowerCase();
      const tags = (item.dietary_tags || []).map((t) => t.toLowerCase());

      return searchTokens.some((tok) =>
        name.includes(tok) ||
        desc.includes(tok) ||
        cat.includes(tok) ||
        tags.some((t) => t.includes(tok))
      );
    }).slice(0, 10);
  }, [menuItems, searchTokens]);

  // Matching Delhi localities for quick filter
  const matchingAreas = useMemo(() => {
    if (searchTokens.length === 0) return [];
    return DELHI_LOCATIONS.filter((loc) => {
      const name = loc.name.toLowerCase();
      const shortName = loc.shortName.toLowerCase();
      const station = loc.metroStation.toLowerCase();
      return searchTokens.some((tok) =>
        name.includes(tok) ||
        shortName.includes(tok) ||
        station.includes(tok)
      );
    }).slice(0, 3);
  }, [searchTokens]);

  // Filtered & Sorted
  const filteredRestaurants = useMemo(() => {
    return restaurantsWithDistance.filter((r) => {
      // Powerful Multi-Token Search
      if (searchTokens.length > 0) {
        const rItems = restaurantItemsMap.get(r.id) || [];
        const rName = r.name.toLowerCase();
        const rArea = (r.landmark || r.city || r.address_line1 || '').toLowerCase();
        const rCuisines = (r.cuisine_types || []).map((c) => c.toLowerCase());
        const rDishes = (r.known_for_dishes || []).map((d) => d.toLowerCase());
        const rDesc = (r.short_description || '').toLowerCase();
        const rFacilities = (r.facilities || []).map((f) => f.toLowerCase());
        const itemNames = rItems.map((i) => i.name.toLowerCase());
        const itemCategories = rItems.map((i) => (i.category_name || '').toLowerCase());
        const itemDescriptions = rItems.map((i) => (i.description || '').toLowerCase());

        const matches = searchTokens.some((tok) => {
          return (
            rName.includes(tok) ||
            rArea.includes(tok) ||
            rCuisines.some((c) => c.includes(tok)) ||
            rDishes.some((d) => d.includes(tok)) ||
            rDesc.includes(tok) ||
            rFacilities.some((f) => f.includes(tok)) ||
            itemNames.some((name) => name.includes(tok)) ||
            itemCategories.some((cat) => cat.includes(tok)) ||
            itemDescriptions.some((desc) => desc.includes(tok))
          );
        });

        if (!matches) return false;
      }

      // Cuisine
      if (selectedCuisine !== 'all') {
        const matches = r.cuisine_types?.some((c) => c.toLowerCase() === selectedCuisine.toLowerCase());
        if (!matches) return false;
      }

      // Price
      if (selectedPrice !== 'all') {
        if (selectedPrice === '₹' && (r.average_cost_for_two || 0) > 300) return false;
        if (selectedPrice === '₹₹' && ((r.average_cost_for_two || 0) < 301 || (r.average_cost_for_two || 0) > 600)) return false;
        if (selectedPrice === '₹₹₹' && (r.average_cost_for_two || 0) < 601) return false;
      }

      // Diet
      if (selectedDiet !== 'all') {
        if (!r.dietary_options?.includes(selectedDiet as any)) return false;
      }

      // Meal time filter
      if (selectedMeal !== 'all') {
        const ml = selectedMeal.toLowerCase();
        if (ml === 'breakfast') {
          const isBreakfast = r.cuisine_types?.some((c) => /cafe|bakery|breakfast|south indian/i.test(c)) ||
            r.known_for_dishes?.some((d) => /paratha|dosa|idli|omelette|pancake|sandwich|coffee|chai|tea/i.test(d));
          if (!isBreakfast) return false;
        } else if (ml === 'lunch') {
          const isLunch = r.cuisine_types?.some((c) => /thali|north indian|chinese|biryani|mughlai|buffet/i.test(c)) ||
            (r.average_cost_for_two || 0) >= 200;
          if (!isLunch) return false;
        } else if (ml === 'dinner') {
          const isDinner = r.cuisine_types?.some((c) => /dinner|north indian|chinese|italian|mughlai|barbecue/i.test(c)) ||
            (r.facilities || []).some((f) => /rooftop|outdoor|ac/i.test(f));
          if (!isDinner) return false;
        } else if (ml === 'night owls') {
          const isLateNight = typeof r.opening_hours === 'object' || /11|12|1|2|3|night|24/i.test(JSON.stringify(r.opening_hours || ''));
          if (!isLateNight) return false;
        }
      }

      // Amenities
      if (selectedAmenity !== 'all') {
        const hasAmenity = r.facilities?.some((f) => f.toLowerCase().includes(selectedAmenity.toLowerCase()));
        if (!hasAmenity) return false;
      }

      // Rating Filter
      if (minRating > 0 && (r.rating_avg || 0) < minRating) return false;

      // Open Now Filter
      if (onlyOpenNow && (!r.is_open || r.is_temporarily_closed)) return false;

      // 1. Locality Filter (When specific locality is chosen in Navbar)
      if (!currentLocation.isAllDelhi) {
        const tokens = getLocationSearchTokens(currentLocation);
        const rText = `${r.name} ${r.city || ''} ${r.address_line1 || ''} ${r.landmark || ''} ${r.metro_station || ''}`.toLowerCase();
        
        const matchesKeyword = tokens.length > 0 && tokens.some((t) => rText.includes(t));
        const isNearbyLocality = typeof r.distanceKm === 'number' && r.distanceKm <= 7.0;

        if (!matchesKeyword && !isNearbyLocality) {
          return false;
        }
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === 'distance' && typeof a.distanceKm === 'number' && typeof b.distanceKm === 'number') {
        return a.distanceKm - b.distanceKm;
      }
      if (sortBy === 'rating') {
        if (currentLocation.isAllDelhi) {
          const countA = a.rating_count || 10;
          const avgA = a.rating_avg || 4.2;
          const bayesA = (countA * avgA + 25 * 4.3) / (countA + 25);

          const countB = b.rating_count || 10;
          const avgB = b.rating_avg || 4.2;
          const bayesB = (countB * avgB + 25 * 4.3) / (countB + 25);

          return bayesB - bayesA;
        }

        // When a specific locality is active and distance is available, prioritize closer spots
        if (typeof a.distanceKm === 'number' && typeof b.distanceKm === 'number' && Math.abs(a.distanceKm - b.distanceKm) > 1.2) {
          return a.distanceKm - b.distanceKm;
        }
        return (b.rating_avg || 4.5) - (a.rating_avg || 4.5);
      }
      if (sortBy === 'cost_low') return (a.average_cost_for_two || 350) - (b.average_cost_for_two || 350);
      if (sortBy === 'cost_high') return (b.average_cost_for_two || 350) - (a.average_cost_for_two || 350);
      return 0;
    });
  }, [restaurantsWithDistance, searchTokens, restaurantItemsMap, selectedCuisine, selectedPrice, selectedDiet, selectedMeal, selectedAmenity, minRating, onlyOpenNow, sortBy, currentLocation]);

  const displayedRestaurants = filteredRestaurants;

  const activeFiltersCount = 
    (!currentLocation.isAllDelhi ? 1 : 0) +
    (selectedCuisine !== 'all' ? 1 : 0) +
    (selectedPrice !== 'all' ? 1 : 0) +
    (selectedDiet !== 'all' ? 1 : 0) +
    (selectedMeal !== 'all' ? 1 : 0) +
    (selectedAmenity !== 'all' ? 1 : 0) +
    (minRating > 0 ? 1 : 0) +
    (onlyOpenNow ? 1 : 0);

  return (
    <div className="w-full bg-[#FAF8F5] text-[#1C1917] min-h-screen">
      {/* Top Header / Title */}
      <section className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="eyebrow text-[#D8350F]">
            Explore
          </span>
          <span className="text-stone-300">·</span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white border border-[#EAE5DD] text-[11px] font-semibold text-[#57534E]">
            <Clock className="w-3 h-3 text-[#D8350F]" />
            <span>{mealTimeInfo?.label || 'Dining Picks'}</span>
            <span className="text-stone-400">·</span>
            <span className="text-[#1C1917] font-bold">{currentLocation.shortName || 'Delhi NCR'}</span>
          </span>
        </div>
        <h1 className="hd mt-2 text-2xl sm:text-4xl lg:text-[44px] font-bold tracking-tight text-[#1C1917]">
          Cafes &amp; restaurants near you
        </h1>

        {/* Search, Sort & Location bar */}
        <div className="mt-5 flex flex-wrap gap-2.5 items-center">
          {/* Search Input Container with Dropdown Suggestions */}
          <div ref={searchContainerRef} className="relative flex-1 min-w-0 w-full sm:w-auto">
            <label className="flex items-center gap-2.5 px-4 min-h-[48px] rounded-[16px] bg-white border border-[#EAE5DD] shadow-2xs focus-within:border-[#D8350F]/40 transition-all cursor-text">
              <Search className="w-4 h-4 sm:w-5 sm:h-5 text-[#78716C] shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchDropdownOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchDropdownOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSearchDropdownOpen(false);
                }}
                placeholder="Search cafes, dishes, areas (e.g. Hudson Lane, Momos, Cold Coffee)"
                className="flex-1 min-w-0 bg-transparent text-[#1C1917] placeholder:text-stone-400 text-xs sm:text-base font-medium outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchDropdownOpen(false);
                  }}
                  className="text-stone-400 hover:text-stone-700 p-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </label>

            {/* Instant Search Suggestions Popover */}
            {searchDropdownOpen && searchQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-[#E7E2DA] rounded-2xl shadow-2xl z-40 overflow-hidden divide-y divide-stone-100 max-h-[460px] overflow-y-auto animate-fadeIn">
                {/* 1. Matching Cafes */}
                {filteredRestaurants.length > 0 && (
                  <div className="p-3">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-stone-400 px-2 mb-2 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Store className="w-3.5 h-3.5 text-[#FF5A36]" /> Matching Cafes ({filteredRestaurants.length})
                      </span>
                    </div>
                    <div className="space-y-1">
                      {filteredRestaurants.slice(0, 3).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            setSearchDropdownOpen(false);
                            navigate(`/${r.slug}`);
                          }}
                          className="w-full text-left p-2 rounded-xl hover:bg-[#FAF8F5] transition-colors flex items-center justify-between group cursor-pointer"
                        >
                          <div className="min-w-0 flex-1 pr-3">
                            <div className="font-bold text-sm text-[#1C1917] group-hover:text-[#D8350F] truncate">
                              {r.name}
                            </div>
                            <div className="text-xs text-stone-500 truncate flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3 h-3 text-stone-400 shrink-0" />
                              <span>{r.landmark || r.city || 'Delhi'}</span>
                              {r.cuisine_types?.[0] && (
                                <>
                                  <span>•</span>
                                  <span>{r.cuisine_types[0]}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            {r.rating && (
                              <span className="text-xs font-black text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                                ★ {r.rating.toFixed(1)}
                              </span>
                            )}
                            <div className="text-[10px] text-stone-400 mt-1 font-medium">₹{r.average_cost_for_two || 350} for 2</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. Matching Dishes */}
                {matchingDishes.length > 0 && (
                  <div className="p-3 bg-stone-50/50">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-stone-400 px-2 mb-2 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Utensils className="w-3.5 h-3.5 text-[#D8350F]" /> Matching Dishes ({matchingDishes.length})
                      </span>
                      <span className="text-[10px] font-bold text-[#0F766E]">0% App Markup</span>
                    </div>
                    <div className="space-y-1">
                      {matchingDishes.slice(0, 4).map((dish) => {
                        const parentCafe = restaurants.find((r) => r.id === dish.restaurant_id);
                        return (
                          <button
                            key={dish.id}
                            type="button"
                            onClick={() => {
                              setSearchDropdownOpen(false);
                              if (parentCafe) navigate(`/${parentCafe.slug}`);
                            }}
                            className="w-full text-left p-2 rounded-xl hover:bg-white transition-colors flex items-center justify-between group cursor-pointer border border-transparent hover:border-stone-200"
                          >
                            <div className="min-w-0 flex-1 pr-3">
                              <div className="font-bold text-sm text-[#1C1917] group-hover:text-[#D8350F] truncate">
                                {dish.name}
                              </div>
                              {parentCafe && (
                                <div className="text-xs text-stone-500 truncate flex items-center gap-1 mt-0.5">
                                  <span>at</span>
                                  <span className="font-semibold text-stone-700">{parentCafe.name}</span>
                                  <span>•</span>
                                  <span>{parentCafe.landmark || 'Delhi'}</span>
                                </div>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-sm font-black text-[#1C1917]">₹{dish.price}</div>
                              <span className="text-[9px] font-extrabold text-[#0F766E] uppercase">In-Store</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. Matching Delhi Localities / Areas */}
                {matchingAreas.length > 0 && (
                  <div className="p-3">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-stone-400 px-2 mb-2 flex items-center gap-1.5">
                      <Compass className="w-3.5 h-3.5 text-blue-600" /> Delhi Hubs & Metro Areas
                    </div>
                    <div className="flex flex-wrap gap-1.5 px-2">
                      {matchingAreas.map((loc) => (
                        <button
                          key={loc.name}
                          type="button"
                          onClick={() => {
                            selectLocality(loc);
                            setSearchQuery('');
                            setSearchDropdownOpen(false);
                          }}
                          className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white border border-[#E7E2DA] hover:border-[#1C1917] hover:bg-stone-50 text-[#1C1917] transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <MapPin className="w-3 h-3 text-[#FF5A36]" />
                          <span>{loc.shortName}</span>
                          <span className="text-[10px] text-stone-400 font-normal">({loc.metroStation.split('(')[0].trim()})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 4. Empty suggestion pills if no results */}
                {filteredRestaurants.length === 0 && matchingDishes.length === 0 && matchingAreas.length === 0 && (
                  <div className="p-4 text-center">
                    <p className="text-xs text-stone-500 font-medium mb-3">
                      No direct matches for "{searchQuery}". Try popular Delhi cravings:
                    </p>
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {['Momos', 'Cold Coffee', 'Pizza', 'Burger', 'Hudson Lane', 'NSP'].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            setSearchQuery(k);
                            setSearchDropdownOpen(false);
                          }}
                          className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-[#FFE9E2] text-stone-700 hover:text-[#D8350F] transition-colors cursor-pointer"
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Footer hint */}
                <div className="p-2.5 bg-stone-50 flex items-center justify-between text-[11px] text-stone-500 font-medium">
                  <span>Press <kbd className="font-mono bg-white px-1.5 py-0.5 rounded border border-stone-200">Esc</kbd> to close</span>
                  <button
                    type="button"
                    onClick={() => setSearchDropdownOpen(false)}
                    className="font-bold text-[#D8350F] hover:underline"
                  >
                    View all results
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Filter Option Button directly next to Search Bar */}
          <button
            type="button"
            onClick={() => setMobileFilterOpen(true)}
            className={`inline-flex items-center gap-2 min-h-[48px] px-4 rounded-[16px] font-semibold text-xs sm:text-sm border shadow-2xs transition-all active:scale-95 cursor-pointer shrink-0 ${
              activeFiltersCount > 0
                ? 'bg-[#1C1917] text-white border-[#1C1917]'
                : 'bg-white hover:bg-stone-50 text-stone-800 border-[#EAE5DD]'
            }`}
            title="Open comprehensive filters"
          >
            <SlidersHorizontal className="w-4 h-4 text-[#D8350F]" />
            <span>Filters</span>
            {activeFiltersCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-[#D8350F] text-white text-[10px] font-bold flex items-center justify-center price-num">
                {activeFiltersCount}
              </span>
            )}
          </button>

          {/* Sort Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setSortDropdownOpen(!sortDropdownOpen)}
              className="inline-flex items-center gap-1.5 min-h-[48px] px-4 rounded-[16px] border border-[#EAE5DD] bg-white hover:bg-stone-50 text-[#1C1917] font-semibold text-xs sm:text-sm shadow-2xs cursor-pointer transition-all"
            >
              <span>Sort: {sortBy === 'rating' ? 'Rating' : sortBy === 'cost_low' ? 'Cost: Low to High' : sortBy === 'cost_high' ? 'Cost: High to Low' : 'Distance'}</span>
              <ChevronDown className="w-3.5 h-3.5 text-stone-400" />
            </button>

            {sortDropdownOpen && (
              <div className="absolute right-0 top-full mt-2 w-48 bg-white border border-[#EAE5DD] rounded-[16px] shadow-xl z-30 p-2 text-sm font-semibold">
                <button
                  onClick={() => { setSortBy('rating'); setSortDropdownOpen(false); }}
                  className={`w-full text-left px-3 py-2 rounded-xl transition-colors cursor-pointer ${sortBy === 'rating' ? 'bg-[#FAF8F5] text-[#D8350F] font-bold' : 'hover:bg-stone-50'}`}
                >
                  Highest Rated
                </button>
                <button
                  onClick={() => { setSortBy('distance'); setSortDropdownOpen(false); }}
                  className={`w-full text-left px-3 py-2 rounded-xl transition-colors cursor-pointer ${sortBy === 'distance' ? 'bg-[#FAF8F5] text-[#D8350F] font-bold' : 'hover:bg-stone-50'}`}
                >
                  Nearest Distance
                </button>
                <button
                  onClick={() => { setSortBy('cost_low'); setSortDropdownOpen(false); }}
                  className={`w-full text-left px-3 py-2 rounded-xl transition-colors cursor-pointer ${sortBy === 'cost_low' ? 'bg-[#FAF8F5] text-[#D8350F] font-bold' : 'hover:bg-stone-50'}`}
                >
                  Cost: Low to High
                </button>
                <button
                  onClick={() => { setSortBy('cost_high'); setSortDropdownOpen(false); }}
                  className={`w-full text-left px-3 py-2 rounded-xl transition-colors cursor-pointer ${sortBy === 'cost_high' ? 'bg-[#FAF8F5] text-[#D8350F] font-bold' : 'hover:bg-stone-50'}`}
                >
                  Cost: High to Low
                </button>
              </div>
            )}
          </div>

          {/* Current Active Location Pill (1-Tap opens central modal) */}
          <button
            type="button"
            onClick={openLocationModal}
            className="inline-flex items-center gap-1.5 min-h-[48px] px-4 rounded-[16px] bg-white hover:bg-stone-50 border border-[#EAE5DD] hover:border-stone-400 shadow-2xs text-xs sm:text-sm font-semibold text-[#1C1917] cursor-pointer transition-all active:scale-95"
            title="Tap to change neighborhood or switch to All Delhi NCR"
          >
            <MapPin className="w-4 h-4 text-[#D8350F] shrink-0" />
            <span className="text-[#1C1917] font-bold truncate max-w-[120px] sm:max-w-[160px]">
              {currentLocation.shortName || currentLocation.name}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
          </button>
        </div>

        {/* Locality Active Bar (shows when specific neighborhood is selected) */}
        {!currentLocation.isAllDelhi && (
          <div className="mt-3 flex items-center justify-between gap-3 p-3 sm:p-3.5 rounded-2xl bg-orange-50/80 border border-orange-200 text-xs text-[#1C1917] animate-in fade-in duration-200">
            <div className="flex items-center gap-2 truncate">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
              <span className="truncate">
                Showing verified spots in <strong className="font-extrabold text-[#D8350F]">{currentLocation.name}</strong>
                {currentLocation.metroStation && (
                  <span className="hidden sm:inline text-stone-600 font-medium"> (Metro: {currentLocation.metroStation})</span>
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={selectAllDelhi}
              className="text-[#D8350F] hover:underline font-extrabold flex items-center gap-1 cursor-pointer shrink-0"
              title="Reset filter and browse all cafes in Delhi NCR"
            >
              <span>✕ View All Delhi</span>
            </button>
          </div>
        )}

        {/* Quick Top Filter Pills Bar (Clean SVG Iconography) */}
        <div className="mt-3.5 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={clearAllFilters}
            className={`inline-flex items-center gap-1.5 text-xs px-3.5 py-2 rounded-full font-semibold whitespace-nowrap transition-all cursor-pointer border ${
              selectedDiet === 'all' && selectedPrice === 'all' && minRating === 0 && !onlyOpenNow && sortBy !== 'distance'
                ? 'bg-[#1C1917] text-white border-[#1C1917] shadow-2xs'
                : 'bg-white hover:bg-stone-50 text-[#44403C] border-[#EAE5DD]'
            }`}
          >
            <Utensils className="w-3.5 h-3.5" />
            <span>All ({restaurants.length || 770})</span>
          </button>

          <button
            type="button"
            onClick={() => setSortBy(sortBy === 'distance' ? 'rating' : 'distance')}
            className={`inline-flex items-center gap-1.5 text-xs px-3.5 py-2 rounded-full font-semibold whitespace-nowrap transition-all cursor-pointer border ${
              sortBy === 'distance'
                ? 'bg-[#D8350F] text-white border-[#D8350F] shadow-2xs'
                : 'bg-white hover:bg-stone-50 text-[#44403C] border-[#EAE5DD]'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Near Me</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedDiet(selectedDiet === 'Pure Veg' ? 'all' : 'Pure Veg')}
            className={`inline-flex items-center gap-1.5 text-xs px-3.5 py-2 rounded-full font-semibold whitespace-nowrap transition-all cursor-pointer border ${
              selectedDiet === 'Pure Veg'
                ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-2xs'
                : 'bg-white hover:bg-emerald-50 text-[#0F766E] border-emerald-200/80'
            }`}
          >
            <Leaf className="w-3.5 h-3.5" />
            <span>Pure Veg</span>
          </button>

          <button
            type="button"
            onClick={() => setMinRating(minRating >= 4.0 ? 0 : 4.0)}
            className={`inline-flex items-center gap-1.5 text-xs px-3.5 py-2 rounded-full font-semibold whitespace-nowrap transition-all cursor-pointer border ${
              minRating >= 4.0
                ? 'bg-[#1C1917] text-white border-[#1C1917] shadow-2xs'
                : 'bg-white hover:bg-stone-50 text-[#44403C] border-[#EAE5DD]'
            }`}
          >
            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
            <span>4.0+ Rated</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedPrice(selectedPrice === '₹' ? 'all' : '₹')}
            className={`inline-flex items-center gap-1.5 text-xs px-3.5 py-2 rounded-full font-semibold whitespace-nowrap transition-all cursor-pointer border ${
              selectedPrice === '₹'
                ? 'bg-[#D8350F] text-white border-[#D8350F] shadow-2xs'
                : 'bg-white hover:bg-stone-50 text-[#44403C] border-[#EAE5DD]'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Under ₹400</span>
          </button>

          <button
            type="button"
            onClick={() => setOnlyOpenNow(!onlyOpenNow)}
            className={`inline-flex items-center gap-1.5 text-xs px-3.5 py-2 rounded-full font-semibold whitespace-nowrap transition-all cursor-pointer border ${
              onlyOpenNow
                ? 'bg-[#1C1917] text-white border-[#1C1917] shadow-2xs'
                : 'bg-white hover:bg-stone-50 text-[#44403C] border-[#EAE5DD]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Open Now</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedCuisine(selectedCuisine === 'Cafe' ? 'all' : 'Cafe')}
            className={`inline-flex items-center gap-1.5 text-xs px-3.5 py-2 rounded-full font-semibold whitespace-nowrap transition-all cursor-pointer border ${
              selectedCuisine === 'Cafe'
                ? 'bg-[#D8350F] text-white border-[#D8350F] shadow-2xs'
                : 'bg-white hover:bg-stone-50 text-[#44403C] border-[#EAE5DD]'
            }`}
          >
            <Coffee className="w-3.5 h-3.5" />
            <span>Cafes</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedAmenity(selectedAmenity === 'Rooftop' ? 'all' : 'Rooftop')}
            className={`inline-flex items-center gap-1.5 text-xs px-3.5 py-2 rounded-full font-semibold whitespace-nowrap transition-all cursor-pointer border ${
              selectedAmenity === 'Rooftop'
                ? 'bg-[#D8350F] text-white border-[#D8350F] shadow-2xs'
                : 'bg-white hover:bg-stone-50 text-[#44403C] border-[#EAE5DD]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Rooftop</span>
          </button>
        </div>
      </section>

      {/* Main Content: Clean Full-Width Cards Grid */}
      <section className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24">
        <div className="w-full">


          {/* Matching Dishes Horizontal Scroll Strip */}
          {searchQuery.trim().length > 0 && matchingDishes.length > 0 && (
            <div className="mb-6 p-4 sm:p-5 bg-white border border-[#E7E2DA] rounded-[24px] shadow-xs">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#FFE9E2] text-[#D8350F] flex items-center justify-center font-bold">
                    <Utensils className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-heading font-black text-sm sm:text-base text-[#1C1917]">
                      Dishes matching "{searchQuery}"
                    </h3>
                    <p className="text-xs text-[#78716C] font-medium">
                      Found {matchingDishes.length} menu items with verified in-store pricing
                    </p>
                  </div>
                </div>
                <span className="hidden sm:inline-flex text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#E6F4F1] text-[#0F766E]">
                  0% Delivery Markup
                </span>
              </div>

              {/* Horizontal scroll of dish cards */}
              <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
                {matchingDishes.map((dish) => {
                  const parentCafe = restaurants.find((r) => r.id === dish.restaurant_id);
                  const isVeg = dish.dietary_tags?.includes('Vegetarian') || dish.dietary_tags?.includes('Pure Veg');
                  return (
                    <div
                      key={dish.id}
                      onClick={() => parentCafe && navigate(`/${parentCafe.slug}`)}
                      className="group flex-shrink-0 w-64 sm:w-72 bg-[#FAF8F5] hover:bg-stone-50 border border-[#E7E2DA] hover:border-[#FF5A36] rounded-2xl p-3 cursor-pointer transition-all flex flex-col justify-between"
                    >
                      <div className="flex gap-3">
                        {dish.image_url ? (
                          <img
                            src={dish.image_url}
                            alt={dish.name}
                            className="w-16 h-16 rounded-xl object-cover shrink-0 border border-stone-200"
                            onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-xl bg-[#FFE9E2]/60 text-[#D8350F] flex items-center justify-center shrink-0">
                            <Utensils className="w-6 h-6" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${isVeg ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 truncate">
                              {dish.category_name || 'Dish'}
                            </span>
                          </div>
                          <h4 className="font-bold text-sm text-[#1C1917] truncate group-hover:text-[#D8350F] transition-colors">
                            {dish.name}
                          </h4>
                          {parentCafe && (
                            <p className="text-xs text-stone-500 truncate flex items-center gap-1 mt-0.5">
                              <Store className="w-3 h-3 text-[#FF5A36] shrink-0" />
                              <span className="truncate">{parentCafe.name}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 pt-2 border-t border-[#E7E2DA]/60 flex items-center justify-between">
                        <div>
                          <span className="text-sm font-black text-[#1C1917]">₹{dish.price}</span>
                          <span className="text-[10px] font-bold text-[#0F766E] ml-1.5 bg-[#E6F4F1] px-1.5 py-0.5 rounded">
                            0% markup
                          </span>
                        </div>
                        <span className="text-xs font-bold text-[#D8350F] flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
                          View Cafe <ChevronRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Top Status & Active Filter Tags */}
          <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
            <p className="text-sm sm:text-base text-[#57534E]">
              {loading ? (
                <span className="inline-flex items-center gap-2 font-bold text-stone-600 animate-pulse">
                  <span className="w-2 h-2 rounded-full bg-orange-500 animate-ping" />
                  Discovering verified counter menus in {currentLocation.name}...
                </span>
              ) : (
                <>
                  <strong className="text-[#1C1917] font-bold">
                    Showing {displayedRestaurants.length} verified counters
                  </strong>{' '}
                  in {currentLocation.name}
                  {currentLocation.isLiveGps && (
                    <span className="ml-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold align-middle">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      Live GPS (±{currentLocation.accuracyMeters || 10}m)
                    </span>
                  )}
                  {currentLocation.nearestMetro && (
                    <span className="ml-2 inline-flex items-center gap-1 text-xs text-stone-500 font-semibold align-middle">
                      <Train className="w-3 h-3 text-[#D8350F]" />
                      <span>
                        {typeof currentLocation.nearestMetro === 'string'
                          ? currentLocation.nearestMetro
                          : `${currentLocation.nearestMetro.name} (${currentLocation.nearestMetro.walkingMinutes}m walk)`}
                      </span>
                    </span>
                  )}
                </>
              )}
            </p>

            {/* Active filter badge pills + View Mode Switcher */}
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              {selectedCuisine !== 'all' && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#FFE9E2] text-[#9A2A0C] text-xs font-bold">
                  {selectedCuisine}
                  <button onClick={() => setSelectedCuisine('all')}>✕</button>
                </span>
              )}
              {selectedPrice !== 'all' && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#FFE9E2] text-[#9A2A0C] text-xs font-bold">
                  {selectedPrice} Budget
                  <button onClick={() => setSelectedPrice('all')}>✕</button>
                </span>
              )}
              {selectedDiet !== 'all' && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#E6F4F1] text-[#0F766E] text-xs font-bold">
                  {selectedDiet}
                  <button onClick={() => setSelectedDiet('all')}>✕</button>
                </span>
              )}

              {/* Compact Row vs Photo Card View Switcher */}
              <div className="inline-flex items-center bg-white border border-[#EAE5DD] p-0.5 rounded-xl shadow-2xs">
                <button
                  type="button"
                  onClick={() => setViewMode('compact')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[10px] text-xs font-semibold transition-all cursor-pointer ${
                    viewMode === 'compact'
                      ? 'bg-[#1C1917] text-white shadow-2xs'
                      : 'text-[#6B6560] hover:text-[#1C1917]'
                  }`}
                  title="Compact rows (4–5 per mobile screen)"
                >
                  <List className="w-3.5 h-3.5" />
                  <span>Compact</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[10px] text-xs font-semibold transition-all cursor-pointer ${
                    viewMode === 'cards'
                      ? 'bg-[#1C1917] text-white shadow-2xs'
                      : 'text-[#6B6560] hover:text-[#1C1917]'
                  }`}
                  title="Large photo cards"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Cards</span>
                </button>
              </div>
            </div>
          </div>

          {/* Cards Grid / Compact Horizontal Rows */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              {[...Array(8)].map((_, i) => (
                <div key={i} className="h-32 sm:aspect-[16/10] sm:h-auto bg-stone-200/60 rounded-[20px] animate-pulse" />
              ))}
            </div>
          ) : displayedRestaurants.length === 0 ? (
            <div className="bg-white rounded-[24px] border border-[#EAE5DD] p-8 sm:p-12 text-center my-6">
              <div className="w-14 h-14 rounded-2xl bg-[#FFE9E2] text-[#D8350F] flex items-center justify-center mx-auto mb-4 font-bold text-2xl">
                <Search className="w-6 h-6" />
              </div>
              <h3 className="hd text-xl sm:text-2xl font-bold text-[#1C1917]">
                {searchQuery ? `No counters found for "${searchQuery}"` : 'No counters found'}
              </h3>
              <p className="mt-2 text-xs sm:text-sm text-[#78716C] max-w-md mx-auto">
                {searchQuery
                  ? "We couldn't find any restaurants or menu items matching that exact search. Try tapping one of the popular cravings or areas below:"
                  : 'No verified restaurants matched your current filters or radius. Try widening your distance or clearing selected cuisines.'}
              </p>

              {/* Quick suggestions pills */}
              <div className="mt-5 flex flex-wrap justify-center gap-2 max-w-lg mx-auto">
                {['Momos', 'Cold Coffee', 'Thick Shake', 'Woodfired Pizza', 'Burgers', 'Hudson Lane', 'NSP Pitampura', 'Connaught Place', 'Chur Chur Naan', 'Pure Veg'].map((keyword) => (
                  <button
                    key={keyword}
                    type="button"
                    onClick={() => {
                      setSearchQuery(keyword);
                      selectAllDelhi();
                      setSelectedCuisine('all');
                    }}
                    className="text-xs font-semibold px-3 py-1.5 rounded-full bg-[#FAF8F5] border border-[#EAE5DD] hover:border-[#D8350F] hover:bg-[#FFE9E2]/50 text-[#1C1917] transition-all cursor-pointer"
                  >
                    {keyword}
                  </button>
                ))}
              </div>

              <div className="mt-6 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="btn bg-[#1C1917] text-white min-h-[44px] text-xs sm:text-sm"
                >
                  Clear all filters
                </button>
              </div>
            </div>
          ) : (
            <>
              <div
                className={
                  viewMode === 'compact'
                    ? 'grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4'
                    : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6'
                }
              >
                {displayedRestaurants.slice(0, visibleCount).map((restaurant) => (
                  <RestaurantCard
                    key={restaurant.id}
                    restaurant={restaurant}
                    navigate={navigate}
                    userDistanceKm={restaurant.distanceKm}
                    userCoords={userCoords}
                    layout={viewMode === 'compact' ? 'horizontal' : 'vertical'}
                  />
                ))}
              </div>

              {displayedRestaurants.length > visibleCount && (
                <div className="mt-8 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + 24)}
                    className="btn bg-white hover:bg-stone-50 text-[#1C1917] border border-[#EAE5DD] hover:border-stone-400 px-7 font-semibold text-sm cursor-pointer shadow-2xs"
                  >
                    <span>
                      Show 24 more cafes ({displayedRestaurants.length - visibleCount} remaining)
                    </span>
                    <ChevronDown className="w-4 h-4 text-[#D8350F]" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Curated Neighborhood, Metro & Intent Hubs (Programmatic Internal Link Graph) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-10">
        <div className="bg-white rounded-3xl border border-[#EAE5DD] p-5 sm:p-7 space-y-5">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0F766E]">
              Explore Verified Directory Hubs
            </span>
            <h2 className="font-heading text-lg sm:text-xl font-bold text-[#1C1917] mt-0.5">
              Browse Counter Menus by Neighborhood, Wi-Fi, Pure Veg &amp; Metro Station
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {DELHI_LOCATIONS.filter((l) => l.isPopularHub).map((loc) => (
              <a
                key={loc.id}
                href={`/explore/${loc.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(`/explore/${loc.id}`);
                }}
                className="px-3 py-1.5 rounded-xl bg-[#FAF8F5] hover:bg-orange-50 border border-[#EAE5DD] text-xs font-semibold text-[#1C1917] transition-colors"
              >
                {loc.shortName} Menus
              </a>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 pt-1 border-t border-[#F5F1EB]">
            {AREA_INTENT_FILTERS.slice(0, 8).map((f) => (
              <a
                key={f.slug}
                href={`/explore/hudson-lane/${f.slug}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(`/explore/hudson-lane/${f.slug}`);
                }}
                className="px-3 py-1.5 rounded-full bg-emerald-50/70 hover:bg-emerald-100 border border-emerald-200/70 text-[11px] font-bold text-[#0F766E] transition-colors"
              >
                Hudson Lane: {f.shortLabel}
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Comprehensive Filter Drawer Modal */}
      {mobileFilterOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div 
            className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl border border-stone-200 my-8 space-y-5 max-h-[90vh] overflow-y-auto text-left animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-orange-100 text-[#D8350F]">
                  <SlidersHorizontal className="w-4 h-4" />
                </span>
                <h3 className="font-heading font-black text-xl text-stone-900">
                  Filter Restaurants
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-stone-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Dietary Preference */}
            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-stone-500">Dietary</label>
              <div className="flex flex-wrap gap-2">
                {['all', 'Pure Veg', 'Halal', 'Jain', 'Vegan'].map((diet) => (
                  <button
                    key={diet}
                    type="button"
                    onClick={() => setSelectedDiet(diet)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selectedDiet === diet
                        ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-xs'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {diet === 'all' ? 'All Diets' : diet}
                  </button>
                ))}
              </div>
            </div>

            {/* Price Budget */}
            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-stone-500">Budget for Two</label>
              <div className="grid grid-cols-4 gap-2">
                {[
                  { id: 'all', label: 'All' },
                  { id: '₹', label: '< ₹300' },
                  { id: '₹₹', label: '₹300–600' },
                  { id: '₹₹₹', label: '₹600+' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPrice(p.id as any)}
                    className={`py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selectedPrice === p.id
                        ? 'bg-[#D8350F] text-white border-[#D8350F] shadow-xs'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Minimum Rating */}
            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-stone-500">Rating</label>
              <div className="flex flex-wrap gap-2">
                {[
                  { val: 0, label: 'All Ratings' },
                  { val: 4.0, label: '★ 4.0 & Above' },
                  { val: 4.5, label: '★ 4.5 & Above' },
                ].map((r) => (
                  <button
                    key={r.val}
                    type="button"
                    onClick={() => setMinRating(r.val)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      minRating === r.val
                        ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Open Now Toggle */}
            <div className="flex items-center justify-between p-3 rounded-2xl bg-stone-50 border border-stone-200">
              <span className="text-xs font-bold text-stone-800">Show Open Cafes Only</span>
              <button
                type="button"
                onClick={() => setOnlyOpenNow(!onlyOpenNow)}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                  onlyOpenNow ? 'bg-[#0F766E]' : 'bg-stone-300'
                }`}
              >
                <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${
                  onlyOpenNow ? 'translate-x-5' : 'translate-x-0.5'
                }`} />
              </button>
            </div>

            {/* Cuisines */}
            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-stone-500">Popular Cuisines</label>
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                {cuisines.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSelectedCuisine(selectedCuisine === c ? 'all' : c)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selectedCuisine === c
                        ? 'bg-[#1C1917] text-white border-[#1C1917]'
                        : 'bg-white text-stone-700 border-stone-200 hover:border-stone-400'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            {/* Amenities & Vibes */}
            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-stone-500">Vibe & Amenities</label>
              <div className="flex flex-wrap gap-1.5">
                {amenities.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setSelectedAmenity(selectedAmenity === a ? 'all' : a)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selectedAmenity === a
                        ? 'bg-[#FF5A36] text-white border-[#FF5A36]'
                        : 'bg-white text-stone-700 border-stone-200 hover:border-stone-400'
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-stone-100">
              <button
                type="button"
                onClick={() => {
                  clearAllFilters();
                  setMobileFilterOpen(false);
                }}
                className="text-xs font-bold text-stone-500 hover:text-stone-900 cursor-pointer"
              >
                Reset All
              </button>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="btn bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-bold px-6 py-2.5 rounded-xl shadow-xs cursor-pointer"
              >
                Show {displayedRestaurants.length} Results
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
