import Fuse from 'fuse.js';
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
import { calculateCounterSavings } from './discoveryEngine';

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
    | 'sort'
    | 'venue';
  label: string;
  value?: string;
}

export type PromptIntentMode = 'greeting' | 'venue_lookup' | 'discovery';

export interface MapPromptIntent {
  rawQuery: string;
  mode: PromptIntentMode;
  targetRestaurantId?: string;
  targetRestaurantName?: string;
  targetLocationName?: string;
  targetCoords?: GeoCoordinates;
  radiusKm?: number;
  nearMeRequested: boolean;
  maxCostForTwo?: number;
  minRating?: number;
  diet?: 'veg' | 'vegan' | 'jain' | 'halal' | 'non_veg';
  onlyOpenNow?: boolean;
  mealPreference?: 'breakfast' | 'lunch' | 'evening_snacks' | 'dinner' | 'late_night';
  amenities: string[];
  cravingTerms: string[];
  rawCravingPhrase?: string;
  corrections: string[];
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
  assistantTitle: string;
  assistantSummary: string;
  personalizedTip?: string;
  highlights: { label: string; value: string }[];
  activeChips: ActiveFilterChip[];
  results: MapChatRestaurantMatch[];
  mapPins: MapChatRestaurantMatch[];
  totalMatchedCount: number;
  relaxedFallbackNote?: string;
  didYouMeanNote?: string;
  followUpSuggestions: string[];
}

export interface PromptAutocompleteItem {
  id: string;
  kind: 'dish' | 'restaurant' | 'area' | 'prompt';
  label: string;
  sublabel: string;
  promptValue: string;
}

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
    isOpen = currentMin >= openMin || currentMin <= closeMin;
  }

  return { isOpenNow: isOpen, todayHoursLabel: label };
}

// ---------------------------------------------------------------------------
// 2. Localities, Culinary Synonyms, Filler Lists & Cached Fuse.js Indexes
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
  { aliases: ['nangloi'], name: 'Nangloi', latitude: 28.6819, longitude: 77.0644 },
  { aliases: ['janakpuri'], name: 'Janakpuri', latitude: 28.6219, longitude: 77.0878 },
  { aliases: ['tilak nagar'], name: 'Tilak Nagar', latitude: 28.6365, longitude: 77.0965 },
  { aliases: ['paschim vihar'], name: 'Paschim Vihar', latitude: 28.6692, longitude: 77.0956 },
  { aliases: ['punjabi bagh'], name: 'Punjabi Bagh', latitude: 28.6689, longitude: 77.1328 },
  { aliases: ['laxmi nagar'], name: 'Laxmi Nagar', latitude: 28.6305, longitude: 77.2775 },
];

const FOOD_SYNONYMS: Record<string, string[]> = {
  coffee: ['cold coffee', 'cappuccino', 'latte', 'espresso', 'americano', 'mocha', 'frappe', 'brew', 'cafe'],
  chai: ['tea', 'kulhad chai', 'masala chai', 'ice tea', 'matcha'],
  tea: ['chai', 'kulhad chai', 'masala chai', 'ice tea'],
  momo: ['momos', 'dimsum', 'dumpling', 'kurkure momo', 'tandoori momo', 'steamed momo'],
  momos: ['momo', 'dimsum', 'dumpling', 'kurkure momo', 'tandoori momo', 'steamed momo'],
  shake: ['shakes', 'thickshake', 'milkshake', 'oreo', 'kitkat', 'smoothie'],
  shakes: ['shake', 'thickshake', 'milkshake', 'smoothie'],
  pizza: ['margherita', 'woodfired', 'pepperoni', 'farmhouse', 'cheese burst', 'italian'],
  pasta: ['alfredo', 'arrabbiata', 'penne', 'spaghetti', 'mac', 'lasagna', 'italian'],
  burger: ['burgers', 'cheeseburger', 'crispy chicken', 'aloo tikki', 'slider'],
  burgers: ['burger', 'cheeseburger', 'slider'],
  chaap: ['malai chaap', 'afghani chaap', 'tandoori chaap', 'soya'],
  biryani: ['dum biryani', 'hyderabadi', 'murgh', 'pulao'],
  thali: ['combo', 'platter', 'north indian', 'dal makhani'],
  waffle: ['waffles', 'pancake', 'nutella', 'brownie', 'dessert'],
  waffles: ['waffle', 'pancake', 'brownie', 'dessert'],
  dessert: ['waffle', 'cake', 'pastry', 'brownie', 'ice cream', 'tiramisu', 'cheesecake'],
  desserts: ['dessert', 'waffle', 'cake', 'pastry', 'brownie', 'ice cream'],
  sweet: ['dessert', 'cake', 'pastry', 'gulab jamun', 'rasgulla', 'waffle'],
  sweets: ['dessert', 'cake', 'pastry', 'gulab jamun', 'rasgulla', 'waffle'],
  maggi: ['maggie', 'noodles', 'wai wai', 'ramen'],
  noodles: ['chowmein', 'hakka', 'maggi', 'ramen', 'chinese'],
  chinese: ['noodles', 'chowmein', 'manchurian', 'chilli paneer', 'momos', 'spring roll'],
  indian: ['north indian', 'south indian', 'thali', 'paneer', 'dal makhani', 'butter chicken', 'naan'],
  italian: ['pizza', 'pasta', 'lasagna', 'garlic bread'],
  sandwich: ['grilled sandwich', 'club sandwich', 'panini', 'toast', 'sub'],
  fries: ['peri peri', 'loaded fries', 'cheesy fries'],
  paneer: ['paneer tikka', 'kadai paneer', 'shahi paneer', 'chilli paneer'],
  chicken: ['butter chicken', 'chicken tikka', 'tandoori chicken', 'fried chicken'],
  paratha: ['aloo paratha', 'paranthe', 'gobhi paratha', 'paneer paratha'],
  dosa: ['masala dosa', 'idli', 'uttapam', 'south indian'],
  roll: ['kathi roll', 'frankie', 'wrap', 'spring roll'],
  rolls: ['roll', 'kathi roll', 'wrap', 'spring roll'],
  cake: ['pastry', 'truffle', 'cheesecake', 'brownie', 'bakery'],
  bakery: ['cake', 'pastry', 'croissant', 'brownie', 'patisserie'],
  chaat: ['golgappa', 'pani puri', 'tikki', 'papdi', 'bhalla', 'street food'],
  cafe: ['coffee', 'bistro', 'bakery', 'espresso', 'cappuccino', 'latte'],
};

