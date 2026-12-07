import { Restaurant, MenuItem, OpeningHours } from '../../types/database';
import {
  calculateDistanceKm,
  calculateTravelEstimate,
  getNearestMetroStation,
  GeoCoordinates,
  TravelEstimate,
  NearestMetroInfo,
  DELHI_LOCATIONS,
  DELHI_GROUND_POCKETS,
  DELHI_METRO_STATIONS,
} from '../location';

export interface ActiveFilterChip {
  id: string;
  key:
    | 'locality'
    | 'radius'
    | 'diet'
    | 'budget'
    | 'rating'
    | 'open'
    | 'amenity'
    | 'craving'
    | 'sort';
  label: string;
  value?: string;
}

export interface MapPromptIntent {
  rawQuery: string;
  targetLocationName?: string;
  targetCoords?: GeoCoordinates;
  radiusKm?: number;
  nearMeRequested: boolean;
  maxCostForTwo?: number;
  minRating?: number;
  diet?: 'veg' | 'vegan' | 'jain' | 'halal' | 'non_veg';
  onlyOpenNow?: boolean;
  amenities: string[];
  cravingTerms: string[];
  rawCravingPhrase?: string;
  sortMode: 'relevance' | 'distance' | 'rating' | 'budget';
}

export interface MapChatRestaurantMatch {
  restaurant: Restaurant;
  distanceKm: number | null;
  travelEstimate: TravelEstimate | null;
  nearestMetro: NearestMetroInfo | null;
  isOpenNow: boolean;
  todayHoursLabel: string;
  matchedDishes: MenuItem[];
  matchReasons: string[];
  score: number;
}

export interface MapChatResponse {
  intent: MapPromptIntent;
  anchorLabel: string;
  anchorCoords: GeoCoordinates;
  effectiveRadiusKm: number;
  assistantSummary: string;
  highlights: { label: string; value: string }[];
  activeChips: ActiveFilterChip[];
  results: MapChatRestaurantMatch[];
  mapPins: MapChatRestaurantMatch[];
  totalMatchedCount: number;
  relaxedFallbackNote?: string;
  followUpSuggestions: string[];
}

// Default central anchor (Connaught Place, New Delhi) when user hasn't picked a locality or GPS
export const DEFAULT_DELHI_ANCHOR: GeoCoordinates = {
  latitude: 28.6315,
  longitude: 77.2167,
};

// ---------------------------------------------------------------------------
// 1. Live Opening Hours Evaluator
// ---------------------------------------------------------------------------
function parseClockMinutes(timeStr?: string): number | null {
  if (!timeStr) return null;
  const clean = timeStr.trim().toUpperCase();
  const match = clean.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2] || '0', 10);
  const meridian = match[3];
  if (meridian === 'PM' && hours !== 12) hours += 12;
  if (meridian === 'AM' && hours === 12) hours = 0;
  return hours * 60 + mins;
}

export function evaluateRestaurantOpenStatus(
  restaurant: Restaurant,
  now: Date = new Date()
): { isOpenNow: boolean; todayHoursLabel: string } {
  if (restaurant.is_temporarily_closed) {
    return { isOpenNow: false, todayHoursLabel: 'Temporarily Closed' };
  }

  const days = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  const dayName = days[now.getDay()];
  const hoursMap: OpeningHours | undefined = restaurant.opening_hours;
  const todaySlot = hoursMap?.[dayName] || hoursMap?.[dayName.toLowerCase()];

  if (!todaySlot) {
    return {
      isOpenNow: restaurant.is_open !== false,
      todayHoursLabel: restaurant.is_open !== false ? 'Open Today' : 'Closed',
    };
  }

  if (todaySlot.is_closed) {
    return { isOpenNow: false, todayHoursLabel: 'Closed Today' };
  }

  const label = `${todaySlot.open} – ${todaySlot.close}`;
  const openMin = parseClockMinutes(todaySlot.open);
  const closeMin = parseClockMinutes(todaySlot.close);

  if (openMin === null || closeMin === null) {
    return { isOpenNow: restaurant.is_open !== false, todayHoursLabel: label };
  }

  const currentMin = now.getHours() * 60 + now.getMinutes();
  let isOpen = false;
  if (closeMin >= openMin) {
    isOpen = currentMin >= openMin && currentMin <= closeMin;
  } else {
    // Overnight closing (e.g. 11:00 AM - 2:00 AM)
    isOpen = currentMin >= openMin || currentMin <= closeMin;
  }

  return { isOpenNow: isOpen, todayHoursLabel: label };
}

// ---------------------------------------------------------------------------
// 2. Localities, Aliases & Food Synonym Dictionaries (Zero API Keys)
// ---------------------------------------------------------------------------
interface AreaMatchCandidate {
  aliases: string[];
  name: string;
  latitude: number;
  longitude: number;
}

