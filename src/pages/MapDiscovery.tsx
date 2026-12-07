import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Send,
  Crosshair,
  MapPin,
  Sparkles,
  RotateCcw,
  Star,
  Navigation,
  ArrowRight,
  Clock,
  ChevronUp,
  ChevronDown,
  MessageSquare,
  Map as MapIcon,
  X,
  Wifi,
  Leaf,
} from 'lucide-react';
import { Restaurant, MenuItem } from '../types/database';
import { api } from '../lib/supabase';
import { useDiscovery } from '../context/DiscoveryContext';
import { useLocationContext } from '../context/LocationContext';
import { getGoogleMapsDirectionsUrl, GeoCoordinates } from '../lib/location';
import { updatePageSeo } from '../lib/seo';
import {
  runMapChatQuery,
  MapPromptIntent,
  MapChatRestaurantMatch,
  ActiveFilterChip,
} from '../lib/engine/mapChatEngine';
import { CafeMapCanvas } from '../components/map/CafeMapCanvas';
import { MapChatPanel, ChatTurnItem } from '../components/map/MapChatPanel';

interface MapDiscoveryProps {
  navigate: (path: string) => void;
  initialQuery?: string;
}

const STARTER_PROMPTS = [
  'Best cafes near me',
  'Pure veg under ₹400 within 2 km',
  'Cold coffee near CP open now',
  'Top rated cafes in Hudson Lane',
  'Wi-Fi work cafes under ₹500',
];