// Broad conversational + Hinglish + UI terms that should NEVER cause a 0-result rejection
const CONVERSATIONAL_STOP_WORDS = new Set([
  'i', 'me', 'my', 'we', 'us', 'our', 'you', 'your', 'a', 'an', 'the', 'is', 'am', 'are', 'was',
  'in', 'on', 'at', 'to', 'for', 'of', 'with', 'without', 'by', 'from', 'and', 'or', 'but', 'so',
  'near', 'nearby', 'around', 'closest', 'close', 'within', 'inside', 'under', 'below', 'less',
  'than', 'above', 'over', 'max', 'min', 'upto', 'around', 'between', 'rs', 'inr', 'rupees', 'rupee',
  'km', 'kms', 'kilometer', 'kilometers', 'm', 'meter', 'meters', 'best', 'top', 'good', 'great',
  'nice', 'awesome', 'amazing', 'famous', 'popular', 'trending', 'verified', 'honest', 'counter',
  'find', 'show', 'give', 'tell', 'suggest', 'recommend', 'need', 'want', 'looking', 'search',
  'restaurants', 'restaurant', 'resturant', 'resturants', 'cafes', 'cafe', 'spots', 'spot', 'places',
  'place', 'outlet', 'outlets', 'shop', 'shops', 'dhaba', 'canteen', 'food', 'eat', 'eating', 'drink',
  'drinking', 'anything', 'something', 'everything', 'some', 'any', 'all', 'only', 'just', 'also',
  'more', 'most', 'which', 'where', 'what', 'who', 'how', 'when', 'why', 'have', 'has', 'had',
  'serving', 'serve', 'serves', 'get', 'rated', 'rating', 'star', 'stars', 'open', 'now', 'currently',
  'today', 'right', 'cheap', 'cheapest', 'cheaper', 'budget', 'affordable', 'pocket', 'friendly',
  'price', 'prices', 'cost', 'rate', 'rates', 'two', 'per', 'person', 'people', 'please', 'pls',
  'plz', 'delhi', 'ncr', 'new', 'station', 'metro', 'area', 'market', 'lane', 'road', 'marg',
  'sector', 'sec', 'block', 'phase', 'colony', 'nagar', 'vihar', 'puram', 'kunj', 'bagh', 'enclave',
  'details', 'detail', 'info', 'information', 'menu', 'menus', 'address', 'location', 'map', 'timing',
  'timings', 'hours', 'phone', 'number', 'contact', 'whatsapp', 'seating', 'hangout', 'chill',
  'friends', 'friend', 'college', 'student', 'students', 'party', 'birthday', 'quiet', 'peaceful',
  'hygienic', 'clean', 'special', 'must', 'try', 'option', 'options', 'available', 'make', 'filter',
  // Common Hinglish / Hindi discovery words
  'bhai', 'yaar', 'dost', 'koi', 'kuch', 'bhi', 'accha', 'achha', 'acha', 'badiya', 'badhiya',
  'mast', 'batao', 'bata', 'dikhao', 'dikha', 'chahiye', 'chaiye', 'milega', 'milti', 'milta',
  'kahan', 'kidhar', 'kaunsa', 'kaun', 'sasta', 'saste', 'abhi', 'khula', 'khuli', 'khule',
  'hai', 'hain', 'ho', 'hoga', 'karo', 'de', 'do', 'lena', 'khana', 'peena', 'pine', 'ka', 'ki',
  'ke', 'ko', 'se', 'me', 'mein', 'pe', 'par', 'tak', 'andar', 'wala', 'wali', 'wale', 'pas', 'paas',
  'aas', 'sabse', 'zyada', 'kam', 'rs', 'rupaiye', 'rupay',
]);

const MEAL_HINT_TERMS = new Set(['breakfast', 'lunch', 'dinner', 'evening', 'morning', 'night', 'midnight', 'snack', 'snacks']);
const DIET_WORDS_TO_STRIP = /\b(pure\s+veg|100%\s+veg|non[\s-]+veg|vegetarian|veg|vegan|jain|halal)\b/gi;
const AMENITY_WORDS_TO_STRIP = /\b(wi-?fi|laptop|study|work|coworking|plug|rooftop|terrace|sky|outdoor|garden|courtyard|open\s+air|patio|air\s+conditioned|ac|live\s+music|acoustic|music|gig|couple|date|romantic|aesthetic|cozy|family|kids|group|late\s+night|midnight)\b/gi;

interface EngineIndexes {
  key: string;
  culinaryWords: Set<string>;
  culinaryList: string[];
  dishFuse: Fuse<string>;
  popularDishPhrases: string[];
  restaurantFuse: Fuse<Restaurant>;
  areaItems: { name: string; search: string; latitude: number; longitude: number }[];
  areaFuse: Fuse<{ name: string; search: string; latitude: number; longitude: number }>;
  dishesByRest: Map<string, MenuItem[]>;
}