const SHORTHAND_AREA_CANDIDATES: AreaMatchCandidate[] = [
  { aliases: ['cp', 'connaught place', 'connaught', 'rajiv chowk'], name: 'Connaught Place', latitude: 28.6315, longitude: 77.2167 },
  { aliases: ['hkv', 'hauz khas village', 'hauz khas'], name: 'Hauz Khas', latitude: 28.5535, longitude: 77.1945 },
  { aliases: ['hudson lane', 'hudson', 'gtb nagar', 'gtb', 'north campus', 'du'], name: 'Hudson Lane · GTB Nagar', latitude: 28.698, longitude: 77.2044 },
  { aliases: ['mkt', 'majnu ka tilla', 'majnu ka tila', 'majnu'], name: 'Majnu Ka Tila', latitude: 28.7024, longitude: 77.2279 },
  { aliases: ['nsp', 'netaji subhash place', 'pitampura'], name: 'Netaji Subhash Place', latitude: 28.6946, longitude: 77.1525 },
  { aliases: ['gk1', 'gk 1', 'greater kailash 1', 'm block gk'], name: 'Greater Kailash 1', latitude: 28.5521, longitude: 77.2414 },
  { aliases: ['gk2', 'gk 2', 'greater kailash 2'], name: 'Greater Kailash 2', latitude: 28.5346, longitude: 77.2435 },
  { aliases: ['def col', 'defence colony'], name: 'Defence Colony', latitude: 28.5733, longitude: 77.2335 },
  { aliases: ['satya niketan', 'satyaniketan', 'satya', 'south campus'], name: 'Satyaniketan', latitude: 28.5877, longitude: 77.1678 },
  { aliases: ['kamla nagar', 'kamla'], name: 'Kamla Nagar', latitude: 28.6808, longitude: 77.2046 },
  { aliases: ['khan market'], name: 'Khan Market', latitude: 28.6001, longitude: 77.227 },
  { aliases: ['champa gali', 'saket'], name: 'Saket & Champa Gali', latitude: 28.5186, longitude: 77.2016 },
  { aliases: ['rajouri garden', 'rajouri'], name: 'Rajouri Garden', latitude: 28.646, longitude: 77.1225 },
  { aliases: ['karol bagh'], name: 'Karol Bagh', latitude: 28.6514, longitude: 77.1907 },
  { aliases: ['lajpat nagar', 'lajpat'], name: 'Lajpat Nagar', latitude: 28.5677, longitude: 77.2433 },
  { aliases: ['rohini'], name: 'Rohini', latitude: 28.7161, longitude: 77.116 },
  { aliases: ['dwarka'], name: 'Dwarka', latitude: 28.5921, longitude: 77.046 },
  { aliases: ['malviya nagar', 'malviya'], name: 'Malviya Nagar', latitude: 28.5339, longitude: 77.2116 },
  { aliases: ['model town'], name: 'Model Town', latitude: 28.7042, longitude: 77.192 },
  { aliases: ['vijay nagar'], name: 'Vijay Nagar', latitude: 28.6942, longitude: 77.2018 },
  { aliases: ['nehru place', 'epicuria'], name: 'Nehru Place', latitude: 28.5492, longitude: 77.2516 },
  { aliases: ['noida', 'sector 18 noida'], name: 'Noida Sector 18', latitude: 28.5708, longitude: 77.3261 },
  { aliases: ['gurgaon', 'gurugram', 'cyberhub', 'cyber hub'], name: 'CyberHub · Gurugram', latitude: 28.495, longitude: 77.0895 },
];

const FOOD_SYNONYMS: Record<string, string[]> = {
  coffee: ['cold coffee', 'cappuccino', 'latte', 'espresso', 'americano', 'mocha', 'frappe', 'brew', 'cafe'],
  chai: ['tea', 'kulhad chai', 'masala chai', 'ice tea', 'matcha'],
  momo: ['momos', 'dimsum', 'dumpling', 'kurkure momo', 'tandoori momo', 'steamed momo'],
  momos: ['momo', 'dimsum', 'dumpling', 'kurkure momo', 'tandoori momo', 'steamed momo'],
  shake: ['shakes', 'thickshake', 'milkshake', 'oreo', 'kitkat', 'smoothie', 'beverage'],
  shakes: ['shake', 'thickshake', 'milkshake', 'smoothie'],
  pizza: ['margherita', 'woodfired', 'pepperoni', 'farmhouse', 'cheese burst', 'italian'],
  pasta: ['alfredo', 'arrabbiata', 'penne', 'spaghetti', 'mac', 'lasagna', 'italian'],
  burger: ['burgers', 'cheeseburger', 'crispy chicken', 'aloo tikki', 'slider'],
  chaap: ['malai chaap', 'afghani chaap', 'tandoori chaap', 'soya'],
  biryani: ['dum biryani', 'hyderabadi', 'murgh', 'pulao'],
  thali: ['combo', 'platter', 'north indian', 'dal makhani'],
  waffle: ['waffles', 'pancake', 'nutella', 'brownie', 'dessert'],
  dessert: ['waffle', 'cake', 'pastry', 'brownie', 'ice cream', 'tiramisu', 'cheesecake'],
  sweets: ['dessert', 'cake', 'pastry', 'gulab jamun', 'waffle'],
  maggi: ['maggie', 'noodles', 'wai wai', 'ramen'],
  sandwich: ['grilled sandwich', 'club sandwich', 'panini', 'toast', 'sub'],
  fries: ['peri peri', 'loaded fries', 'cheesy fries'],
  breakfast: ['dosa', 'idli', 'paratha', 'chole bhature', 'poha', 'omelette', 'pancake', 'breakfast'],
  lunch: ['thali', 'combo', 'biryani', 'naan', 'paneer', 'butter chicken', 'pasta', 'lunch'],
  dinner: ['butter chicken', 'dal makhani', 'naan', 'tikka', 'sizzler', 'pizza', 'dinner'],
  'late night': ['roll', 'burger', 'maggi', 'shake', 'fries', 'brownie'],
  cafe: ['coffee', 'bistro', 'bakery', 'espresso', 'cappuccino', 'latte'],
};

