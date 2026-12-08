/**
 * Programmatic SEO Hub Engine for Menu Maps (menumaps.in)
 * Maps 3-layer pre-visit dining intent formulas onto strict one-intent-per-URL hubs:
 *   1. /explore/:areaSlug
 *   2. /explore/:areaSlug/:filterSlug  (Wi-Fi, Pure Veg, Rooftop, Under ₹500, Late Night, Family, etc.)
 *   3. /near-metro/:stationSlug        (Delhi Metro & Campus Landmark Hubs)
 *   4. /best/:dishSlug & /best/:dishSlug/in-:areaSlug
 *
 * Enforces an anti-doorway quality gate (>= 3 verified matches) + dynamic local statistics
 * so every indexed page delivers authentic counter-price intelligence.
 */

import { MenuItem, Restaurant } from '../../types/database';
import { DELHI_LOCATIONS, DelhiLocation } from '../delhiLocationsData';
import { DELHI_METRO_STATIONS, DelhiMetroStation } from '../delhiGroundData';
import { calculateDistanceKm } from '../location';
import { slugify } from '../slugify';

export const MIN_HUB_MATCH_THRESHOLD = 3;
export const MAX_DISH_AREA_HUBS = 120;
export const MAX_METRO_HUBS = 80;
export const SEO_YEAR = 2026;

export type ProgrammaticHubKind =
  | 'area'
  | 'area_filter'
  | 'metro'
  | 'dish_city'
  | 'dish_area';

export interface AreaIntentFilter {
  slug: string;
  label: string;
  shortLabel: string;
  badge: string;
  h1Template: (areaName: string) => string;
  titleTemplate: (areaName: string, count: number) => string;
  descTemplate: (areaName: string, count: number, minCost: number, metro: string) => string;
  match: (r: Restaurant, restaurantDishes?: MenuItem[]) => boolean;
}

export interface DishSpecialtyTopic {
  slug: string;
  label: string;
  pluralLabel: string;
  badge: string;
  regex: RegExp;
  dietaryCheck?: (item: MenuItem, r?: Restaurant) => boolean;
  maxPrice?: number;
  maxCostForTwo?: number;
  h1City: string;
  h1AreaTemplate: (areaName: string) => string;
}

export interface HubStatSummary {
  venueCount: number;
  dishCount: number;
  avgCostForTwo: number;
  minCostForTwo: number;
  minDishPrice: number;
  maxDishPrice: number;
  wifiCount: number;
  pureVegCount: number;
  lateNightCount: number;
  nearestMetroLabel: string;
  cheapestHighlight?: { name: string; price: number; restaurantName: string; dishSlug: string };
}

export interface HubFaqItem {
  q: string;
  a: string;
}

export interface HubLinkChip {
  label: string;
  path: string;
  badge?: string;
}

export interface ResolvedHubData {
  path: string;
  canonicalUrl: string;
  kind: ProgrammaticHubKind;
  isIndexable: boolean;
  title: string;
  h1: string;
  metaDescription: string;
  introParagraph: string;
  badge: string;
  keywords: string[];
  area?: DelhiLocation;
  filter?: AreaIntentFilter;
  metro?: DelhiMetroStation & { slug: string };
  dishTopic?: DishSpecialtyTopic;
  stats: HubStatSummary;
  restaurants: Restaurant[];
  dishes: Array<{ dish: MenuItem; restaurant: Restaurant }>;
  faqs: HubFaqItem[];
  breadcrumbs: Array<{ name: string; url: string }>;
  relatedLinks: HubLinkChip[];
}

export interface HubOpportunityItem {
  path: string;
  label: string;
  kind: ProgrammaticHubKind;
  currentCount: number;
  needed: number;
  reason: string;
}

// ============================================================================
// HELPER UTILITIES
// ============================================================================

const venueBlobCache = new WeakMap<Restaurant, string>();

function getVenueBlob(r: Restaurant): string {
  const cached = venueBlobCache.get(r);
  if (cached !== undefined) return cached;
  const blob = [
    r.name,
    r.short_description,
    r.long_description,
    r.city_area,
    r.landmark,
    r.metro_station,
    ...(r.cuisine_types || []),
    ...(r.meal_types || []),
    ...(r.facilities || []),
    ...(r.dietary_options || []),
    ...(r.best_for_tags || []),
    ...(r.ambience_tags || []),
    ...(r.nearby_landmarks || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  venueBlobCache.set(r, blob);
  return blob;
}

function parseClosingHour24(closeStr?: string): number {
  if (!closeStr) return 22;
  const s = closeStr.trim().toUpperCase();
  const match = s.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/);
  if (!match) return 22;
  let hr = parseInt(match[1], 10);
  const ampm = match[3];
  if (ampm === 'PM' && hr < 12) hr += 12;
  if (ampm === 'AM' && hr === 12) hr = 24;
  else if (ampm === 'AM' && hr <= 4) hr += 24; // e.g., 1:00 AM => 25
  return hr;
}

function parseOpeningHour24(openStr?: string): number {
  if (!openStr) return 11;
  const s = openStr.trim().toUpperCase();
  const match = s.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/);
  if (!match) return 11;
  let hr = parseInt(match[1], 10);
  const ampm = match[3];
  if (ampm === 'PM' && hr < 12) hr += 12;
  if (ampm === 'AM' && hr === 12) hr = 0;
  return hr;
}

export function isLateNightVenue(r: Restaurant): boolean {
  if (r.meal_types?.includes('Late Night')) return true;
  if (r.opening_hours && typeof r.opening_hours === 'object') {
    for (const day of Object.values(r.opening_hours)) {
      if (day && !day.is_closed && parseClosingHour24(day.close) >= 24) {
        return true;
      }
    }
  }
  return /late.?night|midnight|24\s*hour|post.?11/i.test(getVenueBlob(r));
}

export function isBreakfastEarlyVenue(r: Restaurant): boolean {
  if (r.meal_types?.includes('Breakfast')) return true;
  if (r.opening_hours && typeof r.opening_hours === 'object') {
    for (const day of Object.values(r.opening_hours)) {
      if (day && !day.is_closed && parseOpeningHour24(day.open) <= 9) {
        return true;
      }
    }
  }
  return /breakfast|early\s*morning|chole\s*bhature|chai|paratha|south\s*indian/i.test(getVenueBlob(r));
}

export function isPureVegVenue(r: Restaurant): boolean {
  if (r.dietary_options?.includes('Pure Veg')) return true;
  return /pure\s*veg|100%\s*veg|jain\s*friendly/i.test(getVenueBlob(r));
}

export function isWifiWorkVenue(r: Restaurant): boolean {
  if (r.wifi_available || r.plug_points_available) return true;
  return /wi-?fi|plug|socket|laptop|remote\s*work|study|cowork/i.test(getVenueBlob(r));
}

export function restaurantMatchesArea(r: Restaurant, loc: DelhiLocation): boolean {
  if (typeof r.latitude === 'number' && typeof r.longitude === 'number') {
    const dist = calculateDistanceKm(r.latitude, r.longitude, loc.latitude, loc.longitude);
    if (dist <= 3.2) return true;
  }
  const blob = [r.city_area, r.city, r.address_line1, r.landmark, ...(r.nearby_landmarks || [])]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const areaTokens = [loc.shortName.toLowerCase(), loc.id.replace(/-/g, ' ')];
  return areaTokens.some((tok) => tok.length >= 3 && blob.includes(tok));
}