export const MapDiscovery: React.FC<MapDiscoveryProps> = ({
  navigate,
  initialQuery = '',
}) => {
  const { engine } = useDiscovery();
  const { currentLocation, detectLiveGps, isLocating, openLocationModal } =
    useLocationContext();

  const [restaurants, setRestaurants] = useState<Restaurant[]>(() =>
    engine.getAllRestaurants()
  );
  const [menuItems, setMenuItems] = useState<MenuItem[]>(() =>
    engine.getAllDishes()
  );

  const [promptInput, setPromptInput] = useState('');
  const [turns, setTurns] = useState<ChatTurnItem[]>([]);
  const [selectedMatch, setSelectedMatch] =
    useState<MapChatRestaurantMatch | null>(null);
  const [fitNonce, setFitNonce] = useState(1);
  const [flyToNonce, setFlyToNonce] = useState(0);
  const [mobileSheetMode, setMobileSheetMode] = useState<
    'map' | 'peek' | 'full'
  >('peek');

  const inputRef = useRef<HTMLInputElement | null>(null);
  const initializedRef = useRef(false);

  // Sync fresh Supabase data in background while seed engine works instantly on frame 1
  useEffect(() => {
    updatePageSeo({
      title: 'Interactive Cafe Map & Smart Discovery | Menu Maps Delhi NCR',
      description:
        'Explore 770+ verified Delhi NCR cafes on an interactive map. Ask any query to find nearby spots, ratings, walking distances, and real counter menu prices.',
      keywords: [
        'cafe map delhi',
        'restaurants near me map',
        'menu maps interactive map',
        'find cafes near me',
      ],
      canonicalUrl: 'https://menumaps.in/map',
      ogType: 'website',
    });

    let active = true;
    (async () => {
      try {
        const [freshRests, freshItems] = await Promise.all([
          api.getRestaurants(true),
          api.getMenuItems(),
        ]);
        if (!active) return;
        if (freshRests.length > 0) setRestaurants(freshRests);
        if (freshItems.length > 0)
          setMenuItems(freshItems.filter((i) => i.is_available));
      } catch {
        // Seed engine remains active
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const userCoords: GeoCoordinates | null = useMemo(() => {
    if (
      typeof currentLocation.latitude === 'number' &&
      typeof currentLocation.longitude === 'number'
    ) {
      return {
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
      };
    }
    return null;
  }, [currentLocation.latitude, currentLocation.longitude]);

  const latestTurn = turns[turns.length - 1] || null;
  const latestResponse = latestTurn?.response || null;

  const executePrompt = useCallback(
    (
      queryText: string,
      options?: {
        userLabel?: string;
        intentOverride?: MapPromptIntent | null;
        replaceLast?: boolean;
      }
    ) => {
      if (restaurants.length === 0) return;

      const prevIntent =
        options?.intentOverride !== undefined
          ? null
          : latestTurn?.response.intent || null;

      const response = runMapChatQuery({
        query: queryText,
        restaurants,
        menuItems,
        activeLocation: currentLocation,
        previousIntent: prevIntent,
        intentOverride: options?.intentOverride,
      });

      const newTurn: ChatTurnItem = {
        id: `turn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        userPrompt: options?.userLabel ?? queryText,
        response,
        timestamp: Date.now(),
      };

      setTurns((prev) =>
        options?.replaceLast && prev.length > 0
          ? [...prev.slice(0, -1), newTurn]
          : [...prev, newTurn]
      );
      setSelectedMatch(response.results[0] || null);
      setFitNonce((n) => n + 1);
    },
    [restaurants, menuItems, currentLocation, latestTurn]
  );

  // Run initial query once restaurants are ready
  useEffect(() => {
    if (initializedRef.current || restaurants.length === 0) return;
    initializedRef.current = true;

    const bootQuery = initialQuery.trim() || 'Best cafes near me';
    executePrompt(bootQuery, {
      userLabel: initialQuery.trim() ? initialQuery.trim() : '',
    });
  }, [restaurants.length, initialQuery, executePrompt]);

  // Re-evaluate latest turn automatically if user changes global GPS / locality
  useEffect(() => {
    if (!initializedRef.current || turns.length === 0) return;
    const currentLast = turns[turns.length - 1];
    if (!currentLast) return;

    // Only auto-refresh anchor when user did not explicitly pin another Delhi area inside prompt
    if (!currentLast.response.intent.targetLocationName) {
      executePrompt(currentLast.response.intent.rawQuery || 'Best cafes near me', {
        userLabel: currentLast.userPrompt,
        intentOverride: currentLast.response.intent,
        replaceLast: true,
      });
    }
  }, [currentLocation.id, currentLocation.latitude, currentLocation.longitude]);

  const handleSubmitPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = promptInput.trim();
    if (!trimmed) return;
    setPromptInput('');
    executePrompt(trimmed);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileSheetMode('peek');
    }
  };

  const handleRemoveChip = (turnId: string, chip: ActiveFilterChip) => {
    const turn = turns.find((t) => t.id === turnId);
    if (!turn) return;
    const nextIntent: MapPromptIntent = {
      ...turn.response.intent,
      amenities: [...turn.response.intent.amenities],
      cravingTerms: [...turn.response.intent.cravingTerms],
    };

    if (chip.key === 'locality') {
      delete nextIntent.targetLocationName;
      delete nextIntent.targetCoords;
      nextIntent.nearMeRequested = false;
    } else if (chip.key === 'radius') {
      delete nextIntent.radiusKm;
    } else if (chip.key === 'diet') {
      delete nextIntent.diet;
    } else if (chip.key === 'budget') {
      delete nextIntent.maxCostForTwo;
    } else if (chip.key === 'rating') {
      delete nextIntent.minRating;
    } else if (chip.key === 'open') {
      delete nextIntent.onlyOpenNow;
    } else if (chip.key === 'craving') {
      nextIntent.cravingTerms = [];
      delete nextIntent.rawCravingPhrase;
    } else if (chip.key === 'amenity' && chip.value) {
      nextIntent.amenities = nextIntent.amenities.filter((a) => a !== chip.value);
    }

    executePrompt(nextIntent.rawQuery || 'Cafes nearby', {
      userLabel: turn.userPrompt,
      intentOverride: nextIntent,
      replaceLast: true,
    });
  };

  const handleToggleQuickFilter = (
    filter: 'open' | 'veg' | 'budget' | 'top_rated' | 'wifi'
  ) => {
    if (!latestResponse) return;
    const nextIntent: MapPromptIntent = {
      ...latestResponse.intent,
      amenities: [...latestResponse.intent.amenities],
      cravingTerms: [...latestResponse.intent.cravingTerms],
    };

    if (filter === 'open') {
      nextIntent.onlyOpenNow = !nextIntent.onlyOpenNow;
    } else if (filter === 'veg') {
      nextIntent.diet = nextIntent.diet === 'veg' ? undefined : 'veg';
    } else if (filter === 'budget') {
      nextIntent.maxCostForTwo =
        nextIntent.maxCostForTwo === 400 ? undefined : 400;
    } else if (filter === 'top_rated') {
      nextIntent.minRating = nextIntent.minRating === 4.5 ? undefined : 4.5;
    } else if (filter === 'wifi') {
      nextIntent.amenities = nextIntent.amenities.includes('wifi')
        ? nextIntent.amenities.filter((a) => a !== 'wifi')
        : [...nextIntent.amenities, 'wifi'];
    }

    executePrompt(nextIntent.rawQuery, {
      userLabel: latestTurn?.userPrompt || '',
      intentOverride: nextIntent,
      replaceLast: true,
    });
  };

  const handleRadiusChange = (km: number | undefined) => {
    if (!latestResponse) return;
    const nextIntent: MapPromptIntent = {
      ...latestResponse.intent,
      amenities: [...latestResponse.intent.amenities],
      cravingTerms: [...latestResponse.intent.cravingTerms],
      radiusKm: km,
    };

    executePrompt(nextIntent.rawQuery, {
      userLabel: latestTurn?.userPrompt || '',
      intentOverride: nextIntent,
      replaceLast: true,
    });
  };

  const handleFocusOnMap = (match: MapChatRestaurantMatch) => {
    setSelectedMatch(match);
    setFlyToNonce((n) => n + 1);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileSheetMode('map');
    }
  };

  const handleResetChat = () => {
    setTurns([]);
    initializedRef.current = true;
    executePrompt('Best cafes near me', {
      userLabel: '',
      intentOverride: {
        rawQuery: 'Best cafes near me',
        nearMeRequested: true,
        amenities: [],
        cravingTerms: [],
        sortMode: 'relevance',
      },
    });
  };

  const activeIntent = latestResponse?.intent;
  const mapPins = latestResponse?.mapPins || [];
  const anchorCoords = latestResponse?.anchorCoords || {
    latitude: 28.6315,
    longitude: 77.2167,
  };

  return (
    <div className="relative w-full h-[calc(100dvh-64px-66px)] md:h-[calc(100dvh-72px)] bg-[#FAF8F5] overflow-hidden flex flex-col lg:flex-row">
      {/* ================================================================
          LEFT DESKTOP CONVERSATION & PROMPT SIDEBAR (hidden on < lg)
      ================================================================ */}
      <aside className="hidden lg:flex lg:w-[440px] xl:w-[475px] shrink-0 h-full flex-col bg-[#FAF8F5] border-r border-[#EAE5DD] z-20">
        {/* Sidebar Header */}
        <div className="px-4 py-3 bg-white border-b border-[#EAE5DD] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#EA580C] to-[#D8350F] text-white flex items-center justify-center shadow-sm shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h1 className="hd text-base font-bold text-[#1C1917] leading-tight truncate">
                Menu Maps Explorer
              </h1>
              <p className="text-[11px] font-semibold text-[#78716C] truncate">
                Instant local search · 0% markup menus
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetChat}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FAF8F5] hover:bg-stone-200/70 border border-[#E7E2DA] text-[11px] font-bold text-[#44403C] transition-colors cursor-pointer shrink-0"
            title="Start a fresh discovery chat"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>

        {/* Scrollable Chat History */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4">
          <MapChatPanel
            turns={turns}
            selectedRestaurantId={selectedMatch?.restaurant.id || null}
            onFocusOnMap={handleFocusOnMap}
            onOpenRestaurant={(slug) => navigate(`/${slug}`)}
            onOpenDish={(slug) => navigate(`/food/${slug}`)}
            onRemoveChip={handleRemoveChip}
            onQuickPrompt={(p) => executePrompt(p)}
            layoutVariant="sidebar"
          />
        </div>

        {/* Desktop Bottom Prompt Dock */}
        <div className="p-3 bg-white border-t border-[#EAE5DD] shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2">
            {STARTER_PROMPTS.map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => executePrompt(sp)}
                className="px-2.5 py-1 rounded-full bg-[#FAF8F5] hover:bg-[#FFF1ED] hover:text-[#D8350F] border border-[#E7E2DA] text-[11px] font-semibold text-[#57534E] whitespace-nowrap transition-colors shrink-0 cursor-pointer"
              >
                {sp}
              </button>
            ))}
          </div>

          <form
            onSubmit={handleSubmitPrompt}
            className="flex items-center gap-2 bg-[#FAF8F5] border border-[#E2DCD3] focus-within:border-[#EA580C] rounded-2xl p-1.5 pl-3.5 shadow-2xs transition-colors"
          >
            <input
              ref={inputRef}
              type="text"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              placeholder="Ask anything: e.g. 'best veg cafe under ₹400 within 2 km'..."
              className="flex-1 min-w-0 bg-transparent text-sm font-medium text-[#1C1917] placeholder:text-stone-400 outline-none"
            />
            <button
              type="submit"
              disabled={!promptInput.trim()}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#EA580C] hover:bg-[#D8350F] disabled:opacity-40 text-white transition-all active:scale-95 shrink-0 cursor-pointer"
              aria-label="Send query"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </aside>

      {/* ================================================================
          INTERACTIVE MAP STAGE (Full-screen on Mobile, Right Pane on Desktop)
      ================================================================ */}
      <div className="relative flex-1 h-full min-h-0">
        <CafeMapCanvas
          anchorCoords={anchorCoords}
          anchorLabel={latestResponse?.anchorLabel || 'Delhi NCR'}
          radiusKm={latestResponse?.effectiveRadiusKm || 4.5}
          pins={mapPins}
          selectedRestaurantId={selectedMatch?.restaurant.id || null}
          onSelectRestaurant={(match) => {
            setSelectedMatch(match);
            setFlyToNonce((n) => n + 1);
          }}
          fitNonce={fitNonce}
          flyToNonce={flyToNonce}
          hasCravingQuery={Boolean(activeIntent?.rawCravingPhrase)}
        />

        {/* Top Floating Quick Filters & Location / Radius Controls */}
        <div className="pointer-events-none absolute top-3 left-3 right-14 z-10 flex flex-col gap-2">
          <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {/* Location Switcher */}
            <button
              type="button"
              onClick={openLocationModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 backdrop-blur-md border border-[#E7E2DA] shadow-md text-xs font-bold text-[#1C1917] hover:border-[#EA580C] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-[#EA580C]" />
              <span className="max-w-[140px] truncate">
                {latestResponse?.anchorLabel || currentLocation.shortName}
              </span>
            </button>

            {/* Live GPS Detect */}
            <button
              type="button"
              onClick={() => detectLiveGps(false)}
              disabled={isLocating}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full backdrop-blur-md border shadow-md text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                currentLocation.isLiveGps
                  ? 'bg-[#0F766E] border-[#0F766E] text-white'
                  : 'bg-white/95 border-[#E7E2DA] text-[#0F766E] hover:bg-emerald-50'
              }`}
            >
              <Crosshair
                className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`}
              />
              <span>{isLocating ? 'Locating…' : 'Near Me'}</span>
            </button>

            {/* Radius Quick Selector */}
            <div className="inline-flex items-center p-0.5 rounded-full bg-white/95 backdrop-blur-md border border-[#E7E2DA] shadow-md shrink-0">
              {[
                { label: '1 km', val: 1 },
                { label: '2 km', val: 2 },
                { label: '5 km', val: 5 },
                { label: 'All', val: 25 },
              ].map((opt) => {
                const isActive =
                  Math.round(latestResponse?.effectiveRadiusKm || 0) === opt.val;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => handleRadiusChange(opt.val)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#1C1917] text-white'
                        : 'text-[#57534E] hover:text-[#1C1917]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Quick Toggle Filters */}
            <button
              type="button"
              onClick={() => handleToggleQuickFilter('open')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full backdrop-blur-md border shadow-md text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeIntent?.onlyOpenNow
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white/95 border-[#E7E2DA] text-[#44403C]'
              }`}
            >
              <Clock className="w-3 h-3" />
              <span>Open Now</span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleQuickFilter('veg')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full backdrop-blur-md border shadow-md text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeIntent?.diet === 'veg'
                  ? 'bg-emerald-700 border-emerald-700 text-white'
                  : 'bg-white/95 border-[#E7E2DA] text-[#44403C]'
              }`}
            >
              <Leaf className="w-3 h-3" />
              <span>Pure Veg</span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleQuickFilter('budget')}
              className={`px-3 py-1.5 rounded-full backdrop-blur-md border shadow-md text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeIntent?.maxCostForTwo === 400
                  ? 'bg-[#EA580C] border-[#EA580C] text-white'
                  : 'bg-white/95 border-[#E7E2DA] text-[#44403C]'
              }`}
            >
              Under ₹400
            </button>

            <button
              type="button"
              onClick={() => handleToggleQuickFilter('top_rated')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full backdrop-blur-md border shadow-md text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeIntent?.minRating === 4.5
                  ? 'bg-[#EA580C] border-[#EA580C] text-white'
                  : 'bg-white/95 border-[#E7E2DA] text-[#44403C]'
              }`}
            >
              <Star className="w-3 h-3 fill-current" />
              <span>4.5+</span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleQuickFilter('wifi')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full backdrop-blur-md border shadow-md text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeIntent?.amenities.includes('wifi')
                  ? 'bg-[#1C1917] border-[#1C1917] text-white'
                  : 'bg-white/95 border-[#E7E2DA] text-[#44403C]'
              }`}
            >
              <Wifi className="w-3 h-3" />
              <span>Wi-Fi</span>
            </button>
          </div>
        </div>

        {/* Desktop Floating Selected Pin Preview Card */}
        {selectedMatch && (
          <div className="hidden lg:block absolute bottom-5 left-5 z-10 w-[370px] bg-white/95 backdrop-blur-md rounded-2xl border border-[#EAE5DD] shadow-[0_18px_50px_rgba(28,25,23,0.18)] p-3.5 animate-fade-in">
            <button
              type="button"
              onClick={() => setSelectedMatch(null)}
              className="absolute top-2.5 right-2.5 p-1 rounded-full bg-stone-100 hover:bg-stone-200 text-[#57534E] cursor-pointer"
              aria-label="Dismiss preview"
            >
              <X className="w-3.5 h-3.5" />
            </button>

            <div className="flex gap-3 items-start pr-5">
              <img
                src={
                  selectedMatch.restaurant.cover_image_url ||
                  'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=400&auto=format&fit=crop&q=80'
                }
                alt={selectedMatch.restaurant.name}
                className="w-20 h-20 rounded-xl object-cover shrink-0 bg-stone-200 border border-[#EAE5DD]"
              />
              <div className="min-w-0 flex-1">
                <h3 className="font-extrabold text-sm text-[#1C1917] truncate">
                  {selectedMatch.restaurant.name}
                </h3>
                <p className="text-xs font-medium text-[#78716C] truncate mt-0.5">
                  {selectedMatch.restaurant.landmark ||
                    selectedMatch.restaurant.city_area ||
                    selectedMatch.restaurant.city}
                </p>

                <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs font-bold">
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[11px]">
                    <Star className="w-3 h-3 fill-current" />
                    {(
                      selectedMatch.restaurant.rating_avg ||
                      selectedMatch.restaurant.rating ||
                      4.4
                    ).toFixed(1)}
                  </span>
                  {selectedMatch.distanceKm !== null && (
                    <span className="text-[#0F766E]">
                      {selectedMatch.distanceKm.toFixed(1)} km
                    </span>
                  )}
                  <span className="text-[#1C1917]">
                    ₹{selectedMatch.restaurant.average_cost_for_two || 400} for 2
                  </span>
                </div>
              </div>
            </div>

            {selectedMatch.matchedDishes.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {selectedMatch.matchedDishes.slice(0, 2).map((d) => (
                  <span
                    key={d.id}
                    className="px-2 py-0.5 rounded-lg bg-[#FAF8F5] border border-[#E7E2DA] text-[11px] font-semibold text-[#1C1917]"
                  >
                    {d.name}{' '}
                    <strong className="text-[#EA580C]">₹{d.price}</strong>
                  </span>
                ))}
              </div>
            )}

            <div className="mt-3 flex items-center gap-2">
              <a
                href={getGoogleMapsDirectionsUrl(
                  selectedMatch.restaurant.latitude,
                  selectedMatch.restaurant.longitude,
                  selectedMatch.restaurant.name,
                  userCoords
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#FAF8F5] hover:bg-stone-200/70 border border-[#E7E2DA] text-xs font-bold text-[#1C1917] transition-colors"
              >
                <Navigation className="w-3.5 h-3.5 text-[#0F766E]" />
                Directions
              </a>
              <button
                type="button"
                onClick={() => navigate(`/${selectedMatch.restaurant.slug}`)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#EA580C] hover:bg-[#D8350F] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Open Menu
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* ================================================================
            MOBILE INTERACTIVE CHAT DRAWER & BOTTOM PROMPT BAR (< lg)
        ================================================================ */}
        <div className="lg:hidden absolute inset-x-0 bottom-0 z-20 flex flex-col pointer-events-none">
          {/* Selected Pin Card when Drawer is minimized in Map-only mode */}
          {mobileSheetMode === 'map' && selectedMatch && (
            <div className="pointer-events-auto mx-3 mb-2 bg-white/95 backdrop-blur-md rounded-2xl border border-[#EAE5DD] shadow-xl p-2.5 flex items-center gap-2.5">
              <img
                src={
                  selectedMatch.restaurant.cover_image_url ||
                  'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=300&auto=format&fit=crop&q=75'
                }
                alt={selectedMatch.restaurant.name}
                className="w-14 h-14 rounded-xl object-cover shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <p className="font-extrabold text-xs text-[#1C1917] truncate">
                    {selectedMatch.restaurant.name}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelectedMatch(null)}
                    className="p-0.5 text-stone-400"
                    aria-label="Close card"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[11px] font-semibold text-[#0F766E] mt-0.5">
                  ★ {(selectedMatch.restaurant.rating_avg || 4.4).toFixed(1)} ·{' '}
                  {selectedMatch.distanceKm !== null
                    ? `${selectedMatch.distanceKm.toFixed(1)} km · `
                    : ''}
                  ₹{selectedMatch.restaurant.average_cost_for_two || 400} for 2
                </p>
                <div className="flex items-center gap-2 mt-1.5">
                  <button
                    type="button"
                    onClick={() => navigate(`/${selectedMatch.restaurant.slug}`)}
                    className="px-2.5 py-1 rounded-lg bg-[#EA580C] text-white text-[11px] font-bold"
                  >
                    View Menu
                  </button>
                  <a
                    href={getGoogleMapsDirectionsUrl(
                      selectedMatch.restaurant.latitude,
                      selectedMatch.restaurant.longitude,
                      selectedMatch.restaurant.name,
                      userCoords
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-[#FAF8F5] border border-[#E7E2DA] text-[#1C1917] text-[11px] font-bold"
                  >
                    Directions
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* Expandable Sheet Container */}
          <div className="pointer-events-auto bg-[#FAF8F5]/95 backdrop-blur-xl border-t border-[#E5DFD6] rounded-t-3xl shadow-[0_-12px_36px_rgba(28,25,23,0.16)] flex flex-col">
            {/* Sheet Mode Bar */}
            <div className="px-3.5 pt-2 pb-1.5 flex items-center justify-between gap-2 border-b border-[#EFEAE2]">
              <button
                type="button"
                onClick={() =>
                  setMobileSheetMode((m) =>
                    m === 'map' ? 'peek' : m === 'peek' ? 'full' : 'map'
                  )
                }
                className="flex items-center gap-1.5 text-xs font-extrabold text-[#1C1917] cursor-pointer"
              >
                <span className="w-2 h-2 rounded-full bg-[#EA580C]" />
                <span>
                  {latestResponse
                    ? `${latestResponse.totalMatchedCount} Cafes Found`
                    : 'Cafe Map'}
                </span>
                {mobileSheetMode === 'full' ? (
                  <ChevronDown className="w-4 h-4 text-[#78716C]" />
                ) : (
                  <ChevronUp className="w-4 h-4 text-[#78716C]" />
                )}
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setMobileSheetMode(
                      mobileSheetMode === 'map' ? 'peek' : 'map'
                    )
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                    mobileSheetMode === 'map'
                      ? 'bg-[#1C1917] text-white'
                      : 'bg-white border border-[#E7E2DA] text-[#44403C]'
                  }`}
                >
                  <MapIcon className="w-3 h-3" />
                  Map
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setMobileSheetMode(
                      mobileSheetMode === 'full' ? 'peek' : 'full'
                    )
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                    mobileSheetMode === 'full'
                      ? 'bg-[#EA580C] text-white'
                      : 'bg-white border border-[#E7E2DA] text-[#44403C]'
                  }`}
                >
                  <MessageSquare className="w-3 h-3" />
                  {mobileSheetMode === 'full' ? 'Compact' : 'Full Chat'}
                </button>
              </div>
            </div>

            {/* Chat Results Body */}
            {mobileSheetMode !== 'map' && (
              <div
                className={`overflow-y-auto px-3 py-2.5 transition-all ${
                  mobileSheetMode === 'full' ? 'max-h-[54dvh]' : 'max-h-[270px]'
                }`}
              >
                <MapChatPanel
                  turns={mobileSheetMode === 'full' ? turns : turns.slice(-1)}
                  selectedRestaurantId={selectedMatch?.restaurant.id || null}
                  onFocusOnMap={handleFocusOnMap}
                  onOpenRestaurant={(slug) => navigate(`/${slug}`)}
                  onOpenDish={(slug) => navigate(`/food/${slug}`)}
                  onRemoveChip={handleRemoveChip}
                  onQuickPrompt={(p) => executePrompt(p)}
                  layoutVariant={mobileSheetMode === 'full' ? 'sidebar' : 'sheet'}
                />
              </div>
            )}

            {/* Mobile Bottom Prompt Input */}
            <div className="px-3 py-2 bg-white border-t border-[#EFEAE2]">
              <form
                onSubmit={handleSubmitPrompt}
                className="flex items-center gap-2 bg-[#FAF8F5] border border-[#E2DCD3] focus-within:border-[#EA580C] rounded-2xl p-1 pl-3"
              >
                <Sparkles className="w-4 h-4 text-[#EA580C] shrink-0" />
                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  placeholder="Ask: 'best cafe near me', 'pure veg under ₹300'..."
                  className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm font-medium text-[#1C1917] placeholder:text-stone-400 outline-none py-1.5"
                />
                <button
                  type="submit"
                  disabled={!promptInput.trim()}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#EA580C] hover:bg-[#D8350F] disabled:opacity-40 text-white shrink-0"
                  aria-label="Send query"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