const STOP_WORDS = new Set([
  'i', 'me', 'my', 'we', 'you', 'a', 'an', 'the', 'is', 'are', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'and', 'or', 'near', 'nearby', 'around', 'closest', 'close', 'within', 'inside', 'under',
  'below', 'less', 'than', 'max', 'rs', 'inr', 'rupees', 'km', 'kms', 'kilometer', 'kilometers',
  'm', 'meter', 'meters', 'best', 'top', 'good', 'great', 'nice', 'find', 'show', 'give', 'tell',
  'suggest', 'recommend', 'want', 'looking', 'search', 'restaurants', 'restaurant', 'cafes', 'cafe',
  'spots', 'spot', 'places', 'place', 'food', 'eat', 'eating', 'anything', 'some', 'only', 'also',
  'more', 'which', 'where', 'have', 'has', 'serving', 'serve', 'serves', 'rated', 'rating', 'above',
  'over', 'star', 'stars', 'open', 'now', 'currently', 'today', 'abhi', 'khula', 'hai', 'koi',
  'cheap', 'cheapest', 'budget', 'affordable', 'pocket', 'friendly', 'price', 'cost', 'two', 'per',
  'person', 'please', 'pls', 'delhi', 'ncr', 'station', 'metro', 'area', 'market', 'lane',
]);

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePhrase(text: string, phrase: string): boolean {
  const re = new RegExp(`(?:^|\\b)${escapeRegex(phrase)}(?:\\b|$)`, 'i');
  return re.test(text);
}