export function findNearestAreaHub(r: Restaurant): DelhiLocation {
  const blob = [r.city_area, r.city, r.address_line1, r.landmark].filter(Boolean).join(' ').toLowerCase();
  for (const loc of DELHI_LOCATIONS) {
    if (blob.includes(loc.shortName.toLowerCase()) || blob.includes(loc.id.replace(/-/g, ' '))) {
      return loc;
    }
  }
  if (typeof r.latitude === 'number' && typeof r.longitude === 'number') {
    let best = DELHI_LOCATIONS[0];
    let bestDist = Infinity;
    for (const loc of DELHI_LOCATIONS) {
      const d = calculateDistanceKm(r.latitude, r.longitude, loc.latitude, loc.longitude);
      if (d < bestDist) {
        bestDist = d;
        best = loc;
      }
    }
    return best;
  }
  return DELHI_LOCATIONS[0];
}

export function findNearestStationObj(r: Restaurant): (DelhiMetroStation & { slug: string; distanceKm: number }) | null {
  if (typeof r.latitude !== 'number' || typeof r.longitude !== 'number') return null;
  let best = DELHI_METRO_STATIONS[0];
  let bestDist = Infinity;
  for (const st of DELHI_METRO_STATIONS) {
    const d = calculateDistanceKm(r.latitude, r.longitude, st.latitude, st.longitude);
    if (d < bestDist) {
      bestDist = d;
      best = st;
    }
  }
  return { ...best, slug: slugify(best.name), distanceKm: bestDist };
}

// ============================================================================
// 1. RESTAURANT & DISCOVERY INTENT FILTERS (Layer 1 Keyword Matrix)
// ============================================================================

export const AREA_INTENT_FILTERS: AreaIntentFilter[] = [
  {
    slug: 'wifi-and-plug-points',
    label: 'Cafes with Wi-Fi & Plug Points',
    shortLabel: 'Wi-Fi & Work',
    badge: 'Remote Work & Study',
    h1Template: (a) => `Best Cafes in ${a} with Wi-Fi & Plug Points`,
    titleTemplate: (a, c) => `Best Cafes in ${a} with Wi-Fi & Plug Points (${c} Verified Menus ${SEO_YEAR}) | Menu Maps`,
    descTemplate: (a, c, minCost, metro) =>
      `Work or study without high markups. Compare ${c} verified cafes in ${a} with Wi-Fi, plug points, real counter coffee prices from ₹${minCost} for two, near ${metro}.`,
    match: (r) => isWifiWorkVenue(r),
  },
  {
    slug: 'affordable-family-restaurants',
    label: 'Affordable Family Restaurants',
    shortLabel: 'Family Dining',
    badge: 'Group Dine-In',
    h1Template: (a) => `Affordable Family Restaurants in ${a} with Counter Menus`,
    titleTemplate: (a, c) => `Affordable Family Restaurants in ${a} (${c} Real Menus & Prices ${SEO_YEAR}) | Menu Maps`,
    descTemplate: (a, c, minCost, metro) =>
      `Compare ${c} family-friendly dine-in restaurants in ${a} starting at ₹${minCost} for two. View authentic table menus, North Indian platters & timings near ${metro}.`,
    match: (r) =>
      (r.average_cost_for_two || 500) <= 1000 &&
      r.dine_in_available !== false &&
      /family|multi|indian|dining|thali|seating|veg|tandoor/i.test(getVenueBlob(r)),
  },
  {
    slug: 'rooftop-cafes',
    label: 'Rooftop Cafes with Price',
    shortLabel: 'Rooftop Cafes',
    badge: 'Skyline & Terrace',
    h1Template: (a) => `Rooftop Cafes in ${a} with Verified Menu Prices`,
    titleTemplate: (a, c) => `Rooftop Cafes in ${a} with Price (${c} Terrace & Sky Menus ${SEO_YEAR}) | Menu Maps`,
    descTemplate: (a, c, minCost, metro) =>
      `Explore ${c} rooftop & open-air terrace cafes in ${a} from ₹${minCost} for two. Check authentic counter menus, ambience photos & hours near ${metro}.`,
    match: (r) => /rooftop|terrace|open.?air|sky|deck|balcony|view/i.test(getVenueBlob(r)),
  },
  {
    slug: 'pure-veg',
    label: 'Pure Veg Restaurants',
    shortLabel: 'Pure Veg',
    badge: '100% Vegetarian',
    h1Template: (a) => `Pure Veg Restaurants in ${a} – Verified Counter Menus`,
    titleTemplate: (a, c) => `Pure Veg Restaurants in ${a} (${c} 100% Veg Menus & Prices ${SEO_YEAR}) | Menu Maps`,
    descTemplate: (a, c, minCost, metro) =>
      `Discover ${c} strictly Pure Veg & Jain-friendly restaurants and cafes in ${a} from ₹${minCost} for two. Real counter rates with 0% delivery markup near ${metro}.`,
    match: (r) => isPureVegVenue(r),
  },
  {
    slug: 'late-night',
    label: 'Late Night Restaurants Open Now',
    shortLabel: 'Late Night',
    badge: 'Open Post 11 PM',
    h1Template: (a) => `Late Night Restaurants & Cafes Open Late in ${a}`,
    titleTemplate: (a, c) => `Late Night Restaurants in ${a} (${c} Open Late Menus ${SEO_YEAR}) | Menu Maps`,
    descTemplate: (a, c, minCost, metro) =>
      `Midnight cravings in ${a}? Browse ${c} late-night food spots & cafes open post 11 PM from ₹${minCost} for two near ${metro} with real dine-in prices.`,
    match: (r) => isLateNightVenue(r),
  },
  {
    slug: 'couple-friendly-under-500',
    label: 'Couple Friendly Cafes Under ₹500',
    shortLabel: 'Under ₹500 Dates',
    badge: 'Budget Date Spot',
    h1Template: (a) => `Couple Friendly Cafes in ${a} Under ₹500 for Two`,
    titleTemplate: (a, c) => `Couple Friendly Cafes in ${a} Under 500 (${c} Date Menus ${SEO_YEAR}) | Menu Maps`,
    descTemplate: (a, c, minCost, metro) =>
      `Plan a pocket-friendly cafe date in ${a}. Compare ${c} cozy, couple-friendly spots under ₹500 for two (starting ₹${minCost}) near ${metro}.`,
    match: (r) =>
      (r.average_cost_for_two || 500) <= 550 &&
      /cafe|coffee|cozy|couple|date|romantic|aesthetic|bistro|pasta|shake/i.test(getVenueBlob(r)),
  },
  {
    slug: 'breakfast',
    label: 'Best Breakfast Places Open Early',
    shortLabel: 'Breakfast & Chai',
    badge: 'Morning Counter Menus',
    h1Template: (a) => `Best Breakfast Places in ${a} Open Early – Counter Prices`,
    titleTemplate: (a, c) => `Best Breakfast Places in ${a} Open Early (${c} Menus ${SEO_YEAR}) | Menu Maps`,
    descTemplate: (a, c, minCost, metro) =>
      `Start your morning in ${a}. Explore ${c} early breakfast cafes & classic chole bhature, masala dosa & chai spots starting ₹${minCost} for two near ${metro}.`,
    match: (r) => isBreakfastEarlyVenue(r),
  },
  {
    slug: 'aesthetic-cafes',
    label: 'Aesthetic Instagrammable Cafes',
    shortLabel: 'Aesthetic Cafes',
    badge: 'Experience Dining',
    h1Template: (a) => `Aesthetic & Instagrammable Cafes in ${a} with Menus`,
    titleTemplate: (a, c) => `Aesthetic Instagrammable Cafes in ${a} (${c} Menus & Photos ${SEO_YEAR}) | Menu Maps`,
    descTemplate: (a, c, minCost, metro) =>
      `Discover ${c} aesthetic, photo-worthy cafes in ${a} starting at ₹${minCost} for two. View real counter menu prices, signature shakes & interiors near ${metro}.`,
    match: (r) =>
      /aesthetic|instagram|vintage|boho|pastel|fairy|roastery|themed|decor|art|cafe|bistro/i.test(
        getVenueBlob(r)
      ),
  },
  {
    slug: 'outdoor-seating',
    label: 'Restaurants with Outdoor Seating',
    shortLabel: 'Outdoor Seating',
    badge: 'Courtyard & Garden',
    h1Template: (a) => `Restaurants & Cafes in ${a} with Outdoor Seating`,
    titleTemplate: (a, c) => `Restaurants in ${a} with Outdoor Seating (${c} Verified Menus ${SEO_YEAR}) | Menu Maps`,
    descTemplate: (a, c, minCost, metro) =>
      `Enjoy open-air dining in ${a}. Browse ${c} cafes and restaurants featuring outdoor seating, courtyards, or rooftop decks from ₹${minCost} for two near ${metro}.`,
    match: (r) => /outdoor|courtyard|garden|patio|terrace|rooftop|open.?air/i.test(getVenueBlob(r)),
  },
  {
    slug: 'quiet-study-cafes',
    label: 'Quiet Cafes for Studying',
    shortLabel: 'Quiet Study',
    badge: 'Student & Freelancer Pick',
    h1Template: (a) => `Quiet Cafes for Studying & Reading in ${a}`,
    titleTemplate: (a, c) => `Quiet Cafes for Studying in ${a} (${c} Study Menus ${SEO_YEAR}) | Menu Maps`,
    descTemplate: (a, c, minCost, metro) =>
      `Looking for calm seating and affordable coffee in ${a}? Compare ${c} study-friendly cafes with Wi-Fi, seating & counter rates from ₹${minCost} for two near ${metro}.`,
    match: (r) =>
      (isWifiWorkVenue(r) || /quiet|calm|study|book|cozy|coffee/i.test(getVenueBlob(r))) &&
      /cafe|coffee|bakery|bistro|tea/i.test(getVenueBlob(r)),
  },
  {
    slug: 'under-500',
    label: 'Best Budget Cafes Under ₹500',
    shortLabel: 'Under ₹500',
    badge: 'Zero Markup Budget',
    h1Template: (a) => `Best Cafes & Eats in ${a} Under ₹500 for Two`,
    titleTemplate: (a, c) => `Best Eats & Cafes in ${a} Under ₹500 (${c} Counter Menus ${SEO_YEAR}) | Menu Maps`,
    descTemplate: (a, c, minCost, metro) =>
      `Eat well for less in ${a}. Compare ${c} verified budget restaurants & student cafes under ₹500 for two (from ₹${minCost}) near ${metro}.`,
    match: (r) => (r.average_cost_for_two || 500) <= 500,
  },
  {
    slug: 'high-protein-meals',
    label: 'High Protein Meals & Healthy Spots',
    shortLabel: 'High Protein',
    badge: 'Fitness & Clean Eating',
    h1Template: (a) => `High Protein Meals & Healthy Restaurants in ${a}`,
    titleTemplate: (a, c) => `High Protein Meals Restaurants in ${a} (${c} Verified Menus ${SEO_YEAR}) | Menu Maps`,
    descTemplate: (a, c, minCost, metro) =>
      `Find grilled chicken, paneer tikka, protein bowls & salads in ${a}. Compare ${c} healthy restaurants starting ₹${minCost} for two near ${metro}.`,
    match: (r, dishes = []) =>
      /protein|salad|healthy|grill|bowl|keto/i.test(getVenueBlob(r)) ||
      dishes.some((d) =>
        /protein|salad|grilled chicken|paneer tikka|egg white|quinoa|sprout|tandoori chicken/i.test(
          `${d.name} ${d.description || ''} ${(d.dietary_tags || []).join(' ')}`
        )
      ),
  },
];