let cachedIndexes: EngineIndexes | null = null;

function buildOrGetIndexes(
  restaurants: Restaurant[],
  menuItems: MenuItem[]
): EngineIndexes {
  const key = `${restaurants.length}:${menuItems.length}:${restaurants[0]?.id || ''}`;
  if (cachedIndexes && cachedIndexes.key === key) {
    return cachedIndexes;
  }

  const dishesByRest = new Map<string, MenuItem[]>();
  const culinaryWords = new Set<string>(Object.keys(FOOD_SYNONYMS));
  Object.values(FOOD_SYNONYMS).forEach((arr) =>
    arr.forEach((phrase) =>
      phrase.split(/\s+/).forEach((w) => {
        if (w.length >= 3) culinaryWords.add(w);
      })
    )
  );

  const dishFreq = new Map<string, number>();

  for (const item of menuItems) {
    if (!item.is_available) continue;
    const arr = dishesByRest.get(item.restaurant_id) || [];
    arr.push(item);
    dishesByRest.set(item.restaurant_id, arr);

    const words = `${item.name} ${item.category_name || ''}`
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/);
    for (const w of words) {
      if (w.length >= 3 && !CONVERSATIONAL_STOP_WORDS.has(w)) {
        culinaryWords.add(w);
      }
    }

    const cleanName = item.name.trim();
    if (cleanName.length >= 4 && cleanName.length <= 28) {
      const k = cleanName.toLowerCase();
      dishFreq.set(k, (dishFreq.get(k) || 0) + 1);
    }
  }

  for (const r of restaurants) {
    const tokens = [
      ...(r.cuisine_types || []),
      ...(r.known_for_dishes || []),
      ...(r.specialty_dishes || []),
    ]
      .join(' ')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/);
    for (const w of tokens) {
      if (w.length >= 3 && !CONVERSATIONAL_STOP_WORDS.has(w)) {
        culinaryWords.add(w);
      }
    }
  }

  const culinaryList = Array.from(culinaryWords);
  const dishFuse = new Fuse(culinaryList, {
    includeScore: true,
    threshold: 0.34,
    minMatchCharLength: 3,
  });

  const popularDishPhrases = Array.from(dishFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 120)
    .map(([name]) => name);

  const restaurantFuse = new Fuse(restaurants, {
    keys: [
      { name: 'name', weight: 0.7 },
      { name: 'city_area', weight: 0.15 },
      { name: 'landmark', weight: 0.15 },
    ],
    includeScore: true,
    threshold: 0.3,
    minMatchCharLength: 3,
  });

  const areaItems: { name: string; search: string; latitude: number; longitude: number }[] = [];
  const seenAreaNames = new Set<string>();

  for (const s of SHORTHAND_AREA_CANDIDATES) {
    seenAreaNames.add(s.name.toLowerCase());
    areaItems.push({
      name: s.name,
      search: [s.name, ...s.aliases].join(' '),
      latitude: s.latitude,
      longitude: s.longitude,
    });
  }
  for (const loc of DELHI_LOCATIONS) {
    if (!seenAreaNames.has(loc.shortName.toLowerCase())) {
      seenAreaNames.add(loc.shortName.toLowerCase());
      areaItems.push({
        name: loc.shortName,
        search: `${loc.shortName} ${loc.name} ${loc.metroStation}`,
        latitude: loc.latitude,
        longitude: loc.longitude,
      });
    }
  }
  for (const st of DELHI_METRO_STATIONS) {
    const label = `${st.name} Metro`;
    if (!seenAreaNames.has(label.toLowerCase())) {
      areaItems.push({
        name: label,
        search: `${st.name} metro`,
        latitude: st.latitude,
        longitude: st.longitude,
      });
    }
  }

  const areaFuse = new Fuse(areaItems, {
    keys: ['search', 'name'],
    includeScore: true,
    threshold: 0.28,
    minMatchCharLength: 3,
  });

  cachedIndexes = {
    key,
    culinaryWords,
    culinaryList,
    dishFuse,
    popularDishPhrases,
    restaurantFuse,
    areaItems,
    areaFuse,
    dishesByRest,
  };
  return cachedIndexes;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePhrase(text: string, phrase: string): boolean {
  const re = new RegExp(`(?:^|\\b)${escapeRegex(phrase)}(?:\\b|$)`, 'i');
  return re.test(text);
}