function findMentionedLocality(
  queryLower: string
): { name: string; coords: GeoCoordinates; matchedPhrase: string } | null {
  // 1. Check high-signal Delhi NCR shorthands & major hubs
  for (const item of SHORTHAND_AREA_CANDIDATES) {
    for (const alias of item.aliases) {
      if (containsWholePhrase(queryLower, alias)) {
        return {
          name: item.name,
          coords: { latitude: item.latitude, longitude: item.longitude },
          matchedPhrase: alias,
        };
      }
    }
  }

  // 2. Scan curated DELHI_LOCATIONS & DELHI_GROUND_POCKETS (longer names first)
  const sortedLocations = [...DELHI_LOCATIONS].sort(
    (a, b) => b.shortName.length - a.shortName.length
  );
  for (const loc of sortedLocations) {
    if (containsWholePhrase(queryLower, loc.shortName.toLowerCase())) {
      return {
        name: loc.shortName,
        coords: { latitude: loc.latitude, longitude: loc.longitude },
        matchedPhrase: loc.shortName.toLowerCase(),
      };
    }
  }

  for (const pocket of DELHI_GROUND_POCKETS) {
    if (containsWholePhrase(queryLower, pocket.shortName.toLowerCase())) {
      return {
        name: pocket.shortName,
        coords: { latitude: pocket.latitude, longitude: pocket.longitude },
        matchedPhrase: pocket.shortName.toLowerCase(),
      };
    }
  }

  // 3. Scan DELHI_METRO_STATIONS
  for (const st of DELHI_METRO_STATIONS) {
    if (containsWholePhrase(queryLower, st.name.toLowerCase())) {
      return {
        name: `${st.name} Metro`,
        coords: { latitude: st.latitude, longitude: st.longitude },
        matchedPhrase: st.name.toLowerCase(),
      };
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// 3. Natural Language Intent Parser (With Conversational Follow-up Support)
// ---------------------------------------------------------------------------
export function parseMapPrompt(
  rawQuery: string,
  previousIntent?: MapPromptIntent | null
): MapPromptIntent {
  const clean = rawQuery.trim();
  const lower = clean.toLowerCase().replace(/₹/g, ' rs ');

  // Detect whether this looks like a short conversational refinement to the previous turn
  const isRefinement =
    !!previousIntent &&
    /^(only|make it|filter|show only|cheaper|closer|under|within|below|open now|pure veg|veg only|sort by|with wifi|top rated)/i.test(
      lower
    ) &&
    clean.split(/\s+/).length <= 6;

  const base: MapPromptIntent = isRefinement && previousIntent
    ? {
        ...previousIntent,
        rawQuery: clean,
        amenities: [...previousIntent.amenities],
        cravingTerms: [...previousIntent.cravingTerms],
      }
    : {
        rawQuery: clean,
        nearMeRequested: false,
        amenities: [],
        cravingTerms: [],
        sortMode: 'relevance',
      };

  // A. Proximity / "near me"
  if (/\b(near me|nearby|around me|closest|nearest|walking distance|walkable)\b/i.test(lower)) {
    base.nearMeRequested = true;
    if (!isRefinement && !base.radiusKm) {
      base.radiusKm = 3.5;
    }
  }

  // B. Explicit radius ("within 2 km", "under 500 m", "in 1.5km")
  const kmMatch = lower.match(/\b(?:within|under|inside|in|upto|up to|max)?\s*(\d+(?:\.\d+)?)\s*(?:km|kms|kilometers?|kilometres?)\b/i);
  const meterMatch = lower.match(/\b(?:within|under|inside|in|upto|up to|max)?\s*(\d{2,4})\s*(?:m|meters?|metres?)\b/i);
  if (kmMatch) {
    const val = parseFloat(kmMatch[1]);
    if (!Number.isNaN(val) && val > 0 && val <= 50) {
      base.radiusKm = val;
      base.nearMeRequested = true;
    }
  } else if (meterMatch) {
    const meters = parseInt(meterMatch[1], 10);
    if (!Number.isNaN(meters) && meters >= 100) {
      base.radiusKm = Number((meters / 1000).toFixed(2));
      base.nearMeRequested = true;
    }
  }

  // C. Named Delhi locality / metro station
  const mentionedArea = findMentionedLocality(lower);
  if (mentionedArea) {
    base.targetLocationName = mentionedArea.name;
    base.targetCoords = mentionedArea.coords;
    if (!base.radiusKm) base.radiusKm = 3.5;
  }

  // D. Budget cap ("under 400", "below rs 300", "budget", "cheap")
  const budgetMatch = lower.match(/\b(?:under|below|less than|within|max|upto|up to|budget|around)\s*(?:rs\.?|inr)?\s*(\d{2,4})\b/i);
  if (budgetMatch && !/\b(km|kms|m|meter|star|stars)\b/i.test(lower.slice(budgetMatch.index || 0, (budgetMatch.index || 0) + budgetMatch[0].length + 6))) {
    const cap = parseInt(budgetMatch[1], 10);
    if (cap >= 40 && cap <= 5000) {
      base.maxCostForTwo = cap;
    }
  } else if (/\b(cheap|cheapest|budget|affordable|pocket friendly|sasta|student)\b/i.test(lower)) {
    base.maxCostForTwo = base.maxCostForTwo || 450;
    if (/\bcheapest\b/i.test(lower)) base.sortMode = 'budget';
  }

  // E. Minimum rating ("4.5+", "above 4.3", "top rated", "best")
  const ratingMatch = lower.match(/\b(?:above|over|min|rating)?\s*([34]\.\d)\s*(?:\+|stars?|rated)?\b/i);
  if (ratingMatch) {
    const rVal = parseFloat(ratingMatch[1]);
    if (rVal >= 3 && rVal <= 5) base.minRating = rVal;
  } else if (/\b(top rated|highest rated|best rated|popular|famous)\b/i.test(lower)) {
    base.minRating = 4.4;
    base.sortMode = 'rating';
  } else if (/\bbest\b/i.test(lower) && !base.minRating) {
    base.minRating = 4.2;
  }

  // F. Dietary filter
  if (/\b(pure veg|100% veg)\b/i.test(lower)) base.diet = 'veg';
  else if (/\bjain\b/i.test(lower)) base.diet = 'jain';
  else if (/\bvegan\b/i.test(lower)) base.diet = 'vegan';
  else if (/\bhalal\b/i.test(lower)) base.diet = 'halal';
  else if (/\b(non veg|non-veg)\b/i.test(lower)) base.diet = 'non_veg';
  else if (/\b(veg|vegetarian)\b/i.test(lower)) base.diet = 'veg';

  // G. Open Now & Late Night
  if (/\b(open now|open|abhi khula|opened)\b/i.test(lower)) {
    base.onlyOpenNow = true;
  }

  // H. Amenities & Vibe
  const amenityMatchers: [string, RegExp][] = [
    ['wifi', /\b(wifi|wi-fi|work|study|laptop|coworking|plug)\b/i],
    ['rooftop', /\b(rooftop|terrace|sky)\b/i],
    ['outdoor', /\b(outdoor|garden|courtyard|open air|lake)\b/i],
    ['ac', /\b(ac|air conditioned)\b/i],
    ['live_music', /\b(live music|acoustic|music|gig)\b/i],
    ['couple', /\b(couple|date|romantic|aesthetic|cozy)\b/i],
    ['family', /\b(family|kids|group)\b/i],
    ['late_night', /\b(late night|midnight|night)\b/i],
  ];
  for (const [key, regex] of amenityMatchers) {
    if (regex.test(lower) && !base.amenities.includes(key)) {
      base.amenities.push(key);
    }
  }

  // I. Explicit Sort Mode
  if (/\b(closest|nearest|walking distance)\b/i.test(lower)) {
    base.sortMode = 'distance';
  } else if (/\b(sort by rating|top rated|highest rated)\b/i.test(lower)) {
    base.sortMode = 'rating';
  } else if (/\b(sort by price|cheapest|lowest price)\b/i.test(lower)) {
    base.sortMode = 'budget';
  } else if (base.nearMeRequested && base.sortMode === 'relevance') {
    base.sortMode = 'distance';
  }

  // J. Extract Craving / Cuisine / Dish Keywords (strip location/numbers/stop-words)
  let stripped = lower;
  if (mentionedArea?.matchedPhrase) {
    stripped = stripped.replace(new RegExp(escapeRegex(mentionedArea.matchedPhrase), 'gi'), ' ');
  }
  stripped = stripped
    .replace(/\b\d+(?:\.\d+)?\s*(?:km|kms|m|meters?|rs\.?|inr|stars?)\b/gi, ' ')
    .replace(/\b(?:pure\s+veg|non[\s-]+veg|open\s+now|near\s+me|top\s+rated|late\s+night|live\s+music)\b/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ');

  const rawTokens = stripped
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t) && !/^\d+$/.test(t));

  const isCafeGenericOnly = /\b(cafe|cafes|coffee shop)\b/i.test(lower) && rawTokens.length === 0;
  if (isCafeGenericOnly && !isRefinement) {
    rawTokens.push('cafe');
  }

  if (rawTokens.length > 0) {
    const expanded = new Set<string>(isRefinement ? [...base.cravingTerms, ...rawTokens] : rawTokens);
    for (const tok of rawTokens) {
      if (FOOD_SYNONYMS[tok]) {
        FOOD_SYNONYMS[tok].forEach((syn) => expanded.add(syn));
      }
    }
    base.cravingTerms = Array.from(expanded);
    base.rawCravingPhrase = rawTokens.join(' ');
  }

  return base;
}

// ---------------------------------------------------------------------------
// 4. Execution & Structured Chat Response Builder
// ---------------------------------------------------------------------------
export interface RunMapChatOptions {
  query: string;
  restaurants: Restaurant[];
  menuItems: MenuItem[];
  activeLocation: {
    name: string;
    shortName: string;
    isAllDelhi: boolean;
    isLiveGps: boolean;
    latitude?: number;
    longitude?: number;
  };
  previousIntent?: MapPromptIntent | null;
  intentOverride?: MapPromptIntent | null;
  now?: Date;
}

export function runMapChatQuery({
  query,
  restaurants,
  menuItems,
  activeLocation,
  previousIntent,
  intentOverride,
  now = new Date(),
}: RunMapChatOptions): MapChatResponse {
  const intent = intentOverride ?? parseMapPrompt(query, previousIntent);

  // Determine search anchor coordinates & human label
  let anchorCoords: GeoCoordinates = DEFAULT_DELHI_ANCHOR;
  let anchorLabel = 'Central Delhi (Connaught Place)';
  let hasActiveGeoAnchor = false;

  if (intent.targetCoords && intent.targetLocationName) {
    anchorCoords = intent.targetCoords;
    anchorLabel = intent.targetLocationName;
    hasActiveGeoAnchor = true;
  } else if (
    typeof activeLocation.latitude === 'number' &&
    typeof activeLocation.longitude === 'number' &&
    !activeLocation.isAllDelhi
  ) {
    anchorCoords = {
      latitude: activeLocation.latitude,
      longitude: activeLocation.longitude,
    };
    anchorLabel = activeLocation.isLiveGps
      ? `Your GPS (${activeLocation.shortName || activeLocation.name})`
      : activeLocation.shortName || activeLocation.name;
    hasActiveGeoAnchor = true;
  } else if (intent.nearMeRequested) {
    anchorLabel = 'Connaught Place · Default Center';
    hasActiveGeoAnchor = true;
  }

  const effectiveRadiusKm =
    intent.radiusKm ?? (hasActiveGeoAnchor ? 4.5 : 22);

  // Build quick lookup: restaurantId -> MenuItem[]
  const dishesByRest = new Map<string, MenuItem[]>();
  for (const item of menuItems) {
    if (!item.is_available) continue;
    const arr = dishesByRest.get(item.restaurant_id) || [];
    arr.push(item);
    dishesByRest.set(item.restaurant_id, arr);
  }

  const scoreAndFilter = (radiusLimitKm: number, relaxBudget: boolean): MapChatRestaurantMatch[] => {
    const matches: MapChatRestaurantMatch[] = [];

    for (const r of restaurants) {
      if (r.is_active === false) continue;

      const hasCoords = typeof r.latitude === 'number' && typeof r.longitude === 'number';
      const distKm = hasCoords
        ? calculateDistanceKm(anchorCoords.latitude, anchorCoords.longitude, r.latitude, r.longitude)
        : null;

      // 1. Radius Check
      if (distKm !== null && distKm > radiusLimitKm) {
        continue;
      }

      // 2. Open Now Check
      const { isOpenNow, todayHoursLabel } = evaluateRestaurantOpenStatus(r, now);
      if (intent.onlyOpenNow && !isOpenNow) {
        continue;
      }

      // 3. Dietary Check
      const rDiets = (r.dietary_options || []).map((d) => d.toLowerCase());
      const rDishes = dishesByRest.get(r.id) || [];
      if (intent.diet === 'veg') {
        const isPureVegRest = rDiets.some((d) => d.includes('pure veg') || d.includes('vegetarian'));
        const hasVegDishes = rDishes.some((d) => d.dietary_tags?.includes('Veg') || d.dietary_tags?.includes('Pure Veg'));
        if (!isPureVegRest && !hasVegDishes) continue;
      } else if (intent.diet === 'jain') {
        const hasJain = rDiets.some((d) => d.includes('jain')) || rDishes.some((d) => d.dietary_tags?.includes('Jain'));
        if (!hasJain) continue;
      } else if (intent.diet === 'vegan') {
        const hasVegan = rDiets.some((d) => d.includes('vegan')) || rDishes.some((d) => d.dietary_tags?.includes('Vegan'));
        if (!hasVegan) continue;
      } else if (intent.diet === 'halal') {
        if (!rDiets.some((d) => d.includes('halal'))) continue;
      }

      // 4. Budget Check (for two OR specific dish price when craving a non-generic dish)
      const effectiveCost = r.average_cost_for_two || 400;
      const budgetLimit = relaxBudget && intent.maxCostForTwo ? Math.round(intent.maxCostForTwo * 1.35) : intent.maxCostForTwo;
      const isSpecificDishSearch =
        intent.cravingTerms.length > 0 &&
        intent.rawCravingPhrase !== 'cafe' &&
        intent.rawCravingPhrase !== 'cafes';
      if (budgetLimit) {
        const hasAffordableDish =
          isSpecificDishSearch &&
          rDishes.some(
            (d) =>
              d.price <= budgetLimit &&
              intent.cravingTerms.some((t) => d.name.toLowerCase().includes(t))
          );
        if (effectiveCost > budgetLimit && !hasAffordableDish) continue;
      }

      // 5. Minimum Rating Check
      const rating = r.rating_avg || r.rating || 4.3;
      if (intent.minRating && rating < intent.minRating) {
        continue;
      }

      // 6. Amenity Check
      const facilitiesStr = [
        ...(r.facilities || []),
        ...(r.ambience_tags || []),
        ...(r.best_for_tags || []),
        r.wifi_available ? 'wifi wi-fi' : '',
        r.plug_points_available ? 'plug laptop' : '',
      ]
        .join(' ')
        .toLowerCase();

      if (intent.amenities.length > 0) {
        let amenityOk = true;
        for (const am of intent.amenities) {
          if (am === 'wifi' && !/wi-?fi|work|study|laptop/.test(facilitiesStr)) amenityOk = false;
          if (am === 'rooftop' && !/rooftop|terrace/.test(facilitiesStr)) amenityOk = false;
          if (am === 'outdoor' && !/outdoor|garden|open air|patio/.test(facilitiesStr)) amenityOk = false;
          if (am === 'ac' && !/\bac\b|air condition/.test(facilitiesStr)) amenityOk = false;
          if (am === 'live_music' && !/live music|music/.test(facilitiesStr)) amenityOk = false;
          if (am === 'late_night' && !/night|12|1:|2:|3:/.test(JSON.stringify(r.opening_hours || '') + facilitiesStr)) amenityOk = false;
        }
        if (!amenityOk) continue;
      }

      // 7. Dish & Cuisine Craving Match + Collect Matching Dishes
      const restCorpus = [
        r.name,
        r.short_description,
        ...(r.cuisine_types || []),
        ...(r.known_for_dishes || []),
        ...(r.specialty_dishes || []),
        r.landmark || '',
        r.city_area || '',
      ]
        .join(' ')
        .toLowerCase();

      const matchedDishes: MenuItem[] = [];
      let dishMatchWeight = 0;

      if (intent.cravingTerms.length > 0) {
        for (const dish of rDishes) {
          const dText = `${dish.name} ${dish.description || ''} ${dish.category_name || ''}`.toLowerCase();
          const hit = intent.cravingTerms.some((tok) => dText.includes(tok));
          if (hit) {
            matchedDishes.push(dish);
          }
        }
        matchedDishes.sort((a, b) => {
          const aNameHit = intent.cravingTerms.some((t) => a.name.toLowerCase().includes(t)) ? 1 : 0;
          const bNameHit = intent.cravingTerms.some((t) => b.name.toLowerCase().includes(t)) ? 1 : 0;
          if (aNameHit !== bNameHit) return bNameHit - aNameHit;
          return (b.is_must_try ? 1 : 0) - (a.is_must_try ? 1 : 0) || a.price - b.price;
        });

        const corpusHits = intent.cravingTerms.filter((tok) => restCorpus.includes(tok)).length;
        dishMatchWeight = matchedDishes.length * 2.5 + corpusHits * 4;

        if (dishMatchWeight === 0) {
          continue;
        }
      } else {
        // Default: showcase top 2 must-try/featured dishes on card, or first 2 menu items
        const featured = rDishes.filter((d) => d.is_must_try || d.is_featured);
        matchedDishes.push(...(featured.length > 0 ? featured : rDishes).slice(0, 2));
      }

      // 8. Compute Composite Ranking Score & Reasons
      let score = rating * 10 + Math.min((r.rating_count || 20) / 40, 6);
      score += Math.min(dishMatchWeight, 22);
      if (isOpenNow) score += 4;
      if (distKm !== null) {
        score += Math.max(0, 18 - distKm * 3.5);
      }
      if (intent.diet === 'veg' && rDiets.some((d) => d.includes('pure veg'))) {
        score += 6;
      }

      const reasons: string[] = [];
      if (distKm !== null && distKm <= 1.2) reasons.push(`Very Close (${distKm.toFixed(1)} km)`);
      else if (distKm !== null) reasons.push(`${distKm.toFixed(1)} km away`);
      if (rating >= 4.5) reasons.push(`Top Rated ★ ${rating.toFixed(1)}`);
      if (intent.diet === 'veg' && rDiets.some((d) => d.includes('pure veg'))) reasons.push('100% Pure Veg');
      if (matchedDishes.length > 0 && intent.cravingTerms.length > 0) {
        reasons.push(`Serves ${matchedDishes[0].name} (₹${matchedDishes[0].price})`);
      }
      if (r.wifi_available || /wi-?fi/.test(facilitiesStr)) {
        if (intent.amenities.includes('wifi')) reasons.push('Free Wi-Fi');
      }
      if (isOpenNow && intent.onlyOpenNow) reasons.push('Open Now');

      matches.push({
        restaurant: r,
        distanceKm: distKm,
        travelEstimate: distKm !== null ? calculateTravelEstimate(distKm) : null,
        nearestMetro: hasCoords ? getNearestMetroStation(r.latitude, r.longitude) : null,
        isOpenNow,
        todayHoursLabel,
        matchedDishes: matchedDishes.slice(0, 3),
        matchReasons: reasons.slice(0, 3),
        score,
      });
    }

    // Apply Sort Mode
    matches.sort((a, b) => {
      if (intent.sortMode === 'distance') {
        const dA = a.distanceKm ?? 999;
        const dB = b.distanceKm ?? 999;
        if (Math.abs(dA - dB) > 0.2) return dA - dB;
        return b.score - a.score;
      }
      if (intent.sortMode === 'rating') {
        if (intent.cravingTerms.length > 0) {
          const hasDishA = a.matchedDishes.length > 0 ? 1 : 0;
          const hasDishB = b.matchedDishes.length > 0 ? 1 : 0;
          if (hasDishA !== hasDishB) return hasDishB - hasDishA;
        }
        const rA = Math.round((a.restaurant.rating_avg || 4.3) * 5);
        const rB = Math.round((b.restaurant.rating_avg || 4.3) * 5);
        if (rA !== rB) return rB - rA;
        return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
      }
      if (intent.sortMode === 'budget') {
        const cA = a.restaurant.average_cost_for_two || 400;
        const cB = b.restaurant.average_cost_for_two || 400;
        if (cA !== cB) return cA - cB;
        return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
      }
      return b.score - a.score;
    });

    return matches;
  };

  let finalEffectiveRadiusKm = effectiveRadiusKm;
  let allMatches = scoreAndFilter(finalEffectiveRadiusKm, false);
  let relaxedFallbackNote: string | undefined;

  // Smart fallback: expand radius automatically if strict radius returned 0 matches
  if (allMatches.length === 0) {
    const widenedRadius = Math.max(effectiveRadiusKm * 2.5, 12);
    allMatches = scoreAndFilter(widenedRadius, false);
    if (allMatches.length > 0) {
      relaxedFallbackNote = `No exact match within ${effectiveRadiusKm} km — expanded to ${widenedRadius} km around ${anchorLabel}.`;
      finalEffectiveRadiusKm = widenedRadius;
    } else if (intent.maxCostForTwo) {
      allMatches = scoreAndFilter(25, true);
      if (allMatches.length > 0) {
        relaxedFallbackNote = `Showing closest verified matches slightly above ₹${intent.maxCostForTwo} across Delhi NCR.`;
        finalEffectiveRadiusKm = 25;
      }
    }
  }

  // Build active filter chips for UI transparency
  const activeChips: ActiveFilterChip[] = [];
  if (intent.targetLocationName || intent.nearMeRequested) {
    activeChips.push({
      id: 'chip-loc',
      key: 'locality',
      label: `📍 ${anchorLabel}`,
    });
  }
  if (intent.radiusKm) {
    activeChips.push({
      id: 'chip-rad',
      key: 'radius',
      label: `Within ${intent.radiusKm} km`,
    });
  }
  if (intent.rawCravingPhrase) {
    activeChips.push({
      id: 'chip-crave',
      key: 'craving',
      label: `🍽️ ${intent.rawCravingPhrase}`,
    });
  }
  if (intent.diet) {
    activeChips.push({
      id: 'chip-diet',
      key: 'diet',
      label: intent.diet === 'veg' ? '🥗 Pure Veg' : `🥗 ${intent.diet.toUpperCase()}`,
    });
  }
  if (intent.maxCostForTwo) {
    activeChips.push({
      id: 'chip-budget',
      key: 'budget',
      label: `💰 ≤ ₹${intent.maxCostForTwo}`,
    });
  }
  if (intent.minRating) {
    activeChips.push({
      id: 'chip-rating',
      key: 'rating',
      label: `⭐ ${intent.minRating}+ Rated`,
    });
  }
  if (intent.onlyOpenNow) {
    activeChips.push({
      id: 'chip-open',
      key: 'open',
      label: '🟢 Open Now',
    });
  }
  for (const am of intent.amenities) {
    activeChips.push({
      id: `chip-am-${am}`,
      key: 'amenity',
      label: `✨ ${am.replace('_', ' ')}`,
      value: am,
    });
  }

  // Systematic Chat Highlights & Summary Text
  const topMatch = allMatches[0];
  const minCost = allMatches.length > 0
    ? Math.min(...allMatches.map((m) => m.restaurant.average_cost_for_two || 400))
    : null;
  const maxRating = allMatches.length > 0
    ? Math.max(...allMatches.map((m) => m.restaurant.rating_avg || 4.3))
    : null;

  let assistantSummary = '';
  if (allMatches.length === 0) {
    assistantSummary =
      'I could not find an exact cafe match for those combined filters right now. Try broadening your dish keyword or resetting a filter chip below.';
  } else {
    const closestText =
      topMatch?.distanceKm !== null && topMatch?.travelEstimate
        ? ` Closest pick is ${topMatch.restaurant.name} at ${topMatch.distanceKm.toFixed(1)} km (${topMatch.travelEstimate.primaryTimeLabel}).`
        : ` Top pick is ${topMatch.restaurant.name} (★ ${(topMatch.restaurant.rating_avg || 4.5).toFixed(1)}).`;
    assistantSummary = `Found ${allMatches.length} verified spot${allMatches.length === 1 ? '' : 's'} near ${anchorLabel}${
      intent.rawCravingPhrase ? ` for "${intent.rawCravingPhrase}"` : ''
    } with 0% counter markup.${closestText}`;
  }

  const highlights: { label: string; value: string }[] = [];
  if (allMatches.length > 0) {
    highlights.push({ label: 'Matches', value: `${allMatches.length} Cafes` });
    if (topMatch?.distanceKm !== null) {
      highlights.push({ label: 'Closest', value: `${topMatch.distanceKm.toFixed(1)} km` });
    }
    if (maxRating !== null) {
      highlights.push({ label: 'Top Rating', value: `★ ${maxRating.toFixed(1)}` });
    }
    if (minCost !== null) {
      highlights.push({ label: 'From', value: `₹${minCost} for 2` });
    }
  }

  // Contextual follow-up quick prompts
  const followUpSuggestions: string[] = [];
  if (!intent.onlyOpenNow) followUpSuggestions.push('Only open now');
  if (intent.diet !== 'veg') followUpSuggestions.push('Pure veg only');
  if (!intent.maxCostForTwo || intent.maxCostForTwo > 400) followUpSuggestions.push('Under ₹400');
  if (!intent.radiusKm || intent.radiusKm > 2) followUpSuggestions.push('Within 2 km');
  if (!intent.amenities.includes('wifi')) followUpSuggestions.push('With Wi-Fi');

  return {
    intent,
    anchorLabel,
    anchorCoords,
    effectiveRadiusKm: finalEffectiveRadiusKm,
    assistantSummary,
    highlights,
    activeChips,
    results: allMatches.slice(0, 12),
    mapPins: allMatches.slice(0, 55),
    totalMatchedCount: allMatches.length,
    relaxedFallbackNote,
    followUpSuggestions: followUpSuggestions.slice(0, 4),
  };
}