// ============================================================================
// 2. DISH & CATEGORY HUB DEFINITIONS (Layer 2 Food Keyword Matrix)
// ============================================================================

export const DISH_SPECIALTY_TOPICS: DishSpecialtyTopic[] = [
  {
    slug: 'chole-bhature',
    label: 'Chole Bhature',
    pluralLabel: 'Chole Bhature Spots',
    badge: 'Delhi Breakfast Icon',
    regex: /chole\s*bhature|bhature/i,
    h1City: `Best Chole Bhature in Delhi NCR – Real Counter Prices (${SEO_YEAR})`,
    h1AreaTemplate: (a) => `Best Chole Bhature in ${a} – Real Counter Prices & Timings`,
  },
  {
    slug: 'momos',
    label: 'Momos',
    pluralLabel: 'Momo Spots',
    badge: 'Steamed · Kurkure · Tandoori',
    regex: /\bmomo|dimsum/i,
    h1City: `Best Momos in Delhi NCR – Steamed, Tandoori & Kurkure Prices (${SEO_YEAR})`,
    h1AreaTemplate: (a) => `Where to Eat Best Momos in ${a} – Counter Plate Prices`,
  },
  {
    slug: 'cold-coffee',
    label: 'Cold Coffee',
    pluralLabel: 'Cold Coffee Cafes',
    badge: 'Cafe Beverage Picks',
    regex: /cold\s*coffee|iced\s*coffee|frappe|cold\s*brew|hazelnut.*coffee/i,
    h1City: `Best Cold Coffee Spots in Delhi NCR – Counter Menu Prices (${SEO_YEAR})`,
    h1AreaTemplate: (a) => `Best Cold Coffee Spots in ${a} – Verified Cafe Prices`,
  },
  {
    slug: 'pizza',
    label: 'Wood-Fired & Cafe Pizza',
    pluralLabel: 'Pizza Places',
    badge: 'Artisanal & Thin Crust',
    regex: /\bpizza|margherita|pepperoni|farmhouse\s*pizza/i,
    h1City: `Best Authentic & Wood-Fired Pizza in Delhi NCR (${SEO_YEAR} Prices)`,
    h1AreaTemplate: (a) => `Best Pizza in ${a} – Authentic Counter Prices & Photos`,
  },
  {
    slug: 'pasta',
    label: 'Pasta',
    pluralLabel: 'Pasta Cafes',
    badge: 'Alfredo · Arrabbiata · Pink Sauce',
    regex: /\bpasta|alfredo|arrabbiata|penne|spaghetti|mac\s*and\s*cheese/i,
    h1City: `Best Cafe Pasta in Delhi NCR – Counter Prices (${SEO_YEAR})`,
    h1AreaTemplate: (a) => `Best Pasta Places in ${a} – Verified Cafe Menu Rates`,
  },
  {
    slug: 'burger',
    label: 'Gourmet & Smash Burgers',
    pluralLabel: 'Burger Joints',
    badge: 'Loaded Counter Burgers',
    regex: /\bburger|slider/i,
    h1City: `Best Burgers in Delhi NCR – Verified Counter Menu Prices (${SEO_YEAR})`,
    h1AreaTemplate: (a) => `Best Burgers in ${a} – Verified Cafe Menu Prices`,
  },
  {
    slug: 'thali',
    label: 'Unlimited & Deluxe Thali',
    pluralLabel: 'Thali Restaurants',
    badge: 'Full Meal Value',
    regex: /\bthali\b/i,
    h1City: `Best Thali & Unlimited Meal Menus in Delhi NCR (${SEO_YEAR} Prices)`,
    h1AreaTemplate: (a) => `Best Thali in ${a} – Deluxe & Budget Counter Prices`,
  },
  {
    slug: 'jain-thali',
    label: 'Jain & Pure Veg Thali',
    pluralLabel: 'Jain-Friendly Spots',
    badge: 'No Onion No Garlic Options',
    regex: /\bjain|pure\s*veg.*thali|satvik/i,
    dietaryCheck: (item, r) =>
      (item.dietary_tags || []).includes('Jain') ||
      Boolean(r?.dietary_options?.includes('Jain Friendly')) ||
      /jain/i.test(`${item.name} ${item.description || ''}`),
    h1City: `Best Jain Thali & Jain-Friendly Restaurants in Delhi NCR (${SEO_YEAR})`,
    h1AreaTemplate: (a) => `Jain Thali & Jain-Friendly Pure Veg Menus in ${a}`,
  },
  {
    slug: 'biryani',
    label: 'Biryani & Party Platters',
    pluralLabel: 'Biryani Houses',
    badge: 'Dum · Handi · Platters',
    regex: /\bbiryani/i,
    h1City: `Best Biryani & Party Tray Prices in Delhi NCR (${SEO_YEAR} Menus)`,
    h1AreaTemplate: (a) => `Best Biryani Spots in ${a} – Counter Plate & Handi Prices`,
  },
  {
    slug: 'tandoori-platter',
    label: 'Tandoori Platters & Chaap',
    pluralLabel: 'Tandoori & Grill Spots',
    badge: 'Tikka · Malai Chaap · Kebabs',
    regex: /platter|chaap|tikka|kebab|tandoori/i,
    h1City: `Best Tandoori Platters, Kebabs & Chaap in Delhi NCR (${SEO_YEAR})`,
    h1AreaTemplate: (a) => `Best Tandoori Platters & Tikka in ${a} – Verified Prices`,
  },
  {
    slug: 'waffles-desserts',
    label: 'Waffles, Shakes & Desserts',
    pluralLabel: 'Dessert Cafes',
    badge: 'Sweet Counter Cravings',
    regex: /waffle|brownie|tiramisu|cheesecake|pastry|sundae|nutella|shake/i,
    h1City: `Best Waffles, Shakes & Dessert Cafes in Delhi NCR (${SEO_YEAR})`,
    h1AreaTemplate: (a) => `Best Dessert, Waffles & Shake Spots in ${a}`,
  },
  {
    slug: 'eggless-desserts',
    label: 'Eggless Bakery & Desserts',
    pluralLabel: '100% Eggless Bakeries',
    badge: 'Pure Veg Bakery',
    regex: /eggless|cake|brownie|tiramisu|cheesecake|waffle|pastry|muffin/i,
    dietaryCheck: (item, r) =>
      /eggless|pure\s*veg/i.test(`${item.name} ${item.description || ''}`) ||
      (Boolean(r && isPureVegVenue(r)) &&
        /cake|brownie|tiramisu|cheesecake|waffle|pastry|dessert/i.test(item.name)),
    h1City: `Best Eggless Cakes, Tiramisu & Desserts in Delhi NCR (${SEO_YEAR})`,
    h1AreaTemplate: (a) => `Best Eggless Bakery & Dessert Items in ${a}`,
  },
  {
    slug: 'combo-meals',
    label: 'Combo Meals Under ₹250',
    pluralLabel: 'Budget Lunch Combos',
    badge: 'Student & Office Deals',
    regex: /combo|meal|box|bowl|thali|rajma\s*chawal|chole\s*chawal/i,
    maxPrice: 250,
    h1City: `Best Lunch Combo Meals Under ₹250 in Delhi NCR (${SEO_YEAR} Menus)`,
    h1AreaTemplate: (a) => `Combo Meals Under ₹250 in ${a} – Real Counter Menus`,
  },
  {
    slug: 'high-protein',
    label: 'High Protein Meals',
    pluralLabel: 'Protein-Rich Dishes',
    badge: 'Fitness Menu Picks',
    regex: /protein|grilled\s*chicken|chicken\s*tikka|paneer\s*tikka|salad|boiled\s*egg|omelette|kebab/i,
    dietaryCheck: (item) =>
      (item.dietary_tags || []).includes('High Protein') ||
      /protein|grilled\s*chicken|chicken\s*tikka|paneer\s*tikka|salad|omelette|kebab/i.test(
        `${item.name} ${item.description || ''}`
      ),
    h1City: `High Protein Meals & Dishes in Delhi NCR – Counter Menu Prices (${SEO_YEAR})`,
    h1AreaTemplate: (a) => `High Protein Meals & Dishes in ${a} – Counter Prices`,
  },
  {
    slug: 'buffet-and-unlimited',
    label: 'Buffet & Unlimited Menus',
    pluralLabel: 'Buffet & Unlimited Spots',
    badge: 'Group Value Feasts',
    regex: /buffet|unlimited|platter/i,
    h1City: `Unlimited & Buffet Menus with Price in Delhi NCR (${SEO_YEAR})`,
    h1AreaTemplate: (a) => `Buffet & Unlimited Dining Menus with Price in ${a}`,
  },
];

