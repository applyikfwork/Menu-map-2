import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  MapPin,
  Train,
  Utensils,
  ShieldCheck,
  Sparkles,
  Wifi,
  Leaf,
  IndianRupee,
  HelpCircle,
  ArrowUpDown,
  Map as MapIcon,
  ArrowRight,
} from 'lucide-react';
import { useDiscovery } from '../context/DiscoveryContext';
import { loadMasterSeedData } from '../lib/supabase';
import { resolveHubByPath } from '../lib/seo/programmaticHubs';
import { buildHubSchema, updatePageSeo } from '../lib/seo';
import { RestaurantCard } from '../components/RestaurantCard';
import { FoodItemCard } from '../components/FoodItemCard';

interface ProgrammaticHubPageProps {
  pathname: string;
  navigate: (path: string) => void;
}

export const ProgrammaticHubPage: React.FC<ProgrammaticHubPageProps> = ({
  pathname,
  navigate,
}) => {
  const { engine } = useDiscovery();
  const [sortBy, setSortBy] = useState<'rating' | 'cost_low' | 'cost_high'>('rating');
  const [visibleCount, setVisibleCount] = useState(24);
  const [hydratedTick, setHydratedTick] = useState(0);
  const [loadingSeed, setLoadingSeed] = useState(engine.getAllRestaurants().length < 50);

  useEffect(() => {
    setVisibleCount(24);
    if (engine.getAllRestaurants().length < 50) {
      setLoadingSeed(true);
      loadMasterSeedData()
        .then(() => setHydratedTick((t) => t + 1))
        .catch(() => {})
        .finally(() => setLoadingSeed(false));
    } else {
      setLoadingSeed(false);
    }
  }, [pathname, engine]);

  const hubData = useMemo(() => {
    const restaurants = engine.getAllRestaurants();
    const dishes = engine.getAllDishes();
    return resolveHubByPath(pathname, restaurants, dishes);
  }, [pathname, engine, hydratedTick]);

  useEffect(() => {
    if (!hubData) {
      if (!loadingSeed) {
        updatePageSeo({
          title: 'Directory Hub Not Found | Menu Maps Delhi NCR',
          description: 'Explore verified cafes, counter menus, and neighborhood guides across Delhi NCR.',
          noIndex: true,
        });
      }
      return;
    }

    updatePageSeo({
      title: hubData.title,
      description: hubData.metaDescription,
      keywords: hubData.keywords,
      canonicalUrl: hubData.canonicalUrl,
      ogType: 'website',
      noIndex: !hubData.isIndexable,
      jsonLd: buildHubSchema(hubData),
    });
  }, [hubData, loadingSeed]);

  const sortedRestaurants = useMemo(() => {
    if (!hubData) return [];
    const list = [...hubData.restaurants];
    if (sortBy === 'cost_low') {
      list.sort((a, b) => (a.average_cost_for_two || 450) - (b.average_cost_for_two || 450));
    } else if (sortBy === 'cost_high') {
      list.sort((a, b) => (b.average_cost_for_two || 450) - (a.average_cost_for_two || 450));
    } else {
      list.sort(
        (a, b) => (b.rating_avg || b.rating || 4.3) - (a.rating_avg || a.rating || 4.3)
      );
    }
    return list;
  }, [hubData, sortBy]);

  if (loadingSeed && !hubData) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] py-16 px-4 flex flex-col items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#FF5A36] border-t-transparent animate-spin mb-3" />
        <p className="text-xs font-semibold text-[#78716C]">Loading verified counter menus…</p>
      </div>
    );
  }

  if (!hubData) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] py-16 px-4 text-center">
        <div className="max-w-lg mx-auto bg-white rounded-3xl border border-[#EAE5DD] p-8 space-y-4">
          <MapPin className="w-10 h-10 text-[#FF5A36] mx-auto" />
          <h1 className="font-heading text-2xl font-bold text-[#1C1917]">
            Locality or Dish Hub Not Found
          </h1>
          <p className="text-sm text-[#57534E]">
            Browse all 770+ verified restaurants or explore interactive Delhi NCR neighborhoods below.
          </p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/restaurants')}
              className="px-5 py-2.5 rounded-2xl bg-[#FF5A36] text-white text-xs font-bold cursor-pointer"
            >
              Browse All Restaurants
            </button>
            <button
              type="button"
              onClick={() => navigate('/map')}
              className="px-5 py-2.5 rounded-2xl bg-[#FAF8F5] border border-[#EAE5DD] text-[#1C1917] text-xs font-bold cursor-pointer"
            >
              Open Map Explorer
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isDishFocused = hubData.kind === 'dish_city' || hubData.kind === 'dish_area';

  return (
    <div className="min-h-screen bg-[#FAF8F5] py-6 sm:py-10 px-4 sm:px-6">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-[#78716C]">
          {hubData.breadcrumbs.map((crumb, idx) => {
            const rel = crumb.url.replace('https://menumaps.in', '') || '/';
            const isLast = idx === hubData.breadcrumbs.length - 1;
            return (
              <React.Fragment key={crumb.url}>
                {idx > 0 && <ChevronRight className="w-3 h-3 shrink-0" />}
                {isLast ? (
                  <span className="font-semibold text-[#1C1917]">{crumb.name}</span>
                ) : (
                  <a
                    href={rel}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(rel);
                    }}
                    className="hover:text-[#FF5A36] transition-colors"
                  >
                    {crumb.name}
                  </a>
                )}
              </React.Fragment>
            );
          })}
        </nav>

        {/* Hero / First-100-Words Local Answer Header */}
        <header className="bg-white rounded-3xl border border-[#EAE5DD] p-6 sm:p-9 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#0F766E] text-[11px] font-bold uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{hubData.badge} · 0% Delivery Markup</span>
            </span>

            <button
              type="button"
              onClick={() =>
                navigate(
                  `/map?q=${encodeURIComponent(
                    hubData.area ? hubData.area.shortName : hubData.dishTopic?.label || 'cafes'
                  )}`
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#FAF8F5] hover:bg-orange-50 border border-[#EAE5DD] text-xs font-bold text-[#1C1917] cursor-pointer transition-colors"
            >
              <MapIcon className="w-3.5 h-3.5 text-[#FF5A36]" />
              <span>Open on Map</span>
            </button>
          </div>

          <h1 className="font-heading text-2xl sm:text-4xl font-extrabold text-[#1C1917] leading-tight tracking-tight">
            {hubData.h1}
          </h1>

          <p className="text-sm sm:text-base text-[#44403C] leading-relaxed max-w-4xl">
            {hubData.introParagraph}
          </p>

          {/* Local Quantitative Benchmark Strip (Anti-Doorway Rich Metrics) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div className="rounded-2xl bg-[#FAF8F5] border border-[#EAE5DD] p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C] flex items-center gap-1">
                <Utensils className="w-3 h-3 text-[#FF5A36]" />
                <span>Verified Spots</span>
              </div>
              <div className="mt-1 text-lg sm:text-xl font-extrabold text-[#1C1917]">
                {hubData.stats.venueCount} Cafes
              </div>
              <div className="text-[11px] text-[#0F766E] font-semibold">
                {hubData.stats.dishCount} indexed counter dishes
              </div>
            </div>

            <div className="rounded-2xl bg-[#FAF8F5] border border-[#EAE5DD] p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C] flex items-center gap-1">
                <IndianRupee className="w-3 h-3 text-[#0F766E]" />
                <span>Budget Range</span>
              </div>
              <div className="mt-1 text-lg sm:text-xl font-extrabold text-[#1C1917]">
                ₹{hubData.stats.minCostForTwo}–₹{hubData.stats.avgCostForTwo}
              </div>
              <div className="text-[11px] text-[#78716C]">
                Avg ₹{hubData.stats.avgCostForTwo} for two
              </div>
            </div>

            <div className="rounded-2xl bg-[#FAF8F5] border border-[#EAE5DD] p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C] flex items-center gap-1">
                <Train className="w-3 h-3 text-blue-600" />
                <span>Nearest Transit</span>
              </div>
              <div className="mt-1 text-sm sm:text-base font-bold text-[#1C1917] truncate">
                {hubData.stats.nearestMetroLabel}
              </div>
              <div className="text-[11px] text-[#78716C]">Walkable access</div>
            </div>

            <div className="rounded-2xl bg-[#FAF8F5] border border-[#EAE5DD] p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C] flex items-center gap-1">
                <Wifi className="w-3 h-3 text-amber-600" />
                <span>Amenities</span>
              </div>
              <div className="mt-1 text-sm sm:text-base font-bold text-[#1C1917] flex items-center gap-2">
                <span>{hubData.stats.wifiCount} Wi-Fi</span>
                <span>·</span>
                <span className="inline-flex items-center gap-0.5 text-[#0F766E]">
                  <Leaf className="w-3.5 h-3.5" />
                  {hubData.stats.pureVegCount} Veg
                </span>
              </div>
              <div className="text-[11px] text-[#78716C]">
                {hubData.stats.cheapestHighlight
                  ? `From ₹${hubData.stats.cheapestHighlight.price} dish`
                  : 'Counter rates verified'}
              </div>
            </div>
          </div>

          {/* Horizontal Related Intent Switcher Chips */}
          {hubData.relatedLinks.length > 0 && (
            <div className="pt-2 flex flex-wrap gap-2">
              {hubData.relatedLinks.map((chip) => (
                <a
                  key={chip.path}
                  href={chip.path}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(chip.path);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FAF8F5] hover:bg-orange-50 border border-[#EAE5DD] hover:border-[#FF5A36]/40 text-xs font-semibold text-[#1C1917] transition-colors"
                >
                  <span>{chip.label}</span>
                </a>
              ))}
            </div>
          )}
        </header>

        {/* Dish Grid First on /best/* Pages */}
        {isDishFocused && hubData.dishes.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-xl sm:text-2xl font-bold text-[#1C1917]">
                Top Counter-Priced {hubData.dishTopic?.label || 'Dishes'} ({hubData.dishes.length})
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {hubData.dishes.slice(0, visibleCount).map(({ dish, restaurant }) => (
                <FoodItemCard
                  key={`${dish.id}-${restaurant.id}`}
                  item={dish}
                  restaurant={restaurant}
                  navigate={navigate}
                />
              ))}
            </div>
          </section>
        )}

        {/* Verified Venues Directory Grid */}
        {sortedRestaurants.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-heading text-xl sm:text-2xl font-bold text-[#1C1917]">
                {isDishFocused
                  ? `Where to Order (${sortedRestaurants.length} Verified Cafes)`
                  : `All Matching Venues (${sortedRestaurants.length})`}
              </h2>
              <div className="flex items-center gap-2 text-xs">
                <ArrowUpDown className="w-3.5 h-3.5 text-[#78716C]" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  aria-label="Sort matching venues"
                  className="bg-white border border-[#EAE5DD] rounded-xl px-3 py-1.5 font-semibold text-[#1C1917] outline-none"
                >
                  <option value="rating">Top Rated First</option>
                  <option value="cost_low">Lowest Cost for Two</option>
                  <option value="cost_high">Highest Cost for Two</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {sortedRestaurants.slice(0, visibleCount).map((rest) => (
                <RestaurantCard
                  key={rest.id}
                  restaurant={rest}
                  navigate={navigate}
                  layout="horizontal"
                />
              ))}
            </div>

            {sortedRestaurants.length > visibleCount && (
              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((v) => v + 24)}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#1C1917] hover:bg-stone-800 text-white text-xs font-bold cursor-pointer"
                >
                  <span>Load More ({sortedRestaurants.length - visibleCount} remaining)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </section>
        )}

        {/* Featured Counter Dishes for Area / Metro Hubs */}
        {!isDishFocused && hubData.dishes.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-xl sm:text-2xl font-bold text-[#1C1917] flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#FF5A36]" />
                <span>Popular Counter Dishes &amp; Real Prices Nearby</span>
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {hubData.dishes.slice(0, 9).map(({ dish, restaurant }) => (
                <FoodItemCard
                  key={`${dish.id}-${restaurant.id}`}
                  item={dish}
                  restaurant={restaurant}
                  navigate={navigate}
                />
              ))}
            </div>
          </section>
        )}

        {/* Visible FAQ Accordion Matching FAQPage JSON-LD */}
        <section className="bg-white rounded-3xl border border-[#EAE5DD] p-6 sm:p-8 space-y-4">
          <h2 className="font-heading text-xl font-bold text-[#1C1917] flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-[#FF5A36]" />
            <span>Quick Local Answers</span>
          </h2>
          <div className="space-y-4">
            {hubData.faqs.map((fq, idx) => (
              <div key={idx} className="pb-4 border-b border-[#F5F1EB] last:border-b-0 last:pb-0">
                <h3 className="font-bold text-sm text-[#1C1917] mb-1">{fq.q}</h3>
                <p className="text-sm text-[#57534E] leading-relaxed">{fq.a}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