function findMentionedLocality(
  queryLower: string,
  indexes?: EngineIndexes
): { name: string; coords: GeoCoordinates; matchedPhrase: string; correctedFrom?: string } | null {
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

  for (const st of DELHI_METRO_STATIONS) {
    if (containsWholePhrase(queryLower, st.name.toLowerCase())) {
      return {
        name: `${st.name} Metro`,
        coords: { latitude: st.latitude, longitude: st.longitude },
        matchedPhrase: st.name.toLowerCase(),
      };
    }
  }

  // Fuzzy fallback for misspelled area names after "in / near / at <area>"
  if (indexes) {
    const locHintMatch = queryLower.match(/\b(?:in|near|at|around|to|ke paas|mein)\s+([a-z]{4,}(?:\s+[a-z]{3,})?)/i);
    if (locHintMatch) {
      const candidate = locHintMatch[1].trim();
      const firstWord = candidate.split(/\s+/)[0];
      if (!CONVERSATIONAL_STOP_WORDS.has(firstWord) && !indexes.culinaryWords.has(firstWord)) {
        const areaHits = indexes.areaFuse.search(candidate);
        if (areaHits[0] && (areaHits[0].score ?? 1) <= 0.26) {
          const hit = areaHits[0].item;
          return {
            name: hit.name,
            coords: { latitude: hit.latitude, longitude: hit.longitude },
            matchedPhrase: candidate,
            correctedFrom: candidate,
          };
        }
      }
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// 3. Entity-First Natural Language Parser (Zero-API-Key Option 1)
// ---------------------------------------------------------------------------
export function parseMapPrompt(
  rawQuery: string,
  previousIntent?: MapPromptIntent | null,
  indexes?: EngineIndexes
): MapPromptIntent {
  const clean = rawQuery.trim();
  const normalizedNum = clean
    .toLowerCase()
    .replace(/₹/g, ' rs ')
    .replace(/(\d),(\d{3})/g, '$1$2')
    .replace(/\b(\d+(?:\.\d+)?)k\b/gi, (_, num) => String(Math.round(parseFloat(num) * 1000)));

  // 1. Greeting / Help intent
  if (/^(hi+|hello+|hey+|hlo|namaste|help|start|kya hai|what can you do|menu maps)\W*$/i.test(clean)) {
    return {
      rawQuery: clean,
      mode: 'greeting',
      nearMeRequested: true,
      radiusKm: 3.5,
      amenities: [],
      cravingTerms: [],
      corrections: [],
      sortMode: 'relevance',
    };
  }

  // 2. Check conversational follow-up refinement
  const isRefinement =
    !!previousIntent &&
    previousIntent.mode !== 'greeting' &&
    /^(only|make it|filter|show only|cheaper|closer|under|within|below|open now|pure veg|veg only|veg|non veg|sort by|with wifi|top rated|more|what about|aur|kam|sasta|\d+\s*km|\d+\s*rs)/i.test(
      normalizedNum
    ) &&
    clean.split(/\s+/).length <= 6;

  const base: MapPromptIntent = isRefinement && previousIntent
    ? {
        ...previousIntent,
        rawQuery: clean,
        mode: 'discovery',
        corrections: [],
        amenities: [...previousIntent.amenities],
        cravingTerms: [...previousIntent.cravingTerms],
      }
    : {
        rawQuery: clean,
        mode: 'discovery',
        nearMeRequested: false,
        amenities: [],
        cravingTerms: [],
        corrections: [],
        sortMode: 'relevance',
      };

  // Clear direct venue lock if user enters a fresh non-refinement query
  if (!isRefinement) {
    delete base.targetRestaurantId;
    delete base.targetRestaurantName;
  }

  // 3. Direct Venue Lookup (e.g. "Mocha Moments Cafe menu", "Tell me about Wenger's")
  if (!isRefinement && indexes) {
    const venueCandidate = normalizedNum
      .replace(/\b(tell me about|details of|menu of|menu for|about|is|where is|timing of|timings of|hours of|phone of|contact|address of|open now|menu|price|prices|cafe|restaurant|kahan hai|ka|ki|ke|the)\b/gi, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (venueCandidate.length >= 4 && !indexes.culinaryWords.has(venueCandidate)) {
      const venueHits = indexes.restaurantFuse.search(venueCandidate);
      if (venueHits[0] && (venueHits[0].score ?? 1) <= 0.22) {
        const v = venueHits[0].item;
        // Avoid triggering venue lookup if the candidate matches a generic locality name
        const isJustArea = SHORTHAND_AREA_CANDIDATES.some((a) =>
          a.aliases.includes(venueCandidate)
        );
        if (!isJustArea) {
          base.mode = 'venue_lookup';
          base.targetRestaurantId = v.id;
          base.targetRestaurantName = v.name;
          if (typeof v.latitude === 'number' && typeof v.longitude === 'number') {
            base.targetCoords = { latitude: v.latitude, longitude: v.longitude };
            base.targetLocationName = v.city_area || v.landmark || v.name;
            base.radiusKm = 2.0;
          }
          return base;
        }
      }
    }
  }

  // A. Proximity / "near me"
  if (/\b(near me|nearby|around me|closest|nearest|walking distance|walkable|aas paas|mere paas|pass me|mere pas)\b/i.test(normalizedNum)) {
    base.nearMeRequested = true;
    if (!isRefinement && !base.radiusKm) {
      base.radiusKm = 3.5;
    }
  }

  // B. Explicit Radius ("within 2 km", "under 500 m", "1.5km")
  const kmMatch = normalizedNum.match(/\b(?:within|under|inside|in|upto|up to|max)?\s*(\d+(?:\.\d+)?)\s*(?:km|kms|kilometers?|kilometres?)\b/i);
  const meterMatch = normalizedNum.match(/\b(?:within|under|inside|in|upto|up to|max)?\s*(\d{2,4})\s*(?:m|meters?|metres?)\b/i);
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

  // C. Named Delhi Locality / Metro Station (with fuzzy typo support)
  const mentionedArea = findMentionedLocality(normalizedNum, indexes);
  if (mentionedArea) {
    base.targetLocationName = mentionedArea.name;
    base.targetCoords = mentionedArea.coords;
    if (!base.radiusKm) base.radiusKm = 3.5;
    if (mentionedArea.correctedFrom) {
      base.corrections.push(`${mentionedArea.correctedFrom} → ${mentionedArea.name}`);
    }
  }

  // D. Budget Cap (English + Hinglish patterns: "under 400", "400 tak", "400 me", "rs 300")
  const prefixBudget = normalizedNum.match(
    /\b(?:under|below|less than|within|max|upto|up to|budget|around|rs\.?|inr)\s*(?:rs\.?|inr)?\s*(\d{2,4})\b/i
  );
  const suffixBudget = normalizedNum.match(
    /\b(\d{2,4})\s*(?:rs\.?|inr|rupees?|rupay|tak|ke andar|andar|mein|me|wala|under|below)\b/i
  );
  const budgetCandidateMatch = prefixBudget || suffixBudget;
  if (budgetCandidateMatch) {
    const idxStart = budgetCandidateMatch.index || 0;
    const windowSlice = normalizedNum.slice(Math.max(0, idxStart - 4), idxStart + budgetCandidateMatch[0].length + 8);
    if (!/\b(km|kms|meter|meters|star|stars|sector|phase|block)\b/i.test(windowSlice)) {
      const cap = parseInt(budgetCandidateMatch[1], 10);
      if (cap >= 40 && cap <= 5000) {
        base.maxCostForTwo = cap;
      }
    }
  } else if (/\b(cheap|cheapest|budget|affordable|pocket friendly|sasta|saste|student)\b/i.test(normalizedNum)) {
    base.maxCostForTwo = base.maxCostForTwo || 450;
    if (/\b(cheapest|sasta|saste)\b/i.test(normalizedNum)) base.sortMode = 'budget';
  }

  // E. Minimum Rating
  const ratingMatch = normalizedNum.match(/\b(?:above|over|min|rating)?\s*([34]\.\d)\s*(?:\+|stars?|rated)?\b/i);
  if (ratingMatch) {
    const rVal = parseFloat(ratingMatch[1]);
    if (rVal >= 3 && rVal <= 5) base.minRating = rVal;
  } else if (/\b(top rated|highest rated|best rated|popular|famous|sabse accha)\b/i.test(normalizedNum)) {
    base.minRating = 4.4;
    base.sortMode = 'rating';
  } else if (/\bbest\b/i.test(normalizedNum) && !base.minRating) {
    base.minRating = 4.2;
  }

  // F. Dietary Filter
  if (/\b(pure veg|100% veg)\b/i.test(normalizedNum)) base.diet = 'veg';
  else if (/\bjain\b/i.test(normalizedNum)) base.diet = 'jain';
  else if (/\bvegan\b/i.test(normalizedNum)) base.diet = 'vegan';
  else if (/\bhalal\b/i.test(normalizedNum)) base.diet = 'halal';
  else if (/\b(non veg|non-veg)\b/i.test(normalizedNum)) base.diet = 'non_veg';
  else if (/\b(veg|vegetarian)\b/i.test(normalizedNum)) base.diet = 'veg';

  // G. Open Now & Meal Window
  if (/\b(open now|open|abhi khula|khula|opened)\b/i.test(normalizedNum)) {
    base.onlyOpenNow = true;
  }
  if (/\b(breakfast|morning)\b/i.test(normalizedNum)) base.mealPreference = 'breakfast';
  else if (/\blunch\b/i.test(normalizedNum)) base.mealPreference = 'lunch';
  else if (/\b(evening|snacks?)\b/i.test(normalizedNum)) base.mealPreference = 'evening_snacks';
  else if (/\bdinner\b/i.test(normalizedNum)) base.mealPreference = 'dinner';
  else if (/\b(late night|midnight)\b/i.test(normalizedNum)) base.mealPreference = 'late_night';

  // H. Soft Amenities & Vibes
  const amenityMatchers: [string, RegExp][] = [
    ['wifi', /\b(wi-?fi|work|study|laptop|coworking|plug)\b/i],
    ['rooftop', /\b(rooftop|terrace|sky)\b/i],
    ['outdoor', /\b(outdoor|garden|courtyard|open air|patio|lake)\b/i],
    ['ac', /\b(\bac\b|air conditioned)\b/i],
    ['live_music', /\b(live music|acoustic|music|gig)\b/i],
    ['couple', /\b(couple|date|romantic|aesthetic|cozy)\b/i],
    ['family', /\b(family|kids|group|party|birthday|friends|hangout)\b/i],
    ['late_night', /\b(late night|midnight|night)\b/i],
  ];
  for (const [key, regex] of amenityMatchers) {
    if (regex.test(normalizedNum) && !base.amenities.includes(key)) {
      base.amenities.push(key);
    }
  }

  // I. Explicit Sort Mode
  if (/\b(closest|nearest|walking distance|sabse paas)\b/i.test(normalizedNum)) {
    base.sortMode = 'distance';
  } else if (/\b(sort by rating|top rated|highest rated)\b/i.test(normalizedNum)) {
    base.sortMode = 'rating';
  } else if (/\b(sort by price|cheapest|lowest price|sasta)\b/i.test(normalizedNum)) {
    base.sortMode = 'budget';
  } else if (base.nearMeRequested && base.sortMode === 'relevance') {
    base.sortMode = 'distance';
  }

  // J. Entity-First Culinary Extraction (Strip all non-food entities BEFORE matching dishes!)
  let stripped = normalizedNum;
  if (mentionedArea?.matchedPhrase) {
    stripped = stripped.replace(new RegExp(escapeRegex(mentionedArea.matchedPhrase), 'gi'), ' ');
  }
  stripped = stripped
    .replace(/\b\d+(?:\.\d+)?\s*(?:km|kms|m|meters?|rs\.?|inr|stars?|tak|me|mein|wala)?\b/gi, ' ')
    .replace(/\b(?:near\s+me|top\s+rated|highest\s+rated|best\s+rated|open\s+now|pocket\s+friendly)\b/gi, ' ')
    .replace(DIET_WORDS_TO_STRIP, ' ')
    .replace(AMENITY_WORDS_TO_STRIP, ' ')
    .replace(/[^a-z0-9\s]/g, ' ');

  const candidateTokens = stripped
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(
      (t) =>
        t.length >= 3 &&
        !CONVERSATIONAL_STOP_WORDS.has(t) &&
        !MEAL_HINT_TERMS.has(t) &&
        !/^\d+$/.test(t)
    );

  // Match against real culinary lexicon (with Fuse typo tolerance); ignore unknown chatter!
  const matchedCulinaryTokens: string[] = [];
  for (const tok of candidateTokens) {
    if (!indexes || indexes.culinaryWords.has(tok) || FOOD_SYNONYMS[tok]) {
      matchedCulinaryTokens.push(tok);
    } else if (tok.length >= 4) {
      const fuzzyHits = indexes.dishFuse.search(tok);
      if (fuzzyHits[0] && (fuzzyHits[0].score ?? 1) <= 0.28) {
        const corrected = fuzzyHits[0].item;
        matchedCulinaryTokens.push(corrected);
        base.corrections.push(`${tok} → ${corrected}`);
      }
    }
  }

  // If user specifically asked for "cafe / coffee shop" with no other dish, set gentle 'cafe' token
  if (
    matchedCulinaryTokens.length === 0 &&
    /\b(cafe|cafes|coffee shop)\b/i.test(normalizedNum) &&
    !isRefinement
  ) {
    matchedCulinaryTokens.push('cafe');
  }

  if (matchedCulinaryTokens.length > 0) {
    const expanded = new Set<string>(
      isRefinement ? [...base.cravingTerms, ...matchedCulinaryTokens] : matchedCulinaryTokens
    );
    for (const tok of matchedCulinaryTokens) {
      if (FOOD_SYNONYMS[tok]) {
        FOOD_SYNONYMS[tok].forEach((syn) => expanded.add(syn));
      }
    }
    base.cravingTerms = Array.from(expanded);
    base.rawCravingPhrase = matchedCulinaryTokens.join(' ');
  }

  return base;
}

// ---------------------------------------------------------------------------
// 4. Execution, 4-Tier Progressive Relaxation & Personalized Reply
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
  const indexes = buildOrGetIndexes(restaurants, menuItems);
  const intent = intentOverride ?? parseMapPrompt(query, previousIntent, indexes);

  // Anchor resolution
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

  const baseRadiusKm = intent.radiusKm ?? (hasActiveGeoAnchor ? 4.5 : 22);

  const scoreAndFilter = (opts: {
    radiusLimitKm: number;
    strictAmenities: boolean;
    relaxBudget: boolean;
    skipCravingGate?: boolean;
  }): MapChatRestaurantMatch[] => {
    const matches: MapChatRestaurantMatch[] = [];

    for (const r of restaurants) {
      if (r.is_active === false) continue;

      const hasCoords = typeof r.latitude === 'number' && typeof r.longitude === 'number';
      const distKm = hasCoords
        ? calculateDistanceKm(anchorCoords.latitude, anchorCoords.longitude, r.latitude, r.longitude)
        : null;

      if (distKm !== null && distKm > opts.radiusLimitKm) {
        continue;
      }

      const { isOpenNow, todayHoursLabel } = evaluateRestaurantOpenStatus(r, now);
      if (intent.onlyOpenNow && !isOpenNow) {
        continue;
      }

      const rDiets = (r.dietary_options || []).map((d) => d.toLowerCase());
      const rDishes = indexes.dishesByRest.get(r.id) || [];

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

      const effectiveCost = r.average_cost_for_two || 400;
      const budgetLimit = opts.relaxBudget && intent.maxCostForTwo
        ? Math.round(intent.maxCostForTwo * 1.35)
        : intent.maxCostForTwo;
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

      const rating = r.rating_avg || r.rating || 4.3;
      if (intent.minRating && rating < intent.minRating) {
        continue;
      }

      // Amenities & Vibes (Strict in Tier 1, Bonus in Tier 2+)
      const facilitiesStr = [
        ...(r.facilities || []),
        ...(r.ambience_tags || []),
        ...(r.best_for_tags || []),
        r.wifi_available ? 'wifi wi-fi' : '',
        r.plug_points_available ? 'plug laptop' : '',
      ]
        .join(' ')
        .toLowerCase();

      let amenityBonus = 0;
      if (intent.amenities.length > 0) {
        let matchedCount = 0;
        let hardMiss = false;
        for (const am of intent.amenities) {
          let hit = false;
          if (am === 'wifi') hit = /wi-?fi|work|study|laptop/.test(facilitiesStr);
          else if (am === 'rooftop') hit = /rooftop|terrace|open air/.test(facilitiesStr);
          else if (am === 'outdoor') hit = /outdoor|garden|open air|patio|rooftop/.test(facilitiesStr);
          else if (am === 'ac') hit = /\bac\b|air condition/.test(facilitiesStr);
          else if (am === 'live_music') hit = /live music|music/.test(facilitiesStr);
          else if (am === 'couple') hit = /couple|date|cozy|aesthetic|cafe|rooftop/.test(facilitiesStr + ' ' + r.short_description.toLowerCase());
          else if (am === 'family') hit = /family|seating|dine|north indian|cafe/.test(facilitiesStr + ' ' + (r.cuisine_types || []).join(' ').toLowerCase());
          else if (am === 'late_night') hit = /night|12:|1:|2:|3:/.test(JSON.stringify(r.opening_hours || '') + facilitiesStr);

          if (hit) matchedCount++;
          else if (am === 'wifi' || am === 'rooftop' || am === 'live_music') hardMiss = true;
        }
        if (opts.strictAmenities && hardMiss) continue;
        amenityBonus = matchedCount * 6;
      }

      // Dish & Cuisine Craving Match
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

      if (intent.cravingTerms.length > 0 && !opts.skipCravingGate) {
        for (const dish of rDishes) {
          const dText = `${dish.name} ${dish.description || ''} ${dish.category_name || ''}`.toLowerCase();
          const hit = intent.cravingTerms.some((tok) => dText.includes(tok));
          if (hit) matchedDishes.push(dish);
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
        const featured = rDishes.filter((d) => d.is_must_try || d.is_featured);
        matchedDishes.push(...(featured.length > 0 ? featured : rDishes).slice(0, 2));
      }

      // Composite Score
      let score = rating * 10 + Math.min((r.rating_count || 20) / 40, 6);
      score += Math.min(dishMatchWeight, 22) + amenityBonus;
      if (isOpenNow) score += 4;
      if (intent.targetRestaurantId === r.id) score += 1000;
      if (distKm !== null) {
        score += Math.max(0, 18 - distKm * 3.5);
      }
      if (intent.diet === 'veg' && rDiets.some((d) => d.includes('pure veg'))) {
        score += 6;
      }
      if (intent.mealPreference && r.meal_types?.some((m) => m.toLowerCase().includes(intent.mealPreference!.split('_')[0]))) {
        score += 5;
      }

      const reasons: string[] = [];
      if (distKm !== null && distKm <= 1.2) reasons.push(`Very Close (${distKm.toFixed(1)} km)`);
      else if (distKm !== null) reasons.push(`${distKm.toFixed(1)} km away`);
      if (rating >= 4.5) reasons.push(`★ ${rating.toFixed(1)} Rated`);
      if (intent.diet === 'veg' && rDiets.some((d) => d.includes('pure veg'))) reasons.push('100% Pure Veg');
      if (matchedDishes.length > 0 && intent.cravingTerms.length > 0) {
        reasons.push(`${matchedDishes[0].name} ₹${matchedDishes[0].price}`);
      }
      if (r.wifi_available || /wi-?fi/.test(facilitiesStr)) {
        if (intent.amenities.includes('wifi')) reasons.push('Free Wi-Fi');
      }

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

    matches.sort((a, b) => {
      if (intent.targetRestaurantId) {
        if (a.restaurant.id === intent.targetRestaurantId) return -1;
        if (b.restaurant.id === intent.targetRestaurantId) return 1;
      }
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
          if (hasDishA !== hasDishB) return bDishDelta(hasDishA, hasDishB);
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

  function bDishDelta(a: number, b: number) {
    return b - a;
  }

  // 4-Tier Progressive Relaxation Pipeline (Zero Dead-End Guarantee)
  let finalRadiusKm = baseRadiusKm;
  let allMatches = scoreAndFilter({
    radiusLimitKm: finalRadiusKm,
    strictAmenities: true,
    relaxBudget: false,
  });
  let relaxedFallbackNote: string | undefined;

  if (allMatches.length === 0 && intent.amenities.length > 0) {
    allMatches = scoreAndFilter({
      radiusLimitKm: finalRadiusKm,
      strictAmenities: false,
      relaxBudget: false,
    });
    if (allMatches.length > 0) {
      relaxedFallbackNote = `Showing best nearby matches around ${anchorLabel} (relaxed strict amenity tag filter).`;
    }
  }

  if (allMatches.length === 0) {
    const widened = Math.max(Math.round(baseRadiusKm * 2.5), 12);
    allMatches = scoreAndFilter({
      radiusLimitKm: widened,
      strictAmenities: false,
      relaxBudget: false,
    });
    if (allMatches.length > 0) {
      finalRadiusKm = widened;
      relaxedFallbackNote = `Expanded search radius to ${widened} km around ${anchorLabel} to bring you the closest verified spots.`;
    }
  }

  if (allMatches.length === 0) {
    finalRadiusKm = 30;
    allMatches = scoreAndFilter({
      radiusLimitKm: 30,
      strictAmenities: false,
      relaxBudget: true,
    });
    if (allMatches.length > 0) {
      relaxedFallbackNote = `Showing top matching spots across Delhi NCR${
        intent.maxCostForTwo ? ` (expanded slightly above ₹${intent.maxCostForTwo})` : ''
      }.`;
    }
  }

  // Final safety net: never leave user empty-handed if restaurants exist
  if (allMatches.length === 0 && restaurants.length > 0) {
    finalRadiusKm = 30;
    allMatches = scoreAndFilter({
      radiusLimitKm: 30,
      strictAmenities: false,
      relaxBudget: true,
      skipCravingGate: true,
    });
    if (allMatches.length > 0) {
      relaxedFallbackNote = `Showing the top verified cafes nearest to ${anchorLabel}. Try refining with a dish like Coffee, Pizza, Momos, or Pure Veg.`;
    }
  }

  // Active Filter Chips
  const activeChips: ActiveFilterChip[] = [];
  if (intent.targetRestaurantName) {
    activeChips.push({
      id: 'chip-venue',
      key: 'venue',
      label: `🏠 ${intent.targetRestaurantName}`,
    });
  }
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
      label: `Within ${finalRadiusKm} km`,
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

  // Personalized Title & Summary
  const topMatch = allMatches[0];
  const minCost = allMatches.length > 0
    ? Math.min(...allMatches.map((m) => m.restaurant.average_cost_for_two || 400))
    : null;
  const maxRating = allMatches.length > 0
    ? Math.max(...allMatches.map((m) => m.restaurant.rating_avg || 4.3))
    : null;

  let assistantTitle = 'Smart Local Picks';
  let assistantSummary = '';
  let personalizedTip: string | undefined;

  if (intent.mode === 'greeting') {
    assistantTitle = 'Menu Maps Local Guide';
    assistantSummary = `Namaste! Tell me any craving, budget, metro station, or vibe (like "pure veg pizza under ₹400" or "best cafe near Hudson Lane"). Right now, I've pinned ${allMatches.length} verified spots around ${anchorLabel}.`;
    personalizedTip = 'All prices shown are exact in-store counter rates with 0% delivery app markup.';
  } else if (intent.mode === 'venue_lookup' && topMatch) {
    const r = topMatch.restaurant;
    const rating = (r.rating_avg || r.rating || 4.5).toFixed(1);
    assistantTitle = r.name;
    assistantSummary = `${r.name} in ${r.landmark || r.city_area || r.city} is rated ★${rating} (${topMatch.isOpenNow ? 'Open Now' : topMatch.todayHoursLabel}), around ₹${r.average_cost_for_two || 400} for two.${
      topMatch.matchedDishes[0]
        ? ` Popular counter pick: ${topMatch.matchedDishes[0].name} at ₹${topMatch.matchedDishes[0].price}.`
        : ''
    }`;
    if (topMatch.nearestMetro) {
      personalizedTip = `Nearest metro: ${topMatch.nearestMetro.name} (${topMatch.nearestMetro.walkingMinutes} min walk).`;
    }
  } else if (topMatch) {
    const r = topMatch.restaurant;
    const savings = calculateCounterSavings(r.average_cost_for_two || 400);
    const closestPhrase =
      topMatch.distanceKm !== null && topMatch.travelEstimate
        ? `${topMatch.distanceKm.toFixed(1)} km away (${topMatch.travelEstimate.primaryTimeLabel})`
        : `in ${r.city_area || r.city}`;

    assistantTitle = intent.rawCravingPhrase
      ? `Top Picks for "${intent.rawCravingPhrase}"`
      : `Best Matches Near ${anchorLabel}`;

    assistantSummary = `Found ${allMatches.length} verified cafe${
      allMatches.length === 1 ? '' : 's'
    } near ${anchorLabel}${
      intent.rawCravingPhrase ? ` serving ${intent.rawCravingPhrase}` : ''
    }. Top pick ${r.name} is ${closestPhrase} (★${(r.rating_avg || 4.5).toFixed(1)}, ₹${
      r.average_cost_for_two || 400
    } for 2).`;

    if (topMatch.matchedDishes[0]) {
      personalizedTip = `Try ${topMatch.matchedDishes[0].name} at ₹${topMatch.matchedDishes[0].price} — save ~₹${savings.totalSavings} ordering direct vs delivery apps.`;
    }
  } else {
    assistantTitle = 'No Active Cafes';
    assistantSummary = 'Try adjusting a filter chip below or searching across All Delhi NCR.';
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
      highlights.push({ label: 'Counter From', value: `₹${minCost} / 2` });
    }
  }

  const didYouMeanNote =
    intent.corrections.length > 0
      ? `Smart match applied: ${intent.corrections.join(', ')}`
      : undefined;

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
    effectiveRadiusKm: finalRadiusKm,
    assistantTitle,
    assistantSummary,
    personalizedTip,
    highlights,
    activeChips,
    results: allMatches.slice(0, 12),
    mapPins: allMatches.slice(0, 55),
    totalMatchedCount: allMatches.length,
    relaxedFallbackNote,
    didYouMeanNote,
    followUpSuggestions: followUpSuggestions.slice(0, 4),
  };
}

// ---------------------------------------------------------------------------
// 5. Instant Live Autocomplete Suggestions (Client-side < 5ms)
// ---------------------------------------------------------------------------
export function getMapPromptSuggestions(
  partialInput: string,
  restaurants: Restaurant[],
  menuItems: MenuItem[]
): PromptAutocompleteItem[] {
  const q = partialInput.trim().toLowerCase();
  if (q.length < 2) return [];

  const indexes = buildOrGetIndexes(restaurants, menuItems);
  const items: PromptAutocompleteItem[] = [];
  const seen = new Set<string>();

  // 1. Matching Areas / Metros
  const areaHits = indexes.areaFuse.search(q).slice(0, 2);
  for (const hit of areaHits) {
    const key = `area:${hit.item.name}`;
    if (!seen.has(key)) {
      seen.add(key);
      items.push({
        id: key,
        kind: 'area',
        label: `Best cafes in ${hit.item.name}`,
        sublabel: 'Neighborhood · Live distance & map zoom',
        promptValue: `Best cafes in ${hit.item.name}`,
      });
    }
  }

  // 2. Matching Specific Restaurants
  const restHits = indexes.restaurantFuse.search(q).slice(0, 2);
  for (const hit of restHits) {
    const r = hit.item;
    const key = `rest:${r.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      items.push({
        id: key,
        kind: 'restaurant',
        label: r.name,
        sublabel: `${r.city_area || r.landmark || r.city} · ★ ${(r.rating_avg || 4.4).toFixed(1)} · ₹${r.average_cost_for_two || 400}`,
        promptValue: `Tell me about ${r.name}`,
      });
    }
  }

  // 3. Matching Dish Phrases
  for (const dishName of indexes.popularDishPhrases) {
    if (dishName.includes(q)) {
      const cap = dishName.replace(/\b\w/g, (c) => c.toUpperCase());
      const key = `dish:${cap}`;
      if (!seen.has(key)) {
        seen.add(key);
        items.push({
          id: key,
          kind: 'dish',
          label: `${cap} near me`,
          sublabel: 'Verified counter menu dish',
          promptValue: `${cap} near me`,
        });
        if (items.length >= 6) break;
      }
    }
  }

  return items.slice(0, 6);
}