// ============================================================================
// CORE BUILDERS
// ============================================================================

function computeHubStats(
  venues: Restaurant[],
  dishes: Array<{ dish: MenuItem; restaurant: Restaurant }>,
  nearestMetroFallback: string
): HubStatSummary {
  const costs = venues.map((v) => v.average_cost_for_two || 400).filter((c) => c > 0);
  const dishPrices = dishes.map((d) => d.dish.price || 0).filter((p) => p > 0);

  const avgCostForTwo = costs.length
    ? Math.round(costs.reduce((a, b) => a + b, 0) / costs.length)
    : 450;
  const minCostForTwo = costs.length ? Math.min(...costs) : 250;
  const minDishPrice = dishPrices.length ? Math.min(...dishPrices) : 80;
  const maxDishPrice = dishPrices.length ? Math.max(...dishPrices) : 450;

  let cheapestHighlight: HubStatSummary['cheapestHighlight'];
  if (dishes.length > 0) {
    const sorted = [...dishes].sort((a, b) => (a.dish.price || 999) - (b.dish.price || 999));
    const top = sorted[0];
    if (top && top.dish.slug) {
      cheapestHighlight = {
        name: top.dish.name,
        price: top.dish.price,
        restaurantName: top.restaurant.name,
        dishSlug: top.dish.slug,
      };
    }
  }

  return {
    venueCount: venues.length,
    dishCount: dishes.length,
    avgCostForTwo,
    minCostForTwo,
    minDishPrice,
    maxDishPrice,
    wifiCount: venues.filter(isWifiWorkVenue).length,
    pureVegCount: venues.filter(isPureVegVenue).length,
    lateNightCount: venues.filter(isLateNightVenue).length,
    nearestMetroLabel: nearestMetroFallback,
    cheapestHighlight,
  };
}

function buildAreaBaseHub(
  loc: DelhiLocation,
  allRestaurants: Restaurant[],
  dishesByRest: Map<string, MenuItem[]>,
  restMap: Map<string, Restaurant>
): ResolvedHubData {
  const venues = allRestaurants
    .filter((r) => restaurantMatchesArea(r, loc))
    .sort((a, b) => (b.rating_avg || b.rating || 4.3) - (a.rating_avg || a.rating || 4.3));

  const areaDishes: Array<{ dish: MenuItem; restaurant: Restaurant }> = [];
  for (const v of venues) {
    const items = dishesByRest.get(v.id) || [];
    for (const item of items) {
      areaDishes.push({ dish: item, restaurant: v });
    }
  }
  areaDishes.sort((a, b) => (b.dish.is_featured ? 1 : 0) - (a.dish.is_featured ? 1 : 0));

  const stats = computeHubStats(venues, areaDishes, loc.metroStation || loc.shortName);
  const path = `/explore/${loc.id}`;
  const canonicalUrl = `https://menumaps.in${path}`;
  const isIndexable = venues.length >= MIN_HUB_MATCH_THRESHOLD;

  const topNames = venues.slice(0, 3).map((v) => v.name).join(', ') || loc.shortName;
  const topDishesText =
    areaDishes.slice(0, 3).map((d) => `${d.dish.name} (₹${d.dish.price})`).join(', ') ||
    loc.famousSpecialties.slice(0, 3).join(', ');

  // Build sibling filter & dish hub links
  const relatedLinks: HubLinkChip[] = [];
  for (const f of AREA_INTENT_FILTERS) {
    const fCount = venues.filter((v) => f.match(v, dishesByRest.get(v.id))).length;
    if (fCount >= MIN_HUB_MATCH_THRESHOLD) {
      relatedLinks.push({
        label: `${f.shortLabel} in ${loc.shortName} (${fCount})`,
        path: `/explore/${loc.id}/${f.slug}`,
        badge: f.badge,
      });
    }
  }
  let bestStation = DELHI_METRO_STATIONS[0];
  let bestStationDist = Infinity;
  for (const st of DELHI_METRO_STATIONS) {
    const d = calculateDistanceKm(loc.latitude, loc.longitude, st.latitude, st.longitude);
    if (d < bestStationDist) {
      bestStationDist = d;
      bestStation = st;
    }
  }
  const metroSlug = slugify(bestStation.name);
  if (metroSlug) {
    relatedLinks.push({
      label: `Near ${bestStation.name} Metro`,
      path: `/near-metro/${metroSlug}`,
      badge: 'Transit Hub',
    });
  }

  return {
    path,
    canonicalUrl,
    kind: 'area',
    isIndexable,
    title: `Best Cafes & Restaurants in ${loc.shortName} – ${venues.length} Real Counter Menus (${SEO_YEAR}) | Menu Maps`,
    h1: `Best Restaurants & Cafes in ${loc.shortName} – Real Counter Menus & Prices`,
    metaDescription: `Explore ${venues.length} verified restaurants & student cafes in ${loc.name} near ${loc.metroStation}. Average ₹${stats.avgCostForTwo} for two (starting ₹${stats.minCostForTwo}) with 0% delivery markup.`,
    introParagraph: `Looking for transparent dine-in rates in ${loc.name}? Menu Maps has digitized ${venues.length} verified counter menus and ${areaDishes.length} dishes across ${loc.shortName}, right near ${loc.metroStation}. The average cost for two is ₹${stats.avgCostForTwo} (starting from ₹${stats.minCostForTwo}), including ${stats.pureVegCount} pure veg spots and ${stats.wifiCount} Wi-Fi cafes. Top-rated favorites include ${topNames}, serving popular local plates like ${topDishesText}.`,
    badge: `${loc.zone} · ${venues.length} Venues`,
    keywords: [
      `best cafes in ${loc.shortName}`,
      `restaurants in ${loc.shortName} with menu price`,
      `${loc.shortName} dine in menu`,
      `restaurants near ${loc.metroStation.split('(')[0].trim()} metro`,
    ],
    area: loc,
    stats,
    restaurants: venues,
    dishes: areaDishes.slice(0, 24),
    faqs: [
      {
        q: `What is the average cost for two at restaurants in ${loc.shortName}?`,
        a: `Across ${venues.length} verified cafes and restaurants in ${loc.shortName} on Menu Maps, the average cost for two is ₹${stats.avgCostForTwo}, with budget picks starting at ₹${stats.minCostForTwo} for two.`,
      },
      {
        q: `Which are the highest-rated cafes in ${loc.shortName} with real menus?`,
        a: `Popular verified spots in ${loc.shortName} include ${topNames}. Every listing displays authentic counter menu rates with 0% delivery app inflation.`,
      },
      {
        q: `Which metro station is closest to dining spots in ${loc.shortName}?`,
        a: `${loc.metroStation} is the primary transit hub serving ${loc.name}, placing most cafes within easy walking or e-rickshaw reach.`,
      },
    ],
    breadcrumbs: [
      { name: 'Home', url: 'https://menumaps.in/' },
      { name: 'Restaurants', url: 'https://menumaps.in/restaurants' },
      { name: loc.shortName, url: canonicalUrl },
    ],
    relatedLinks: relatedLinks.slice(0, 10),
  };
}

function buildAreaFilterHub(
  loc: DelhiLocation,
  filter: AreaIntentFilter,
  areaVenues: Restaurant[],
  dishesByRest: Map<string, MenuItem[]>,
  prematchedVenues?: Restaurant[],
  siblingFilters?: AreaIntentFilter[]
): ResolvedHubData {
  const matched =
    prematchedVenues ||
    areaVenues.filter((r) => filter.match(r, dishesByRest.get(r.id)));
  const matchedDishes: Array<{ dish: MenuItem; restaurant: Restaurant }> = [];
  for (const v of matched) {
    for (const d of (dishesByRest.get(v.id) || []).slice(0, 4)) {
      matchedDishes.push({ dish: d, restaurant: v });
    }
  }
  const stats = computeHubStats(matched, matchedDishes, loc.metroStation || loc.shortName);
  const path = `/explore/${loc.id}/${filter.slug}`;
  const canonicalUrl = `https://menumaps.in${path}`;
  const isIndexable = matched.length >= MIN_HUB_MATCH_THRESHOLD;
  const topNames = matched.slice(0, 3).map((v) => v.name).join(', ') || loc.shortName;
  const cleanMetro = loc.metroStation.split('(')[0].trim();

  const poolForSiblings = siblingFilters
    ? siblingFilters.filter((f) => f.slug !== filter.slug).slice(0, 5)
    : AREA_INTENT_FILTERS.filter((f) => f.slug !== filter.slug)
        .filter((f) => areaVenues.filter((v) => f.match(v, dishesByRest.get(v.id))).length >= MIN_HUB_MATCH_THRESHOLD)
        .slice(0, 5);

  const relatedLinks: HubLinkChip[] = [
    { label: `All Restaurants in ${loc.shortName}`, path: `/explore/${loc.id}`, badge: 'Area Hub' },
    ...poolForSiblings.map((f) => ({
      label: `${f.shortLabel} in ${loc.shortName}`,
      path: `/explore/${loc.id}/${f.slug}`,
    })),
  ];

  return {
    path,
    canonicalUrl,
    kind: 'area_filter',
    isIndexable,
    title: filter.titleTemplate(loc.shortName, matched.length),
    h1: filter.h1Template(loc.shortName),
    metaDescription: filter.descTemplate(loc.shortName, matched.length, stats.minCostForTwo, cleanMetro),
    introParagraph: `Comparing ${filter.label.toLowerCase()} in ${loc.name}? Menu Maps verifies ${matched.length} matching spots near ${cleanMetro} metro station with transparent in-store menu cards. Expect an average cost of ₹${stats.avgCostForTwo} for two (starting from ₹${stats.minCostForTwo}), led by top-rated venues such as ${topNames}. Tap any cafe below to browse its full counter menu, dish photos, and direct WhatsApp ordering.`,
    badge: `${filter.badge} · ${loc.shortName}`,
    keywords: [
      `${filter.label.toLowerCase()} in ${loc.shortName}`,
      `best ${filter.shortLabel.toLowerCase()} ${loc.shortName}`,
      `${loc.shortName} verified counter menu`,
    ],
    area: loc,
    filter,
    stats,
    restaurants: matched,
    dishes: matchedDishes.slice(0, 18),
    faqs: [
      {
        q: `How many ${filter.label.toLowerCase()} are verified in ${loc.shortName}?`,
        a: `Menu Maps currently tracks ${matched.length} verified venues matching ${filter.label.toLowerCase()} in ${loc.shortName}, with real counter prices starting from ₹${stats.minCostForTwo} for two.`,
      },
      {
        q: `Which are the best ${filter.label.toLowerCase()} near ${cleanMetro} metro?`,
        a: `Top-rated choices include ${topNames}. Every cafe displays exact walk-in menu prices with 0% aggregator surcharge.`,
      },
    ],
    breadcrumbs: [
      { name: 'Home', url: 'https://menumaps.in/' },
      { name: loc.shortName, url: `https://menumaps.in/explore/${loc.id}` },
      { name: filter.shortLabel, url: canonicalUrl },
    ],
    relatedLinks,
  };
}

function buildMetroHub(
  station: DelhiMetroStation & { slug: string },
  allRestaurants: Restaurant[],
  dishesByRest: Map<string, MenuItem[]>
): ResolvedHubData {
  const withDist = allRestaurants
    .map((r) => ({
      restaurant: r,
      dist:
        typeof r.latitude === 'number' && typeof r.longitude === 'number'
          ? calculateDistanceKm(r.latitude, r.longitude, station.latitude, station.longitude)
          : 99,
    }))
    .filter((entry) => entry.dist <= 1.8)
    .sort((a, b) => a.dist - b.dist);

  const matched = withDist.map((e) => e.restaurant);
  const matchedDishes: Array<{ dish: MenuItem; restaurant: Restaurant }> = [];
  for (const v of matched.slice(0, 15)) {
    for (const d of (dishesByRest.get(v.id) || []).slice(0, 3)) {
      matchedDishes.push({ dish: d, restaurant: v });
    }
  }

  const stats = computeHubStats(matched, matchedDishes, `${station.name} Metro (${station.lines.join(' / ')})`);
  const path = `/near-metro/${station.slug}`;
  const canonicalUrl = `https://menumaps.in${path}`;
  const isIndexable = matched.length >= MIN_HUB_MATCH_THRESHOLD;
  const topNames = matched.slice(0, 3).map((v) => v.name).join(', ') || station.name;
  const closestDistText = withDist[0] ? `${Math.max(100, Math.round(withDist[0].dist * 1000))}m` : '250m';

  const nearestArea = matched[0] ? findNearestAreaHub(matched[0]) : DELHI_LOCATIONS[0];
  const relatedLinks: HubLinkChip[] = [
    { label: `All Cafes in ${nearestArea.shortName}`, path: `/explore/${nearestArea.id}`, badge: 'Area Hub' },
    { label: `Under ₹500 in ${nearestArea.shortName}`, path: `/explore/${nearestArea.id}/under-500` },
    { label: `Pure Veg in ${nearestArea.shortName}`, path: `/explore/${nearestArea.id}/pure-veg` },
  ];

  return {
    path,
    canonicalUrl,
    kind: 'metro',
    isIndexable,
    title: `Best Restaurants Near ${station.name} Metro Station (${matched.length} Menus ${SEO_YEAR}) | Menu Maps`,
    h1: `Restaurants & Cafes Near ${station.name} Metro Station (${station.lines[0]})`,
    metaDescription: `Stepping out at ${station.name} Metro? Discover ${matched.length} verified cafes & dine-in restaurants within 1.8 km (closest ${closestDistText} away), average ₹${stats.avgCostForTwo} for two.`,
    introParagraph: `Arriving on Delhi Metro's ${station.lines.join(' & ')} at ${station.name} Station? Menu Maps maps ${matched.length} verified restaurants and cafes within quick walking or e-rickshaw distance (nearest spot just ${closestDistText} away). Average dining cost for two is ₹${stats.avgCostForTwo} (starting from ₹${stats.minCostForTwo}), including ${stats.wifiCount} Wi-Fi cafes and ${stats.pureVegCount} pure veg spots led by ${topNames}.`,
    badge: `${station.lines.join(' · ')} Metro`,
    keywords: [
      `restaurants near ${station.name} metro station`,
      `cafes near ${station.name} metro`,
      `${station.name} metro station food places with menu price`,
    ],
    metro: station,
    area: nearestArea,
    stats,
    restaurants: matched,
    dishes: matchedDishes.slice(0, 18),
    faqs: [
      {
        q: `What are the closest cafes to ${station.name} Metro Station?`,
        a: `Closest verified spots to ${station.name} Metro include ${topNames}, starting around ${closestDistText} from the station concourse.`,
      },
      {
        q: `What is the average meal budget near ${station.name} Metro?`,
        a: `Meals near ${station.name} Metro average ₹${stats.avgCostForTwo} for two across ${matched.length} verified counter menus, with budget dishes starting from ₹${stats.minDishPrice}.`,
      },
    ],
    breadcrumbs: [
      { name: 'Home', url: 'https://menumaps.in/' },
      { name: 'Near Me', url: 'https://menumaps.in/nearby' },
      { name: `${station.name} Metro`, url: canonicalUrl },
    ],
    relatedLinks,
  };
}

function buildDishHub(
  topic: DishSpecialtyTopic,
  area: DelhiLocation | null,
  allRestaurants: Restaurant[],
  allDishes: MenuItem[],
  restMap: Map<string, Restaurant>
): ResolvedHubData {
  const areaRestIds = area
    ? new Set(allRestaurants.filter((r) => restaurantMatchesArea(r, area)).map((r) => r.id))
    : null;

  const matchedPairs: Array<{ dish: MenuItem; restaurant: Restaurant }> = [];
  const venueSet = new Set<string>();
  const matchedVenues: Restaurant[] = [];

  for (const d of allDishes) {
    if (areaRestIds && !areaRestIds.has(d.restaurant_id)) continue;
    const r = restMap.get(d.restaurant_id);
    if (!r) continue;
    if (topic.maxPrice && d.price > topic.maxPrice) continue;
    if (topic.maxCostForTwo && (r.average_cost_for_two || 500) > topic.maxCostForTwo) continue;

    const blob = `${d.name} ${d.description || ''}`;
    const textMatch = topic.regex.test(blob);
    const dietMatch = topic.dietaryCheck ? topic.dietaryCheck(d, r) : true;
    if (!textMatch || !dietMatch) continue;

    matchedPairs.push({ dish: d, restaurant: r });
    if (!venueSet.has(r.id)) {
      venueSet.add(r.id);
      matchedVenues.push(r);
    }
  }

  // Sort dishes by rating & value
  matchedPairs.sort((a, b) => {
    const ra = a.restaurant.rating_avg || a.restaurant.rating || 4.3;
    const rb = b.restaurant.rating_avg || b.restaurant.rating || 4.3;
    if (rb !== ra) return rb - ra;
    return (a.dish.price || 999) - (b.dish.price || 999);
  });

  const isArea = Boolean(area);
  const areaLabel = area ? area.shortName : 'Delhi NCR';
  const metroFallback = area ? area.metroStation.split('(')[0].trim() : 'Connaught Place & DU Hubs';
  const stats = computeHubStats(matchedVenues, matchedPairs, metroFallback);

  const path = area ? `/best/${topic.slug}/in-${area.id}` : `/best/${topic.slug}`;
  const canonicalUrl = `https://menumaps.in${path}`;
  const isIndexable = matchedPairs.length >= MIN_HUB_MATCH_THRESHOLD && (!area || matchedVenues.length >= 2);
  const topDishesCopy =
    matchedPairs
      .slice(0, 3)
      .map((p) => `${p.dish.name} at ${p.restaurant.name} (₹${p.dish.price})`)
      .join(', ') || `${topic.label} across ${areaLabel}`;

  const relatedLinks: HubLinkChip[] = [];
  if (area) {
    relatedLinks.push({ label: `All ${topic.label} in Delhi NCR`, path: `/best/${topic.slug}`, badge: 'City Guide' });
    relatedLinks.push({ label: `Explore All ${area.shortName} Cafes`, path: `/explore/${area.id}`, badge: 'Area Hub' });
  } else {
    relatedLinks.push({ label: 'Explore Dish Radar', path: '/dishes', badge: 'Live Index' });
  }
  for (const other of DISH_SPECIALTY_TOPICS.filter((t) => t.slug !== topic.slug).slice(0, 4)) {
    relatedLinks.push({ label: `Best ${other.label}`, path: `/best/${other.slug}` });
  }

  return {
    path,
    canonicalUrl,
    kind: isArea ? 'dish_area' : 'dish_city',
    isIndexable,
    title: isArea
      ? `Best ${topic.label} in ${areaLabel} (${matchedPairs.length} Counter Prices from ₹${stats.minDishPrice}) | Menu Maps`
      : `${topic.h1City} | Menu Maps`,
    h1: isArea ? topic.h1AreaTemplate(areaLabel) : topic.h1City,
    metaDescription: `Compare ${matchedPairs.length} verified ${topic.label.toLowerCase()} counter prices across ${matchedVenues.length} spots in ${areaLabel}, starting at ₹${stats.minDishPrice}. Zero delivery markup.`,
    introParagraph: `Craving authentic ${topic.label.toLowerCase()} in ${areaLabel}? Instead of paying 30% inflated delivery app rates, compare ${matchedPairs.length} verified counter menu listings across ${matchedVenues.length} dining spots starting from ₹${stats.minDishPrice} (up to ₹${stats.maxDishPrice}). Top picks include ${topDishesCopy}.`,
    badge: `${topic.badge} · ${areaLabel}`,
    keywords: [
      `best ${topic.label.toLowerCase()} in ${areaLabel.toLowerCase()}`,
      `${topic.label.toLowerCase()} price in ${areaLabel.toLowerCase()}`,
      `where to eat ${topic.label.toLowerCase()} near me`,
    ],
    area: area || undefined,
    dishTopic: topic,
    stats,
    restaurants: matchedVenues.slice(0, 24),
    dishes: matchedPairs.slice(0, 36),
    faqs: [
      {
        q: `What is the price range of ${topic.label} in ${areaLabel}?`,
        a: `Verified in-store counter rates for ${topic.label.toLowerCase()} in ${areaLabel} start at ₹${stats.minDishPrice} and range up to ₹${stats.maxDishPrice} across ${matchedVenues.length} venues on Menu Maps.`,
      },
      {
        q: `Where to eat the best ${topic.label} in ${areaLabel}?`,
        a: `Top-rated options include ${topDishesCopy}, all verified directly from physical cafe counter menus.`,
      },
    ],
    breadcrumbs: [
      { name: 'Home', url: 'https://menumaps.in/' },
      { name: 'Dishes', url: 'https://menumaps.in/dishes' },
      ...(area ? [{ name: topic.label, url: `https://menumaps.in/best/${topic.slug}` }] : []),
      { name: area ? `${topic.label} in ${areaLabel}` : topic.label, url: canonicalUrl },
    ],
    relatedLinks,
  };
}

// ============================================================================
// PUBLIC BUILD & LOOKUP API
// ============================================================================

export function buildAllQualifiedHubs(
  restaurants: Restaurant[],
  menuItems: MenuItem[]
): {
  qualifiedHubs: ResolvedHubData[];
  opportunities: HubOpportunityItem[];
} {
  const restMap = new Map<string, Restaurant>();
  for (const r of restaurants) restMap.set(r.id, r);

  const dishesByRest = new Map<string, MenuItem[]>();
  for (const d of menuItems) {
    if (!dishesByRest.has(d.restaurant_id)) dishesByRest.set(d.restaurant_id, []);
    dishesByRest.get(d.restaurant_id)!.push(d);
  }

  const qualifiedHubs: ResolvedHubData[] = [];
  const opportunities: HubOpportunityItem[] = [];
  const seenPaths = new Set<string>();

  // 1. Area Base Hubs & Area + Filter Hubs
  for (const loc of DELHI_LOCATIONS) {
    const areaHub = buildAreaBaseHub(loc, restaurants, dishesByRest, restMap);
    if (areaHub.isIndexable && !seenPaths.has(areaHub.path)) {
      qualifiedHubs.push(areaHub);
      seenPaths.add(areaHub.path);
    } else if (!areaHub.isIndexable) {
      opportunities.push({
        path: areaHub.path,
        label: `${loc.shortName} Neighborhood Hub`,
        kind: 'area',
        currentCount: areaHub.stats.venueCount,
        needed: Math.max(1, MIN_HUB_MATCH_THRESHOLD - areaHub.stats.venueCount),
        reason: `Add ${Math.max(1, MIN_HUB_MATCH_THRESHOLD - areaHub.stats.venueCount)} more verified cafe(s) near ${loc.shortName} to unlock this neighborhood landing page.`,
      });
    }

    const filterMatches = AREA_INTENT_FILTERS.map((filter) => ({
      filter,
      venues: areaHub.restaurants.filter((v) => filter.match(v, dishesByRest.get(v.id))),
    }));
    const qualifiedSiblings = filterMatches
      .filter((m) => m.venues.length >= MIN_HUB_MATCH_THRESHOLD)
      .map((m) => m.filter);

    for (const { filter, venues: matchedVenues } of filterMatches) {
      const fHub = buildAreaFilterHub(
        loc,
        filter,
        areaHub.restaurants,
        dishesByRest,
        matchedVenues,
        qualifiedSiblings
      );
      if (fHub.isIndexable && !seenPaths.has(fHub.path)) {
        qualifiedHubs.push(fHub);
        seenPaths.add(fHub.path);
      } else if (fHub.stats.venueCount > 0 && fHub.stats.venueCount < MIN_HUB_MATCH_THRESHOLD) {
        opportunities.push({
          path: fHub.path,
          label: `${filter.shortLabel} in ${loc.shortName}`,
          kind: 'area_filter',
          currentCount: fHub.stats.venueCount,
          needed: MIN_HUB_MATCH_THRESHOLD - fHub.stats.venueCount,
          reason: `Currently ${fHub.stats.venueCount}/${MIN_HUB_MATCH_THRESHOLD} matching venues in ${loc.shortName} — tag or add ${MIN_HUB_MATCH_THRESHOLD - fHub.stats.venueCount} more to unlock ranking URL.`,
        });
      }
    }
  }

  // 2. Metro Hubs (deduplicated by station slug, top MAX_METRO_HUBS by density)
  const metroCandidates: ResolvedHubData[] = [];
  const seenStations = new Set<string>();
  for (const st of DELHI_METRO_STATIONS) {
    const stSlug = slugify(st.name);
    if (!stSlug || seenStations.has(stSlug)) continue;
    seenStations.add(stSlug);
    const mHub = buildMetroHub({ ...st, slug: stSlug }, restaurants, dishesByRest);
    if (mHub.isIndexable) {
      metroCandidates.push(mHub);
    }
  }
  metroCandidates
    .sort((a, b) => b.stats.venueCount - a.stats.venueCount)
    .slice(0, MAX_METRO_HUBS)
    .forEach((mHub) => {
      if (!seenPaths.has(mHub.path)) {
        qualifiedHubs.push(mHub);
        seenPaths.add(mHub.path);
      }
    });

  // 3. City-Wide Dish Hubs & Top Dish x Area Hubs
  for (const topic of DISH_SPECIALTY_TOPICS) {
    const cityHub = buildDishHub(topic, null, restaurants, menuItems, restMap);
    if (cityHub.isIndexable && !seenPaths.has(cityHub.path)) {
      qualifiedHubs.push(cityHub);
      seenPaths.add(cityHub.path);
    }
  }

  const dishAreaCandidates: ResolvedHubData[] = [];
  for (const loc of DELHI_LOCATIONS.filter((l) => l.isPopularHub)) {
    for (const topic of DISH_SPECIALTY_TOPICS) {
      const daHub = buildDishHub(topic, loc, restaurants, menuItems, restMap);
      if (daHub.isIndexable) {
        dishAreaCandidates.push(daHub);
      }
    }
  }
  dishAreaCandidates
    .sort((a, b) => b.stats.dishCount - a.stats.dishCount)
    .slice(0, MAX_DISH_AREA_HUBS)
    .forEach((daHub) => {
      if (!seenPaths.has(daHub.path)) {
        qualifiedHubs.push(daHub);
        seenPaths.add(daHub.path);
      }
    });

  // Guarantee zero dangling internal hub links across all generated hub pages
  for (const hub of qualifiedHubs) {
    hub.relatedLinks = hub.relatedLinks.filter(
      (chip) => chip.path === '/dishes' || chip.path === '/restaurants' || seenPaths.has(chip.path)
    );
  }

  return { qualifiedHubs, opportunities };
}

/**
 * Resolves any single /explore/*, /near-metro/*, or /best/* path on demand in O(N) time.
 */
export function resolveHubByPath(
  pathname: string,
  restaurants: Restaurant[],
  menuItems: MenuItem[]
): ResolvedHubData | null {
  const norm = (pathname.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/').toLowerCase();
  const restMap = new Map<string, Restaurant>();
  for (const r of restaurants) restMap.set(r.id, r);
  const dishesByRest = new Map<string, MenuItem[]>();
  for (const d of menuItems) {
    if (!dishesByRest.has(d.restaurant_id)) dishesByRest.set(d.restaurant_id, []);
    dishesByRest.get(d.restaurant_id)!.push(d);
  }

  // /explore/:areaSlug or /explore/:areaSlug/:filterSlug
  if (norm.startsWith('/explore/')) {
    const parts = norm.slice('/explore/'.length).split('/').filter(Boolean);
    const areaSlug = parts[0];
    const filterSlug = parts[1];
    const loc = DELHI_LOCATIONS.find((l) => l.id === areaSlug);
    if (!loc) return null;

    const areaHub = buildAreaBaseHub(loc, restaurants, dishesByRest, restMap);
    if (!filterSlug) return areaHub;

    const filter = AREA_INTENT_FILTERS.find((f) => f.slug === filterSlug);
    if (!filter) return null;
    return buildAreaFilterHub(loc, filter, areaHub.restaurants, dishesByRest);
  }

  // /near-metro/:stationSlug
  if (norm.startsWith('/near-metro/')) {
    const stSlug = norm.slice('/near-metro/'.length).split('/')[0];
    const st = DELHI_METRO_STATIONS.find((s) => slugify(s.name) === stSlug);
    if (!st) return null;
    return buildMetroHub({ ...st, slug: stSlug }, restaurants, dishesByRest);
  }

  // /best/:dishSlug or /best/:dishSlug/in-:areaSlug
  if (norm.startsWith('/best/')) {
    const parts = norm.slice('/best/'.length).split('/').filter(Boolean);
    const dishSlug = parts[0];
    const areaPart = parts[1];
    const topic = DISH_SPECIALTY_TOPICS.find((t) => t.slug === dishSlug);
    if (!topic) return null;

    if (!areaPart) {
      return buildDishHub(topic, null, restaurants, menuItems, restMap);
    }
    const areaId = areaPart.startsWith('in-') ? areaPart.slice(3) : areaPart;
    const loc = DELHI_LOCATIONS.find((l) => l.id === areaId);
    if (!loc) return null;
    return buildDishHub(topic, loc, restaurants, menuItems, restMap);
  }

  return null;
}

/**
 * Computes upward hub-and-spoke internal links for a Restaurant detail page.
 */
export function getRestaurantSpokeLinks(
  restaurant: Restaurant,
  dishes: MenuItem[] = []
): HubLinkChip[] {
  const links: HubLinkChip[] = [];
  const area = findNearestAreaHub(restaurant);
  links.push({
    label: `All Restaurants in ${area.shortName}`,
    path: `/explore/${area.id}`,
    badge: 'Area Hub',
  });

  for (const f of AREA_INTENT_FILTERS) {
    if (f.match(restaurant, dishes)) {
      links.push({
        label: `${f.shortLabel} in ${area.shortName}`,
        path: `/explore/${area.id}/${f.slug}`,
        badge: f.badge,
      });
    }
    if (links.length >= 4) break;
  }

  const st = findNearestStationObj(restaurant);
  if (st && st.distanceKm <= 2.2) {
    links.push({
      label: `Near ${st.name} Metro (${st.distanceKm.toFixed(1)} km)`,
      path: `/near-metro/${st.slug}`,
      badge: 'Metro Hub',
    });
  }

  // Up to 2 Dish + Area spoke links
  for (const topic of DISH_SPECIALTY_TOPICS) {
    if (
      dishes.some((d) => topic.regex.test(`${d.name} ${d.description || ''}`))
    ) {
      links.push({
        label: `Best ${topic.label} in ${area.shortName}`,
        path: `/best/${topic.slug}/in-${area.id}`,
        badge: 'Dish Guide',
      });
      if (links.length >= 6) break;
    }
  }

  return links;
}

/**
 * Computes upward hub-and-spoke internal links for a Dish detail page.
 */
export function getDishSpokeLinks(
  dish: MenuItem,
  restaurant?: Restaurant | null
): HubLinkChip[] {
  const links: HubLinkChip[] = [];
  const area = restaurant ? findNearestAreaHub(restaurant) : DELHI_LOCATIONS[0];
  const blob = `${dish.name} ${dish.description || ''}`;

  for (const topic of DISH_SPECIALTY_TOPICS) {
    if (topic.regex.test(blob)) {
      links.push({
        label: `Best ${topic.label} in ${area.shortName}`,
        path: `/best/${topic.slug}/in-${area.id}`,
        badge: 'Local Ranking',
      });
      links.push({
        label: `All ${topic.label} in Delhi NCR`,
        path: `/best/${topic.slug}`,
        badge: 'City Guide',
      });
      break;
    }
  }

  if (restaurant) {
    links.push({
      label: `${restaurant.name} Full Counter Menu`,
      path: `/restaurant/${restaurant.slug}`,
      badge: 'Full Menu',
    });
    links.push({
      label: `Explore ${area.shortName}`,
      path: `/explore/${area.id}`,
      badge: 'Area Hub',
    });
  }

  return links;
}
