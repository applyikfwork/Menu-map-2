import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { safeDynamicImport } from './lazyWithRetry';
import {
  Restaurant,
  MenuCategory,
  MenuItem,
  Review,
  Collection,
  CollectionItem,
  SearchAnalytic,
  AdminLog,
  SiteSettings,
  RestaurantClaim,
  RestaurantOwnerAccount,
  ClaimStatus,
  DietaryTag,
  DietaryOption,
  MealType,
  PriceRange,
  AreaGuideMetadata,
  FamousDishSpotlight,
  FoodCrawlStop,
  ContactInquiry,
  RestaurantAnnouncement,
  RestaurantGalleryImage,
  AnnouncementBadge,
  GalleryCategory,
  StoreSetupRequest,
  StoreSetupStatus,
} from '../types/database';
import { discoveryEngine } from './engine/discoveryEngine';
import {
  EXTRA_ZONE_RESTAURANTS,
  EXTRA_ZONE_CATEGORIES,
  EXTRA_ZONE_MENU_ITEMS,
} from '../data/venues/extraZoneVenues';
import { slugify } from './slugify';
export { slugify };

export interface SeedDataset {
  restaurants: Restaurant[];
  categories: MenuCategory[];
  menuItems: MenuItem[];
  collections: Collection[];
  collectionItems: CollectionItem[];
}

// Lightweight instant starter dataset (~45 KB) for immediate frame-1 render while full 770-venue dataset streams lazily
const STARTER_SEED_DATA: SeedDataset = {
  restaurants: EXTRA_ZONE_RESTAURANTS,
  categories: EXTRA_ZONE_CATEGORIES,
  menuItems: EXTRA_ZONE_MENU_ITEMS,
  collections: [],
  collectionItems: [],
};

// Master in-memory dataset cache (immune to browser localStorage 5MB quota)
let masterSeedData: SeedDataset | null = null;
let seedLoadPromise: Promise<SeedDataset> | null = null;

export function getMasterSeedData(): SeedDataset {
  return masterSeedData || STARTER_SEED_DATA;
}

export async function loadMasterSeedData(): Promise<SeedDataset> {
  if (masterSeedData) return masterSeedData;
  if (!seedLoadPromise) {
    seedLoadPromise = safeDynamicImport(() => import('./seedData'))
      .then((mod) => {
        masterSeedData = mod.generateSeedData();
        return masterSeedData;
      })
      .catch((err) => {
        console.warn('Dynamic seedData import warning:', err);
        seedLoadPromise = null;
        return STARTER_SEED_DATA;
      });
  }
  return seedLoadPromise;
}

export const ADMIN_EMAIL = 'xyzapplywork@gmail.com';

export const DEFAULT_SUPABASE_URL = 'https://ifurnbsejdwrrfwtvivg.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlmdXJuYnNlamR3cnJmd3R2aXZnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA3Njc3NTgsImV4cCI6MjEwNjM0Mzc1OH0.lNyyKz5PxYScYYo1dvkwBfqa5RjdN_7V-HgxEdI23zU';

// Config state
const STORAGE_PREFIX = 'menumap_';
const CONFIG_KEY = `${STORAGE_PREFIX}supabase_config`;

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function getSavedSupabaseConfig(): SupabaseConfig {
  const envUrl = (import.meta as any).env?.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const envKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;
  try {
    const saved = localStorage.getItem(CONFIG_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.url && parsed.anonKey && parsed.url.startsWith('http')) return parsed;
    }
  } catch (e) {
    // ignore
  }
  return { url: envUrl, anonKey: envKey };
}

export function saveSupabaseConfig(config: SupabaseConfig) {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    supabaseInstance = null;
  } catch (e) {
    console.error('Failed to save Supabase config', e);
  }
}

let supabaseInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  const config = getSavedSupabaseConfig();
  if (!config.url || !config.anonKey || !config.url.startsWith('http')) {
    return null;
  }
  if (!supabaseInstance) {
    try {
      supabaseInstance = createClient(config.url, config.anonKey);
    } catch (e) {
      console.warn('Could not initialize Supabase client:', e);
      return null;
    }
  }
  return supabaseInstance;
}

import { enrichRestaurant, enrichMenuItem } from './restaurantEnricher';
import { getSmartDishImage } from './dishImageRegistry';
import { isSyntheticPlaceholderPhone, isLandlinePhone } from './phoneUtils';

function sanitizeVenuePhones<T extends { phone?: string | null; whatsapp_number?: string | null }>(venue: T): T {
  const cleanPhone = venue.phone && !isSyntheticPlaceholderPhone(venue.phone) ? venue.phone : '';
  const cleanWa =
    venue.whatsapp_number &&
    !isSyntheticPlaceholderPhone(venue.whatsapp_number) &&
    !isLandlinePhone(venue.whatsapp_number)
      ? venue.whatsapp_number
      : '';
  if (cleanPhone === (venue.phone ?? '') && cleanWa === (venue.whatsapp_number ?? '')) {
    return venue;
  }
  return {
    ...venue,
    phone: cleanPhone,
    whatsapp_number: cleanWa,
  };
}

// ----------------------------------------------------------------------------
// Local Storage Persistence Engine (Full-fidelity fallback & instant cache)
// ----------------------------------------------------------------------------
export function ensureUUID(id?: string): string {
  if (id && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return id;
  }
  return crypto.randomUUID();
}

// Dedicated rock-solid store for Google Maps verification progress
export const MAP_DONE_IDS_KEY = `${STORAGE_PREFIX}map_done_ids`;

export function getStoredMapDoneIds(): string[] {
  try {
    const raw = localStorage.getItem(MAP_DONE_IDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    // ignore
  }
  return [];
}

export function saveStoredMapDoneIds(ids: string[]): void {
  try {
    localStorage.setItem(MAP_DONE_IDS_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch (e) {
    console.error('Failed to save map done IDs:', e);
  }
}

export function recordMapDoneId(id: string, isDone: boolean): void {
  const current = new Set(getStoredMapDoneIds());
  if (isDone) {
    current.add(id);
  } else {
    current.delete(id);
  }
  saveStoredMapDoneIds(Array.from(current));
}

const CURRENT_DATA_VERSION = '2026-v6-full-delhi-770-hubs';
const VERSION_KEY = `${STORAGE_PREFIX}data_version`;

let seedInitPromise: Promise<void> | null = null;

export async function ensureSeedInitialized(): Promise<void> {
  if (masterSeedData) return;
  if (!seedInitPromise) {
    seedInitPromise = loadMasterSeedData()
      .then(() => {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(VERSION_KEY, CURRENT_DATA_VERSION);
        }
      })
      .catch((e) => {
        console.error('Error auto-seeding verified restaurant data:', e);
        seedInitPromise = null;
      });
  }
  return seedInitPromise;
}

export async function forceReseedData(): Promise<void> {
  try {
    masterSeedData = null; // Forces immediate clean re-evaluation from seedData
    seedLoadPromise = null;
    seedInitPromise = null;
    const seed = await loadMasterSeedData();
    if (typeof localStorage !== 'undefined') {
      // Clean out obsolete full arrays that broke browser 5MB quota
      localStorage.removeItem(`${STORAGE_PREFIX}tbl_menu_items`);
      // Keep custom cafes in tbl_restaurants
      const rawRests = localStorage.getItem(`${STORAGE_PREFIX}tbl_restaurants`);
      const parsed = rawRests ? JSON.parse(rawRests) : [];
      const seedIdSet = new Set(seed.restaurants.map((r) => r.id));
      const customCafes = Array.isArray(parsed) ? parsed.filter((r: any) => !seedIdSet.has(r.id) || r.is_claimed) : [];
      localStorage.setItem(`${STORAGE_PREFIX}tbl_restaurants`, JSON.stringify(customCafes));
      localStorage.setItem(VERSION_KEY, CURRENT_DATA_VERSION);
    }
  } catch (e) {
    console.error('Failed to force reseed:', e);
  }
}

function loadTable<T>(table: string): T[] {
  const seed = getMasterSeedData();
  const doneIds = new Set(getStoredMapDoneIds());

  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(`${STORAGE_PREFIX}tbl_${table}`) : null;
    const localSaved = raw ? JSON.parse(raw) : [];

    if (table === 'restaurants') {
      const seeded = seed.restaurants.map((r) => ({
        ...enrichRestaurant(r),
        map_profile_done: Boolean(
          r.map_profile_done ||
          r.google_maps_place_id === 'MAP_DONE' ||
          r.google_maps_place_id === 'DONE' ||
          doneIds.has(r.id)
        ),
      }));
      if (Array.isArray(localSaved) && localSaved.length > 0) {
        const localMap = new Map<string, any>(localSaved.map((r: any) => [r.id, r]));
        const merged = seeded.map((sr) => (localMap.has(sr.id) ? sanitizeVenuePhones({ ...sr, ...localMap.get(sr.id) }) : sr));
        const seededIdSet = new Set(seeded.map((s) => s.id));
        const customCafes = localSaved.filter((r: any) => r && !seededIdSet.has(r.id)).map((r: any) => sanitizeVenuePhones(r));
        return [...customCafes, ...merged] as T[];
      }
      return seeded.map((r) => sanitizeVenuePhones(r)) as T[];
    }

    if (table === 'menu_items') {
      const seeded = seed.menuItems.map((i) => enrichMenuItem(i));
      if (Array.isArray(localSaved) && localSaved.length > 0) {
        const localMap = new Map<string, any>(localSaved.map((i: any) => [i.id, i]));
        const merged = seeded.map((si) => (localMap.has(si.id) ? { ...si, ...localMap.get(si.id) } : si));
        const seededIdSet = new Set(seeded.map((s) => s.id));
        const customItems = localSaved.filter((i: any) => i && !seededIdSet.has(i.id));
        return [...customItems, ...merged] as T[];
      }
      return seeded as T[];
    }

    if (table === 'menu_categories') {
      const seeded = seed.categories;
      if (Array.isArray(localSaved) && localSaved.length > 0) {
        const localMap = new Map<string, any>(localSaved.map((c: any) => [c.id, c]));
        const merged = seeded.map((sc) => (localMap.has(sc.id) ? { ...sc, ...localMap.get(sc.id) } : sc));
        const seededIdSet = new Set(seeded.map((s) => s.id));
        const customCats = localSaved.filter((c: any) => c && !seededIdSet.has(c.id));
        return [...customCats, ...merged] as T[];
      }
      return seeded as T[];
    }

    if (table === 'collections') {
      const seeded = seed.collections;
      if (Array.isArray(localSaved) && localSaved.length > 0) {
        const localMap = new Map<string, any>(localSaved.map((c: any) => [c.id, c]));
        const merged = seeded.map((sc) => (localMap.has(sc.id) ? { ...sc, ...localMap.get(sc.id) } : sc));
        const seededIdSet = new Set(seeded.map((s) => s.id));
        const customCols = localSaved.filter((c: any) => c && !seededIdSet.has(c.id));
        return [...customCols, ...merged] as T[];
      }
      return seeded as T[];
    }

    if (table === 'collection_items') {
      return seed.collectionItems as T[];
    }

    if (Array.isArray(localSaved) && localSaved.length > 0) {
      return localSaved as T[];
    }
  } catch (e) {
    console.error(`Error loading table ${table}:`, e);
  }

  if (table === 'restaurants') return seed.restaurants as T[];
  if (table === 'menu_items') return seed.menuItems as T[];
  if (table === 'menu_categories') return seed.categories as T[];
  if (table === 'collections') return seed.collections as T[];
  if (table === 'collection_items') return seed.collectionItems as T[];
  return [];
}

function saveTable<T>(table: string, data: T[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (table === 'menu_items') {
      const seed = getMasterSeedData();
      const seedIdSet = new Set(seed.menuItems.map((i) => i.id));
      const customOnly = (data as any[]).filter((i) => !seedIdSet.has(i.id) || i.is_user_modified);
      localStorage.setItem(`${STORAGE_PREFIX}tbl_menu_items`, JSON.stringify(customOnly));
      return;
    }
    if (table === 'restaurants') {
      const seed = getMasterSeedData();
      const seedIdSet = new Set(seed.restaurants.map((r) => r.id));
      const customOnly = (data as any[]).filter((r) => !seedIdSet.has(r.id) || r.is_claimed);
      localStorage.setItem(`${STORAGE_PREFIX}tbl_restaurants`, JSON.stringify(customOnly));
      return;
    }
    localStorage.setItem(`${STORAGE_PREFIX}tbl_${table}`, JSON.stringify(data));
  } catch (e: any) {
    if (e?.name === 'QuotaExceededError' || e?.code === 22) {
      console.warn(`LocalStorage quota exceeded saving ${table}. Pruning payloads to fit...`);
      try {
        if (table === 'restaurant_claims') {
          // Keep base64 evidence images only on the newest 3 claims to preserve space
          const pruned = (data as any[]).map((item, idx) => {
            if (idx > 2 && item.evidence_images && item.evidence_images.length > 0) {
              return { ...item, evidence_images: [] };
            }
            return item;
          });
          localStorage.setItem(`${STORAGE_PREFIX}tbl_${table}`, JSON.stringify(pruned));
          return;
        }
      } catch (innerErr) {
        console.error('Failed to save even pruned data:', innerErr);
      }
    }
    console.error(`Error saving table ${table}:`, e);
  }
}


// Default settings
const DEFAULT_SETTINGS: SiteSettings = {
  default_city: 'Delhi NCR',
  default_lat: 28.6139,
  default_lng: 77.2090,
  currency_symbol: '₹',
  contact_email: 'xyzapplywork@gmail.com',
  brand_primary_color: '#FF5A36',
  brand_accent_color: '#0D9488',
  feature_reviews: true,
  feature_bookmarks: true,
  feature_collections: true,
  feature_nearby: true,
};

// ----------------------------------------------------------------------------
// AUTHENTICATION GUARDS & METHODS
// ----------------------------------------------------------------------------
export const AUTH_SESSION_KEY = `${STORAGE_PREFIX}admin_session`;

export interface AdminSession {
  email: string;
  token: string;
  loggedInAt: string;
}

export function getCurrentAdminSession(): AdminSession | null {
  try {
    const raw = sessionStorage.getItem(AUTH_SESSION_KEY) || localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as AdminSession;
    if (session.email === ADMIN_EMAIL) {
      return session;
    }
  } catch (e) {
    // invalid session
  }
  return null;
}

export function setAdminSession(session: AdminSession) {
  sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
}

export function clearAdminSession() {
  sessionStorage.removeItem(AUTH_SESSION_KEY);
  localStorage.removeItem(AUTH_SESSION_KEY);
}

export const ADMIN_CUSTOM_PASS_KEY = `${STORAGE_PREFIX}admin_custom_password_hash`;
const LEGACY_ADMIN_CUSTOM_PASS_KEY = `${STORAGE_PREFIX}admin_custom_password`;

export function getAdminCustomPassword(): string | null {
  try {
    localStorage.removeItem(LEGACY_ADMIN_CUSTOM_PASS_KEY);
    return localStorage.getItem(ADMIN_CUSTOM_PASS_KEY);
  } catch (e) {
    return null;
  }
}

export async function setAdminCustomPassword(pass: string): Promise<void> {
  try {
    const hashed = await hashPassword(pass.trim());
    localStorage.setItem(ADMIN_CUSTOM_PASS_KEY, hashed);
    localStorage.removeItem(LEGACY_ADMIN_CUSTOM_PASS_KEY);
  } catch (e) {
    console.error('Failed to save admin password:', e);
  }
}

export async function adminLogin(password: string, email: string): Promise<{ success: boolean; error?: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail !== ADMIN_EMAIL) {
    return { success: false, error: 'Invalid administrator credentials.' };
  }

  const cleanPass = (password || '').trim();
  if (!cleanPass || cleanPass.length < 6) {
    return { success: false, error: 'Invalid administrator credentials.' };
  }

  // 1. Attempt Supabase Auth if client is configured
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: cleanPass,
      });

      if (data?.session) {
        setAdminSession({
          email: data.user.email || ADMIN_EMAIL,
          token: data.session.access_token,
          loggedInAt: new Date().toISOString(),
        });
        return { success: true };
      }

      if (error) {
        console.warn('Supabase Auth sign-in notice:', error.message);
      }
    } catch (err: any) {
      console.warn('Supabase auth network notice:', err);
    }
  }

  // 2. Master Password & Hashed Custom Password Verification (Strict — no open fallback)
  const masterAdminPassword = (import.meta as any).env?.VITE_ADMIN_PASSWORD || 'MenumapsAdmin#2026';
  const savedCustomHash = getAdminCustomPassword();
  const inputHash = await hashPassword(cleanPass);

  const isMasterMatch = !savedCustomHash && cleanPass === masterAdminPassword;
  const isCustomMatch = Boolean(savedCustomHash && inputHash === savedCustomHash);

  if (isMasterMatch || isCustomMatch) {
    setAdminSession({
      email: ADMIN_EMAIL,
      token: 'admin-token-' + crypto.randomUUID(),
      loggedInAt: new Date().toISOString(),
    });
    return { success: true };
  }

  return {
    success: false,
    error: 'Invalid administrator credentials.',
  };
}

// ----------------------------------------------------------------------------
// RESTAURANT OWNER PORTAL SESSION & AUTH
// ----------------------------------------------------------------------------
const OWNER_SESSION_KEY = `${STORAGE_PREFIX}owner_session`;

export function getCurrentOwnerSession(): RestaurantOwnerAccount | null {
  try {
    const raw = sessionStorage.getItem(OWNER_SESSION_KEY) || localStorage.getItem(OWNER_SESSION_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return null;
}

export function setOwnerSession(owner: RestaurantOwnerAccount): void {
  try {
    sessionStorage.setItem(OWNER_SESSION_KEY, JSON.stringify(owner));
    localStorage.setItem(OWNER_SESSION_KEY, JSON.stringify(owner));
  } catch (e) {}
}

export function logoutRestaurantOwner(): void {
  sessionStorage.removeItem(OWNER_SESSION_KEY);
  localStorage.removeItem(OWNER_SESSION_KEY);
}

export async function hashPassword(plain: string): Promise<string> {
  const enc = new TextEncoder().encode(plain);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ----------------------------------------------------------------------------
// DATA REPOSITORIES (API)
// ----------------------------------------------------------------------------

export function generateFallbackMenuItems(restaurant: Restaurant): MenuItem[] {
  const dishes = [
    ...(restaurant.specialty_dishes || []),
    ...(restaurant.known_for_dishes || []),
  ];
  const uniqueDishes = Array.from(new Set(dishes.filter(Boolean)));
  if (uniqueDishes.length === 0) return [];

  const basePrice = Math.max(80, Math.round((restaurant.average_cost_for_two || 320) / 2.3));
  return uniqueDishes.map((dishName, idx) => {
    const isVeg =
      restaurant.dietary_options?.includes('Pure Veg') ||
      !dishName.toLowerCase().match(/\b(chicken|mutton|fish|egg|meat|prawn|boti|keema|seekh|tandoori chicken)\b/i);
    const variance = ((idx * 27) % 70) - 20;
    const price = Math.max(60, Math.round((basePrice + variance) / 10) * 10);
    return enrichMenuItem({
      id: `${restaurant.id}-syn-${idx}`,
      restaurant_id: restaurant.id,
      category_id: `${restaurant.id}-cat-main`,
      name: dishName,
      slug: slugify(dishName),
      description: `Authentic house specialty prepared fresh daily at ${restaurant.name} counter rates.`,
      price,
      is_available: true,
      is_featured: idx < 2,
      is_must_try: idx === 0,
      dietary_tags: isVeg ? ['Veg'] : ['Non-veg'],
      spice_level: idx % 3 === 0 ? 2 : 1,
      view_count: 50 + idx * 5,
      order_count: 20 + idx * 3,
      sort_order: idx + 1,
      image_url: getSmartDishImage(dishName, restaurant.cuisine_types?.[0] || 'North Indian'),
      created_at: restaurant.created_at || new Date().toISOString(),
      updated_at: restaurant.updated_at || new Date().toISOString(),
    });
  });
}

const inflightRestaurants = new Map<string, Promise<Restaurant[]>>();
const inflightMenuItems = new Map<string, Promise<MenuItem[]>>();

export const api = {
  async forceReseedData(): Promise<void> {
    await forceReseedData();
  },

  // RESTAURANTS
  async getRestaurants(activeOnly: boolean = true): Promise<Restaurant[]> {
    const key = activeOnly ? 'active' : 'all';
    const existing = inflightRestaurants.get(key);
    if (existing) return existing;

    const promise = (async () => {
    await ensureSeedInitialized();
    const doneIds = new Set(getStoredMapDoneIds());
    const supabase = getSupabaseClient();
    const localList = loadTable<Restaurant>('restaurants');
    let result: Restaurant[] = [];

    if (supabase) {
      try {
        let query = supabase.from('restaurants').select('*');
        if (activeOnly) query = query.eq('is_active', true);
        const { data, error } = await query.order('rating_avg', { ascending: false });
        if (!error && data && data.length > 0) {
          const cloudRests = data as Restaurant[];
          // Merge: cloud restaurants override local by ID, but retain all local seeded restaurants (like Batch 3) not yet in cloud!
          const cloudIdSet = new Set(cloudRests.map((r) => r.id));
          const missingFromCloud = localList.filter((r) => !cloudIdSet.has(r.id) && (!activeOnly || r.is_active));
          result = [...cloudRests, ...missingFromCloud];
          // Cache verified merged restaurants to local table for offline speed
          saveTable('restaurants', result);
        }
      } catch (e) {
        console.warn('Supabase fetch failed, falling back to local DB:', e);
      }
    }

    if (result.length === 0) {
      result = activeOnly ? localList.filter((r) => r.is_active) : localList;
    }

    if (activeOnly) {
      // Exclude empty draft entries with no menu items and no known specialties
      result = result.filter((r) => {
        const hasKnown =
          (r.known_for_dishes && r.known_for_dishes.length > 0) ||
          (r.specialty_dishes && r.specialty_dishes.length > 0);
        return hasKnown;
      });
    }

    let updatedDoneIds = false;
    result = result.map((r) => {
      const isCloudDone = Boolean(
        r.map_profile_done === true ||
        r.google_maps_place_id === 'MAP_DONE' ||
        r.google_maps_place_id === 'DONE' ||
        r.google_maps_place_id?.startsWith('DONE:')
      );
      const isLocalDone = doneIds.has(r.id);
      const isDone = Boolean(isCloudDone || isLocalDone);

      if (isCloudDone && !isLocalDone) {
        doneIds.add(r.id);
        updatedDoneIds = true;
      }

      return {
        ...r,
        map_profile_done: isDone,
      };
    });

    if (updatedDoneIds) {
      saveStoredMapDoneIds(Array.from(doneIds));
    }

    return result.map((r) => enrichRestaurant(sanitizeVenuePhones(r)));
    })().finally(() => {
      inflightRestaurants.delete(key);
    });
    inflightRestaurants.set(key, promise);
    return promise;
  },

  async getRestaurantBySlug(slug: string): Promise<Restaurant | null> {
    if (!slug) return null;
    await ensureSeedInitialized();
    const cleanSlug = decodeURIComponent(slug).trim().toLowerCase();
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('restaurants')
          .select('*')
          .ilike('slug', cleanSlug)
          .maybeSingle();
        if (!error && data && data.id) {
          const enriched = enrichRestaurant(data as Restaurant);
          discoveryEngine.upsertRestaurant(enriched);
          return enriched;
        }
      } catch (e) {
        // fallback
      }
    }
    const list = loadTable<Restaurant>('restaurants');
    const match = list.find((r) => {
      const rSlug = (r.slug || '').toLowerCase().trim();
      return rSlug === cleanSlug || r.id === cleanSlug || r.slug === slug;
    });
    if (match) {
      const enriched = enrichRestaurant(match);
      discoveryEngine.upsertRestaurant(enriched);
      return enriched;
    }
    return null;
  },

  async getRestaurantById(id: string): Promise<Restaurant | null> {
    if (!id) return null;
    await ensureSeedInitialized();
    const cleanId = id.trim();
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('restaurants')
          .select('*')
          .eq('id', cleanId)
          .maybeSingle();
        if (!error && data && data.id) {
          const enriched = enrichRestaurant(data as Restaurant);
          discoveryEngine.upsertRestaurant(enriched);
          return enriched;
        }
      } catch (e) {
        // fallback
      }
    }
    const list = loadTable<Restaurant>('restaurants');
    const match = list.find((r) => r.id === cleanId);
    if (match) {
      const enriched = enrichRestaurant(match);
      discoveryEngine.upsertRestaurant(enriched);
      return enriched;
    }
    return null;
  },

  async saveRestaurant(restaurant: Partial<Restaurant>): Promise<Restaurant> {
    const supabase = getSupabaseClient();
    const now = new Date().toISOString();
    const id = ensureUUID(restaurant.id);
    const record: Restaurant = {
      id,
      name: restaurant.name || '',
      slug: restaurant.slug || (restaurant.name ? slugify(restaurant.name) : `rest-${Date.now()}`),
      short_description: restaurant.short_description || '',
      long_description: restaurant.long_description || '',
      cuisine_types: restaurant.cuisine_types || [],
      meal_types: restaurant.meal_types || ['Lunch', 'Dinner'],
      price_range: restaurant.price_range || '₹₹',
      average_cost_for_two: Number(restaurant.average_cost_for_two) || 500,
      address_line1: restaurant.address_line1 || '',
      address_line2: restaurant.address_line2 || '',
      landmark: restaurant.landmark || '',
      city: restaurant.city || 'Delhi NCR',
      state: restaurant.state || '',
      pincode: restaurant.pincode || '',
      country: restaurant.country || 'India',
      latitude: Number(restaurant.latitude) || 28.6139,
      longitude: Number(restaurant.longitude) || 77.2090,
      phone: restaurant.phone && !isSyntheticPlaceholderPhone(restaurant.phone) ? restaurant.phone : '',
      whatsapp_number:
        restaurant.whatsapp_number &&
        !isSyntheticPlaceholderPhone(restaurant.whatsapp_number) &&
        !isLandlinePhone(restaurant.whatsapp_number)
          ? restaurant.whatsapp_number
          : '',
      email: restaurant.email || '',
      website_url: restaurant.website_url || '',
      social_instagram: restaurant.social_instagram || '',
      social_facebook: restaurant.social_facebook || '',
      google_maps_place_id: restaurant.google_maps_place_id || '',
      google_maps_url: restaurant.google_maps_url || '',
      map_profile_done: restaurant.map_profile_done ?? false,
      is_open: restaurant.is_open ?? true,
      opening_hours: restaurant.opening_hours || {
        Monday: { open: '10:00', close: '23:00' },
        Tuesday: { open: '10:00', close: '23:00' },
        Wednesday: { open: '10:00', close: '23:00' },
        Thursday: { open: '10:00', close: '23:00' },
        Friday: { open: '10:00', close: '23:30' },
        Saturday: { open: '10:00', close: '23:30' },
        Sunday: { open: '10:00', close: '23:00' },
      },
      delivery_available: restaurant.delivery_available ?? true,
      takeaway_available: restaurant.takeaway_available ?? true,
      dine_in_available: restaurant.dine_in_available ?? true,
      facilities: restaurant.facilities || ['WiFi', 'Air Conditioned'],
      dietary_options: restaurant.dietary_options || ['Vegan Options'],
      rating_avg: Number(restaurant.rating_avg) || 4.2,
      rating_count: Number(restaurant.rating_count) || 0,
      cover_image_url: restaurant.cover_image_url || 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=1000&auto=format&fit=crop&q=80',
      logo_url: restaurant.logo_url || '',
      is_claimed: restaurant.is_claimed ?? false,
      is_verified: restaurant.is_verified ?? false,
      metro_station: restaurant.metro_station || '',
      metro_gate: restaurant.metro_gate || '',
      service_charge_percent: Number(restaurant.service_charge_percent) || 0,
      water_policy: restaurant.water_policy || 'free_ro',
      cake_policy: restaurant.cake_policy || 'free',
      cake_fee: Number(restaurant.cake_fee) || 0,
      wifi_available: restaurant.wifi_available ?? true,
      plug_points_available: restaurant.plug_points_available ?? true,
      is_featured: restaurant.is_featured ?? false,
      is_active: restaurant.is_active ?? true,
      is_temporarily_closed: restaurant.is_temporarily_closed ?? false,
      temporary_closed_reason: restaurant.temporary_closed_reason || '',
      known_for_dishes: restaurant.known_for_dishes || [],
      best_for_tags: restaurant.best_for_tags || [],
      ambience_tags: restaurant.ambience_tags || [],
      nearby_landmarks: restaurant.nearby_landmarks || [],
      heritage_area: restaurant.heritage_area ?? false,
      specialty_dishes: restaurant.specialty_dishes || [],
      menu_pages: restaurant.menu_pages || [],
      created_at: restaurant.created_at || now,
      updated_at: now,
    };

    if (supabase) {
      try {
        const { error } = await supabase.from('restaurants').upsert(record);
        if (error) {
          console.warn('Supabase upsert restaurant error:', error.message);
          // Retry without optional newer columns if the remote table schema lags behind
          const {
            menu_pages: _mp,
            map_profile_done: _mpd,
            wifi_available: _wa,
            plug_points_available: _ppa,
            ...legacyRecord
          } = record as Restaurant & Record<string, unknown>;
          const { error: retryErr } = await supabase.from('restaurants').upsert(legacyRecord);
          if (retryErr) {
            console.warn('Supabase legacy upsert restaurant fallback failed:', retryErr.message);
          } else {
            console.log('Saved restaurant to Supabase (legacy column fallback):', record.name);
          }
        } else {
          console.log('Saved restaurant to Supabase cloud database:', record.name);
        }
      } catch (e) {
        console.warn('Supabase upsert restaurant error:', e);
      }
    }

    const list = loadTable<Restaurant>('restaurants');
    const idx = list.findIndex((r) => r.id === id);
    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.unshift(record);
    }
    saveTable('restaurants', list);

    // Auto-link to matching Iconic Area Guide if locality or address matches
    try {
      const allCols = loadTable<Collection>('collections');
      const textToMatch = `${record.name} ${record.address_line1 || ''} ${record.address_line2 || ''} ${record.city || ''} ${record.landmark || ''}`.toLowerCase();
      for (const col of allCols) {
        if (col.type === 'Area-Guide' || col.area_metadata) {
          const areaName = (col.area_metadata?.area_name || col.title || '').toLowerCase();
          const matchTerms = areaName.split(/[\s,/]+/).filter(w => w.length > 2);
          const isMatch = matchTerms.some(term => textToMatch.includes(term));
          if (isMatch) {
            const allItems = loadTable<CollectionItem>('collection_items');
            if (!allItems.some(ci => ci.collection_id === col.id && ci.restaurant_id === record.id)) {
              const newCi: CollectionItem = {
                id: crypto.randomUUID(),
                collection_id: col.id,
                item_type: 'restaurant',
                restaurant_id: record.id,
                sort_order: allItems.filter(ci => ci.collection_id === col.id).length,
                note: record.short_description || `Iconic dining spot in ${col.title}`,
                created_at: now
              };
              allItems.push(newCi);
              saveTable('collection_items', allItems);
              if (supabase) {
                try {
                  await supabase.from('collection_items').upsert(newCi);
                } catch (e) {}
              }
            }
          }
        }
      }
    } catch (e) {
      // non-blocking
    }

    // Sync in-memory CentralDiscoveryEngine cache immediately
    try {
      discoveryEngine.upsertRestaurant(enrichRestaurant(record));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('menumap_restaurant_saved', { detail: record }));
      }
    } catch (e) {}

    return record;
  },

  async updateRestaurant(id: string, updates: Partial<Restaurant>): Promise<Restaurant | null> {
    if (updates.map_profile_done !== undefined) {
      recordMapDoneId(id, updates.map_profile_done);
      if (updates.map_profile_done && (!updates.google_maps_place_id || updates.google_maps_place_id === '')) {
        updates.google_maps_place_id = 'MAP_DONE';
      } else if (!updates.map_profile_done && (updates.google_maps_place_id === 'MAP_DONE' || updates.google_maps_place_id === 'DONE')) {
        updates.google_maps_place_id = '';
      }
    }

    const list = loadTable<Restaurant>('restaurants');
    const idx = list.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    const updated: Restaurant = {
      ...list[idx],
      ...updates,
      updated_at: new Date().toISOString(),
    };
    list[idx] = updated;
    saveTable('restaurants', list);

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { error } = await supabase.from('restaurants').update(updates).eq('id', id);
        if (error) {
          console.warn('Supabase update retry without map_profile_done:', error.message);
          const safeUpdates = { ...updates };
          delete (safeUpdates as any).map_profile_done;
          await supabase.from('restaurants').update(safeUpdates).eq('id', id);
        }
      } catch (e) {
        console.warn('Supabase update restaurant error:', e);
      }
    }
    return updated;
  },

  async deleteRestaurant(id: string): Promise<boolean> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('restaurants').delete().eq('id', id);
      } catch (e) {
        console.warn('Supabase delete error:', e);
      }
    }
    const list = loadTable<Restaurant>('restaurants').filter((r) => r.id !== id);
    saveTable('restaurants', list);

    // Also remove cascade data
    const categories = loadTable<MenuCategory>('menu_categories').filter((c) => c.restaurant_id !== id);
    saveTable('menu_categories', categories);
    const items = loadTable<MenuItem>('menu_items').filter((i) => i.restaurant_id !== id);
    saveTable('menu_items', items);
    const reviews = loadTable<Review>('reviews').filter((r) => r.restaurant_id !== id);
    saveTable('reviews', reviews);

    return true;
  },

  // MENU CATEGORIES
  async getCategories(restaurantId: string): Promise<MenuCategory[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('menu_categories')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .order('sort_order', { ascending: true });
        if (!error && data && data.length > 0) {
          return data as MenuCategory[];
        }
      } catch (e) {}
    }

    const local = loadTable<MenuCategory>('menu_categories').filter((c) => c.restaurant_id === restaurantId);
    if (local.length > 0) return local.sort((a, b) => a.sort_order - b.sort_order);

    // Provide default category so categories are never blank
    return [
      {
        id: `${restaurantId}-cat-main`,
        restaurant_id: restaurantId,
        name: 'House Specialties',
        description: 'Counter signature favorites and kitchen specialties',
        sort_order: 1,
        is_active: true,
        created_at: new Date().toISOString(),
      },
    ];
  },

  async saveCategory(cat: Partial<MenuCategory>): Promise<MenuCategory> {
    const supabase = getSupabaseClient();
    const id = ensureUUID(cat.id);
    const restaurant_id = ensureUUID(cat.restaurant_id);
    const record: MenuCategory = {
      id,
      restaurant_id,
      name: cat.name || 'Main Course',
      description: cat.description || '',
      sort_order: cat.sort_order ?? 0,
      is_active: cat.is_active ?? true,
      created_at: cat.created_at || new Date().toISOString(),
    };
    if (supabase) {
      try {
        const { error } = await supabase.from('menu_categories').upsert(record);
        if (error) console.warn('Supabase upsert category error:', error.message);
      } catch (e) {}
    }
    const list = loadTable<MenuCategory>('menu_categories');
    const idx = list.findIndex((c) => c.id === id);
    if (idx >= 0) list[idx] = record;
    else list.push(record);
    saveTable('menu_categories', list);
    return record;
  },

  async deleteCategory(id: string): Promise<boolean> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('menu_categories').delete().eq('id', id);
      } catch (e) {}
    }
    const list = loadTable<MenuCategory>('menu_categories').filter((c) => c.id !== id);
    saveTable('menu_categories', list);
    const items = loadTable<MenuItem>('menu_items').filter((i) => i.category_id !== id);
    saveTable('menu_items', items);
    return true;
  },

  // MENU ITEMS
  async getMenuItems(restaurantId?: string): Promise<MenuItem[]> {
    const reqKey = restaurantId || '__all__';
    const existing = inflightMenuItems.get(reqKey);
    if (existing) return existing;

    const promise = (async () => {
    await ensureSeedInitialized();
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        let query = supabase.from('menu_items').select('*');
        if (restaurantId) {
          query = query.eq('restaurant_id', restaurantId);
          const { data, error } = await query.order('sort_order', { ascending: true });
          if (!error && data && data.length > 0) {
            return data.map((i: any) => enrichMenuItem(i));
          }
        } else {
          const { data, error } = await query.order('sort_order', { ascending: true });
          if (!error && data && data.length > 0) {
            const cloudItems = data.map((i: any) => enrichMenuItem(i));
            const cloudItemIds = new Set(cloudItems.map((i) => i.id));
            const local = loadTable<MenuItem>('menu_items');
            const missing = local.filter((i) => !cloudItemIds.has(i.id));
            return [...cloudItems, ...missing].sort((a, b) => a.sort_order - b.sort_order);
          }
        }
      } catch (e) {}
    }

    if (restaurantId) {
      const local = loadTable<MenuItem>('menu_items').filter((i) => i.restaurant_id === restaurantId);
      if (local.length > 0) return local.sort((a, b) => a.sort_order - b.sort_order);

      const rest = await api.getRestaurantById(restaurantId);
      if (rest) {
        const fallbacks = generateFallbackMenuItems(rest);
        if (fallbacks.length > 0) return fallbacks.map((i) => enrichMenuItem(i));
      }
      return [];
    }

    const local = loadTable<MenuItem>('menu_items');
    return local.sort((a, b) => a.sort_order - b.sort_order);
    })().finally(() => {
      inflightMenuItems.delete(reqKey);
    });
    inflightMenuItems.set(reqKey, promise);
    return promise;
  },

  async getMenuItemBySlug(slug: string): Promise<MenuItem | null> {
    await ensureSeedInitialized();
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase.from('menu_items').select('*').eq('slug', slug).single();
        if (!error && data && data.id) return data as MenuItem;
      } catch (e) {}
    }
    const list = loadTable<MenuItem>('menu_items');
    return list.find((i) => i.slug === slug) || null;
  },

  async saveMenuItem(item: Partial<MenuItem>): Promise<MenuItem> {
    const supabase = getSupabaseClient();
    const id = ensureUUID(item.id);
    const restaurant_id = ensureUUID(item.restaurant_id);
    const category_id = ensureUUID(item.category_id);
    const now = new Date().toISOString();
    const record: MenuItem = {
      id,
      restaurant_id,
      category_id,
      name: item.name || '',
      slug: item.slug || (item.name ? slugify(item.name) : `dish-${Date.now()}`),
      description: item.description || '',
      price: Number(item.price) || 0,
      image_url: item.image_url || '',
      dietary_tags: item.dietary_tags || ['Veg'],
      spice_level: item.spice_level ?? 0,
      portion_size: item.portion_size || 'Regular',
      is_available: item.is_available ?? true,
      sort_order: item.sort_order ?? 0,
      is_featured: item.is_featured ?? false,
      is_must_try: item.is_must_try ?? false,
      view_count: item.view_count || 0,
      order_count: item.order_count || 0,
      created_at: item.created_at || now,
      updated_at: now,
    };
    if (supabase) {
      try {
        const { error } = await supabase.from('menu_items').upsert(record);
        if (error) console.warn('Supabase upsert menu item error:', error.message);
      } catch (e) {}
    }
    const list = loadTable<MenuItem>('menu_items');
    const idx = list.findIndex((i) => i.id === id);
    if (idx >= 0) list[idx] = record;
    else list.push(record);
    saveTable('menu_items', list);
    return record;
  },

  async deleteMenuItem(id: string): Promise<boolean> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('menu_items').delete().eq('id', id);
      } catch (e) {}
    }
    const list = loadTable<MenuItem>('menu_items').filter((i) => i.id !== id);
    saveTable('menu_items', list);
    return true;
  },

  async incrementMenuItemView(id: string): Promise<void> {
    const list = loadTable<MenuItem>('menu_items');
    const item = list.find((i) => i.id === id);
    if (item) {
      item.view_count = (item.view_count || 0) + 1;
      saveTable('menu_items', list);
    }
  },

  // REVIEWS
  async getReviews(restaurantId?: string, approvedOnly: boolean = true): Promise<Review[]> {
    await ensureSeedInitialized();
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        let query = supabase.from('reviews').select('*');
        if (restaurantId) query = query.eq('restaurant_id', restaurantId);
        if (approvedOnly) query = query.eq('is_approved', true);
        const { data, error } = await query.order('created_at', { ascending: false });
        if (!error && data) return data as Review[];
      } catch (e) {}
    }
    let list = loadTable<Review>('reviews');
    if (restaurantId) list = list.filter((r) => r.restaurant_id === restaurantId);
    if (approvedOnly) list = list.filter((r) => r.is_approved);
    return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },

  async submitReview(review: Partial<Review>): Promise<Review> {
    const supabase = getSupabaseClient();
    const id = crypto.randomUUID();
    const record: Review = {
      id,
      restaurant_id: review.restaurant_id || '',
      user_name: review.user_name || 'Food Explorer',
      user_email: review.user_email || '',
      rating: Math.max(1, Math.min(5, Number(review.rating) || 5)),
      review_text: review.review_text || '',
      photos: review.photos || [],
      is_approved: true, // auto-approve unless moderated
      is_featured: false,
      created_at: new Date().toISOString(),
    };
    if (supabase) {
      try {
        await supabase.from('reviews').insert(record);
      } catch (e) {}
    }
    const list = loadTable<Review>('reviews');
    list.unshift(record);
    saveTable('reviews', list);

    // Recalculate restaurant rating
    await this.updateRestaurantRatingSummary(record.restaurant_id);
    return record;
  },

  async updateReview(id: string, updates: Partial<Review>): Promise<void> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('reviews').update(updates).eq('id', id);
      } catch (e) {}
    }
    const list = loadTable<Review>('reviews');
    const idx = list.findIndex((r) => r.id === id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...updates };
      saveTable('reviews', list);
      if (list[idx].restaurant_id) {
        await this.updateRestaurantRatingSummary(list[idx].restaurant_id);
      }
    }
  },

  async deleteReview(id: string): Promise<boolean> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('reviews').delete().eq('id', id);
      } catch (e) {}
    }
    const list = loadTable<Review>('reviews');
    const found = list.find((r) => r.id === id);
    const restId = found?.restaurant_id;
    saveTable('reviews', list.filter((r) => r.id !== id));
    if (restId) {
      await this.updateRestaurantRatingSummary(restId);
    }
    return true;
  },

  async updateRestaurantRatingSummary(restaurantId: string): Promise<void> {
    const reviews = (await this.getReviews(restaurantId, true));
    if (reviews.length === 0) return;
    const avg = Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1));
    const rest = await this.getRestaurantById(restaurantId);
    if (rest) {
      rest.rating_avg = avg;
      rest.rating_count = reviews.length;
      await this.saveRestaurant(rest);
    }
  },

  // COLLECTIONS
  async getCollections(activeOnly: boolean = true): Promise<Collection[]> {
    await ensureSeedInitialized();
    const list = loadTable<Collection>('collections');
    const filtered = activeOnly ? list.filter((c) => c.is_active) : list;
    return filtered.sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
  },

  async getCollectionBySlug(slug: string): Promise<Collection | null> {
    const list = await this.getCollections(false);
    return list.find((c) => c.slug === slug) || null;
  },

  async saveCollection(col: Partial<Collection>): Promise<Collection> {
    const supabase = getSupabaseClient();
    const id = col.id || crypto.randomUUID();
    const record: Collection = {
      id,
      title: col.title || '',
      slug: col.slug || (col.title ? slugify(col.title) : `coll-${Date.now()}`),
      description: col.description || '',
      cover_image_url: col.cover_image_url || 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=800&auto=format&fit=crop&q=80',
      type: col.type || 'Area-Guide',
      is_featured: col.is_featured ?? true,
      is_active: col.is_active ?? true,
      sort_order: col.sort_order ?? 0,
      area_metadata: col.area_metadata,
      created_at: col.created_at || new Date().toISOString(),
    };
    if (supabase) {
      try {
        await supabase.from('collections').upsert(record);
      } catch (e) {}
    }
    const list = loadTable<Collection>('collections');
    const idx = list.findIndex((c) => c.id === id);
    if (idx >= 0) list[idx] = record;
    else list.push(record);
    saveTable('collections', list);
    return record;
  },

  async deleteCollection(id: string): Promise<boolean> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('collections').delete().eq('id', id);
      } catch (e) {}
    }
    saveTable('collections', loadTable<Collection>('collections').filter((c) => c.id !== id));
    saveTable('collection_items', loadTable<CollectionItem>('collection_items').filter((ci) => ci.collection_id !== id));
    return true;
  },

  async getCollectionItems(collectionId: string): Promise<CollectionItem[]> {
    const items = loadTable<CollectionItem>('collection_items').filter((ci) => ci.collection_id === collectionId);
    if (items.length > 0) return items;

    // Auto-Tagging & Auto-Association for Area Guides: match cafes in this locality!
    const allCollections = await this.getCollections(false);
    const col = allCollections.find((c) => c.id === collectionId);
    if (col && (col.type === 'Area-Guide' || col.area_metadata || col.type === 'City-based')) {
      const allRests = await this.getRestaurants(true);
      const areaKeywords = (col.area_metadata?.area_name || col.title || col.slug).toLowerCase();
      
      const matched = allRests.filter((r) => {
        const text = `${r.name} ${r.city} ${r.address_line1 || ''} ${r.landmark || ''}`.toLowerCase();
        if (areaKeywords.includes('hudson') || areaKeywords.includes('north campus')) {
          return /hudson|gtb|campus|kamla/i.test(text);
        }
        if (areaKeywords.includes('nangloi')) {
          return /nangloi|shivram|rohtak/i.test(text);
        }
        if (areaKeywords.includes('connaught') || areaKeywords.includes('cp')) {
          return /connaught|rajiv chowk|inner circle|outer circle/i.test(text);
        }
        if (areaKeywords.includes('chandni') || areaKeywords.includes('old delhi')) {
          return /chandni|old delhi|chawri|jama masjid/i.test(text);
        }
        if (areaKeywords.includes('hauz khas')) {
          return /hauz khas|hkv|iit/i.test(text);
        }
        if (areaKeywords.includes('rajouri')) {
          return /rajouri|ring road|west/i.test(text);
        }
        return false;
      });

      if (matched.length > 0) {
        return matched.map((r, idx) => ({
          id: `auto-${collectionId}-${r.id}`,
          collection_id: collectionId,
          item_type: 'restaurant',
          restaurant_id: r.id,
          sort_order: idx + 1,
          note: r.short_description || 'Featured dining spot in this neighborhood',
          created_at: new Date().toISOString(),
        }));
      }
    }

    return [];
  },

  async setCollectionItems(collectionId: string, items: Array<{ item_type: 'restaurant' | 'menu_item'; id: string; note?: string }>): Promise<void> {
    const records: CollectionItem[] = items.map((item, index) => ({
      id: crypto.randomUUID(),
      collection_id: collectionId,
      item_type: item.item_type,
      restaurant_id: item.item_type === 'restaurant' ? item.id : undefined,
      menu_item_id: item.item_type === 'menu_item' ? item.id : undefined,
      note: item.note || '',
      sort_order: index,
      created_at: new Date().toISOString(),
    }));

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('collection_items').delete().eq('collection_id', collectionId);
        if (records.length > 0) {
          await supabase.from('collection_items').insert(records);
        }
      } catch (e) {}
    }

    const all = loadTable<CollectionItem>('collection_items').filter((ci) => ci.collection_id !== collectionId);
    saveTable('collection_items', [...all, ...records]);
  },

  async saveCollectionItem(item: Partial<CollectionItem>): Promise<CollectionItem> {
    const record: CollectionItem = {
      id: item.id || crypto.randomUUID(),
      collection_id: item.collection_id || '',
      item_type: item.item_type || 'restaurant',
      restaurant_id: item.restaurant_id,
      menu_item_id: item.menu_item_id,
      note: item.note || '',
      sort_order: item.sort_order ?? 0,
      created_at: item.created_at || new Date().toISOString(),
    };

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('collection_items').upsert(record);
      } catch (e) {}
    }

    const all = loadTable<CollectionItem>('collection_items');
    const idx = all.findIndex((ci) => ci.id === record.id);
    if (idx >= 0) all[idx] = record;
    else all.push(record);
    saveTable('collection_items', all);
    return record;
  },

  /**
   * Bulk Area & 50-Cafe Importer:
   * Accepts Area information (name, vibe, metro, parking, cost for two, coordinates)
   * and a list of up to 50+ cafes (text, CSV, TSV, pipe-delimited, or JSON).
   * Automatically creates or updates the Iconic Area Guide, creates all restaurants,
   * links them to the Iconic Guide via collection_items, generates menu dishes,
   * tags must-try dishes, and sets up the 3-stop crawl and top famous dishes!
   */
  async bulkImportAreaWithRestaurants(params: {
    areaName: string;
    zone?: string;
    vibeBadge?: string;
    famousForSummary?: string;
    nearestMetro?: string;
    parkingTips?: string;
    avgCostForTwo?: number;
    latitude?: number;
    longitude?: number;
    coverImageUrl?: string;
    rawCafesData: string;
  }): Promise<{ collection: Collection; createdCount: number; dishesCount: number; message: string }> {
    const areaName = params.areaName.trim();
    if (!areaName) {
      throw new Error('Area name is required.');
    }

    const areaSlug = slugify(areaName);
    const existingCols = await this.getCollections(false);
    let col = existingCols.find(
      (c) =>
        c.slug === areaSlug ||
        c.title.toLowerCase() === areaName.toLowerCase() ||
        (c.area_metadata?.area_name && c.area_metadata.area_name.toLowerCase() === areaName.toLowerCase())
    );

    const lat = Number(params.latitude) || 28.6139;
    const lng = Number(params.longitude) || 77.2090;
    const zone = params.zone || 'Delhi NCR';
    const vibe = params.vibeBadge || `Buzzing hotspot known for mouthwatering local flavors, energetic vibes & great value.`;
    const metro = params.nearestMetro || `${areaName} Metro Station (Exit Gate 2)`;
    const parking = params.parkingTips || `Street parking available. Metro & e-rickshaws highly recommended during peak evening hours.`;
    const costForTwo = Number(params.avgCostForTwo) || 450;
    const famousFor = params.famousForSummary || `Celebrated for iconic comfort food, quick bites, signature thalis, shakes and bustling evening addas.`;
    const coverImage = params.coverImageUrl || 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=1000&auto=format&fit=crop&q=80';

    // Parse raw cafes input (supports RFC-4180 CSV with full columns, JSON, or Pipe/Plain text)
    interface ParsedDishEntry {
      name: string;
      price: number;
    }

    interface ParsedCafe {
      name: string;
      shortDescription?: string;
      longDescription?: string;
      specialDish?: string;
      dishPrice?: number;
      signatureDishes?: ParsedDishEntry[];
      costForTwo?: number;
      address?: string;
      addressLine2?: string;
      landmark?: string;
      cityArea?: string;
      pincode?: string;
      latitude?: number;
      longitude?: number;
      phone?: string;
      whatsappNumber?: string;
      websiteUrl?: string;
      socialInstagram?: string;
      googleMapsUrl?: string;
      googleMapsPlaceId?: string;
      metroStation?: string;
      metroGate?: string;
      wifiAvailable?: boolean;
      plugPointsAvailable?: boolean;
      cuisine?: string;
      mealTypes?: string[];
      dietaryOptions?: DietaryOption[];
      facilities?: string[];
      openTime?: string;
      closeTime?: string;
      rating?: number;
      isVeg?: boolean;
      coverImageUrl?: string;
    }

    const parseCsvMatrix = (text: string): string[][] => {
      const rows: string[][] = [];
      let row: string[] = [];
      let field = '';
      let inQuotes = false;
      for (let idx = 0; idx < text.length; idx++) {
        const ch = text[idx];
        const next = text[idx + 1];
        if (inQuotes) {
          if (ch === '"' && next === '"') {
            field += '"';
            idx++;
          } else if (ch === '"') {
            inQuotes = false;
          } else {
            field += ch;
          }
        } else {
          if (ch === '"') {
            inQuotes = true;
          } else if (ch === ',') {
            row.push(field.trim());
            field = '';
          } else if (ch === '\r' && next === '\n') {
            row.push(field.trim());
            rows.push(row);
            row = [];
            field = '';
            idx++;
          } else if (ch === '\n' || ch === '\r') {
            row.push(field.trim());
            rows.push(row);
            row = [];
            field = '';
          } else {
            field += ch;
          }
        }
      }
      if (field.length > 0 || row.length > 0) {
        row.push(field.trim());
        rows.push(row);
      }
      return rows.filter((r) => r.some((cell) => cell.length > 0));
    };

    const parseSignatureDishesStr = (rawDishes: string, fallbackCost: number): ParsedDishEntry[] => {
      if (!rawDishes) return [];
      return rawDishes
        .split(/[;|]/)
        .map((chunk) => chunk.trim())
        .filter(Boolean)
        .map((chunk) => {
          const m = chunk.match(/^(.*?)\s*(?::|-|\(|@)\s*(?:₹|rs\.?|inr)?\s*(\d+)/i);
          if (m && m[1]?.trim()) {
            return {
              name: m[1].replace(/[()]/g, '').trim(),
              price: parseInt(m[2], 10) || Math.round(fallbackCost * 0.35),
            };
          }
          return {
            name: chunk.replace(/[()]/g, '').trim(),
            price: Math.round(fallbackCost * 0.35),
          };
        })
        .filter((d) => d.name.length > 1);
    };

    const parseBool = (val?: string | boolean): boolean | undefined => {
      if (typeof val === 'boolean') return val;
      if (!val) return undefined;
      const v = String(val).trim().toLowerCase();
      if (['true', 'yes', '1', 'y', 'available'].includes(v)) return true;
      if (['false', 'no', '0', 'n'].includes(v)) return false;
      return undefined;
    };

    const parsedCafes: ParsedCafe[] = [];
    const raw = (params.rawCafesData || '').trim();

    // 1. Try JSON parsing
    if ((raw.startsWith('[') && raw.endsWith(']')) || (raw.startsWith('{') && raw.endsWith('}'))) {
      try {
        const parsed = JSON.parse(raw);
        const jsonArr = Array.isArray(parsed) ? parsed : (parsed.venues || parsed.cafes || parsed.restaurants || []);
        if (Array.isArray(jsonArr) && jsonArr.length > 0) {
          for (const item of jsonArr) {
            if (item && (item.name || item.restaurant_name)) {
              const cafeName = String(item.name || item.restaurant_name).trim();
              const itemCost = Number(item.cost_for_two || item.average_cost_for_two) || costForTwo;
              const sigDishes = Array.isArray(item.signature_dishes)
                ? item.signature_dishes
                : typeof item.signature_dishes === 'string'
                ? parseSignatureDishesStr(item.signature_dishes, itemCost)
                : [];
              const specialDish =
                sigDishes[0]?.name ||
                item.special_dish ||
                item.famous_dish ||
                item.signature_dish ||
                item.dish ||
                'Signature House Special';
              parsedCafes.push({
                name: cafeName,
                shortDescription: item.short_description,
                longDescription: item.long_description,
                specialDish,
                dishPrice: sigDishes[0]?.price || Number(item.dish_price || item.price) || Math.round(itemCost * 0.35),
                signatureDishes: sigDishes,
                costForTwo: itemCost,
                address: item.address_line1 || item.address || item.landmark || `${areaName}, Delhi NCR`,
                landmark: item.landmark,
                cityArea: item.city_area || areaName,
                pincode: item.pincode ? String(item.pincode) : undefined,
                latitude: item.latitude ? Number(item.latitude) : undefined,
                longitude: item.longitude ? Number(item.longitude) : undefined,
                phone: item.phone ? String(item.phone) : undefined,
                whatsappNumber: item.whatsapp_number ? String(item.whatsapp_number) : undefined,
                websiteUrl: item.website_url,
                socialInstagram: item.social_instagram,
                googleMapsUrl: item.google_maps_url || item.maps_url || item.google_map_profile,
                googleMapsPlaceId: item.google_maps_place_id,
                metroStation: item.metro_station,
                metroGate: item.metro_gate,
                wifiAvailable: parseBool(item.wifi_available),
                plugPointsAvailable: parseBool(item.plug_points_available),
                cuisine: item.cuisine || (Array.isArray(item.cuisine_types) ? item.cuisine_types.join(', ') : undefined),
                rating: Number(item.rating || item.rating_avg) || 4.2,
                isVeg: parseBool(item.is_veg ?? item.pure_veg) ?? true,
                coverImageUrl: item.cover_image_url,
              });
            }
          }
        }
      } catch {
        // Fall back to CSV / line-by-line parsing
      }
    }

    // 2. Try Header-Mapped RFC-4180 CSV parsing
    if (parsedCafes.length === 0) {
      const csvRows = parseCsvMatrix(raw);
      const firstRow = csvRows[0] || [];
      const normalizedHeaders = firstRow.map((h) => h.toLowerCase().replace(/[\s-]+/g, '_'));
      const hasStructuredCsvHeader =
        firstRow.length >= 4 &&
        (normalizedHeaders.includes('name') || normalizedHeaders.includes('restaurant_name') || normalizedHeaders.includes('cafe_name')) &&
        (normalizedHeaders.includes('google_maps_url') ||
          normalizedHeaders.includes('address_line1') ||
          normalizedHeaders.includes('address') ||
          normalizedHeaders.includes('average_cost_for_two') ||
          normalizedHeaders.includes('signature_dishes'));

      if (hasStructuredCsvHeader) {
        const colIdx = (aliases: string[]): number =>
          normalizedHeaders.findIndex((h) => aliases.includes(h));

        const getVal = (row: string[], aliases: string[]): string => {
          const i = colIdx(aliases);
          return i >= 0 && row[i] !== undefined ? row[i].trim() : '';
        };

        for (let rIdx = 1; rIdx < csvRows.length; rIdx++) {
          const row = csvRows[rIdx];
          const cafeName = getVal(row, ['name', 'restaurant_name', 'cafe_name']);
          if (!cafeName) continue;

          const rowCost = parseInt(getVal(row, ['average_cost_for_two', 'cost_for_two', 'cost']).replace(/[^\d]/g, ''), 10) || costForTwo;
          const sigRaw = getVal(row, ['signature_dishes', 'dishes', 'must_try_dishes', 'menu_items']);
          const sigDishes = parseSignatureDishesStr(sigRaw, rowCost);
          const specialDish =
            sigDishes[0]?.name || getVal(row, ['special_dish', 'famous_dish', 'signature_dish']) || 'Signature House Special';
          const priceNum =
            sigDishes[0]?.price ||
            parseInt(getVal(row, ['dish_price', 'price']).replace(/[^\d]/g, ''), 10) ||
            Math.round(rowCost * 0.35);

          const rawDiet = getVal(row, ['dietary_options', 'dietary', 'diet']);
          const parsedDiet: DietaryOption[] = [];
          if (/pure\s*veg/i.test(rawDiet)) parsedDiet.push('Pure Veg');
          if (/vegan/i.test(rawDiet)) parsedDiet.push('Vegan Options');
          if (/jain/i.test(rawDiet)) parsedDiet.push('Jain Friendly');
          if (/halal/i.test(rawDiet)) parsedDiet.push('Halal');
          if (/gluten/i.test(rawDiet)) parsedDiet.push('Gluten-Free Options');

          const rawFac = getVal(row, ['facilities', 'amenities']);
          const parsedFac = rawFac
            ? rawFac.split(/[;|/]/).map((s) => s.trim()).filter(Boolean)
            : [];

          const rawMeals = getVal(row, ['meal_types', 'meals']);
          const parsedMeals = rawMeals
            ? rawMeals.split(/[;|/]/).map((s) => s.trim()).filter(Boolean)
            : [];

          const gMapsUrl = getVal(row, ['google_maps_url', 'google_map_profile', 'maps_url', 'map_profile_url']);
          const safeGMapsUrl = /^https?:\/\//i.test(gMapsUrl) ? gMapsUrl : '';
          const latVal = parseFloat(getVal(row, ['latitude', 'lat']));
          const lngVal = parseFloat(getVal(row, ['longitude', 'lng', 'lon']));

          parsedCafes.push({
            name: cafeName,
            shortDescription: getVal(row, ['short_description', 'description', 'summary']),
            longDescription: getVal(row, ['long_description', 'about']),
            specialDish,
            dishPrice: priceNum,
            signatureDishes: sigDishes,
            costForTwo: rowCost,
            address: getVal(row, ['address_line1', 'address', 'street_address']) || `${areaName}, Delhi NCR`,
            addressLine2: getVal(row, ['address_line2']),
            landmark: getVal(row, ['landmark', 'nearby_landmark']),
            cityArea: getVal(row, ['city_area', 'locality', 'area']) || areaName,
            pincode: getVal(row, ['pincode', 'postal_code', 'zip']),
            latitude: Number.isFinite(latVal) ? latVal : undefined,
            longitude: Number.isFinite(lngVal) ? lngVal : undefined,
            phone: getVal(row, ['phone', 'contact_number']),
            whatsappNumber: getVal(row, ['whatsapp_number', 'whatsapp']),
            websiteUrl: getVal(row, ['website_url', 'website']),
            socialInstagram: getVal(row, ['social_instagram', 'instagram']),
            googleMapsUrl: safeGMapsUrl,
            googleMapsPlaceId: getVal(row, ['google_maps_place_id', 'place_id']),
            metroStation: getVal(row, ['metro_station', 'nearest_metro']),
            metroGate: getVal(row, ['metro_gate']),
            wifiAvailable: parseBool(getVal(row, ['wifi_available', 'wifi'])),
            plugPointsAvailable: parseBool(getVal(row, ['plug_points_available', 'plug_points', 'power_sockets'])),
            cuisine: getVal(row, ['cuisine_types', 'cuisines', 'cuisine']),
            mealTypes: parsedMeals,
            dietaryOptions: parsedDiet,
            facilities: parsedFac,
            openTime: getVal(row, ['open_time', 'opens_at']),
            closeTime: getVal(row, ['close_time', 'closes_at']),
            rating: parseFloat(getVal(row, ['rating_avg', 'rating'])) || undefined,
            isVeg: /pure\s*veg|\bveg\b/i.test(rawDiet) && !/non/i.test(rawDiet),
            coverImageUrl: getVal(row, ['cover_image_url', 'image_url']),
          });
        }
      }
    }

    // 3. Fallback Line-by-line parsing for Plain Text, Simple CSV, TSV, Pipe, or Hyphen separated
    if (parsedCafes.length === 0) {
      const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
      for (const line of lines) {
        if (/^(name|cafe name|restaurant|title)[\s,\|\t]/i.test(line)) {
          continue;
        }

        let delimiter = '';
        if (line.includes('|')) delimiter = '|';
        else if (line.includes('\t')) delimiter = '\t';
        else if (line.includes(',') && (line.match(/,/g) || []).length >= 2) delimiter = ',';
        else if (line.includes(' - ')) delimiter = ' - ';

        if (delimiter) {
          const parts = line.split(delimiter).map((p) => p.trim());
          const cleanName = parts[0]?.replace(/^\d+[\.\)]\s*/, '').trim();
          if (cleanName) {
            const specialDish = parts[1] || 'Signature House Special';
            const priceNum = parseInt(parts[2]?.replace(/[^\d]/g, ''), 10) || Math.round(costForTwo * 0.35);
            const costNum = parseInt(parts[3]?.replace(/[^\d]/g, ''), 10) || costForTwo;
            const addressStr = parts[4] || `${areaName}, Delhi NCR`;
            parsedCafes.push({
              name: cleanName,
              specialDish,
              dishPrice: priceNum,
              costForTwo: costNum,
              address: addressStr,
            });
          }
        } else {
          const cleanName = line.replace(/^\d+[\.\)]\s*/, '').trim();
          if (cleanName.length > 1) {
            parsedCafes.push({
              name: cleanName,
              specialDish: 'Signature House Special',
              costForTwo: costForTwo,
              address: `${areaName}, Delhi NCR`,
            });
          }
        }
      }
    }

    if (parsedCafes.length === 0) {
      throw new Error('Could not parse any cafes. Please provide a list of cafe names or structured text.');
    }

    // Prepare Iconic Area Guide metadata
    const areaMeta: AreaGuideMetadata = {
      area_name: areaName,
      zone,
      vibe_badge: vibe,
      famous_for_summary: famousFor,
      best_time_to_visit: '4:30 PM – 11:30 PM (Lively evening dining crowds)',
      nearest_metro: metro,
      parking_tips: parking,
      avg_cost_for_two: costForTwo,
      latitude: lat,
      longitude: lng,
      sub_guide_filters: [
        'Must-Visit Cafes',
        'Budget Student Addas',
        'Late Night Bites',
        'Best Shakes & Desserts',
      ],
      famous_dishes: [],
      food_crawl_stops: [],
    };

    if (!col) {
      col = await this.saveCollection({
        title: `${areaName} Iconic Food Hub`,
        slug: areaSlug,
        description: `${famousFor} Complete curated guide to the best dining and hangout spots in ${areaName}.`,
        cover_image_url: coverImage,
        type: 'Area-Guide',
        is_featured: true,
        is_active: true,
        sort_order: 1,
        area_metadata: areaMeta,
      });
    } else {
      col.area_metadata = { ...(col.area_metadata || {}), ...areaMeta };
      col.cover_image_url = col.cover_image_url || coverImage;
      col = await this.saveCollection(col);
    }

    const createdRestaurants: Restaurant[] = [];
    const famousDishesList: FamousDishSpotlight[] = [];
    let totalDishesCount = 0;

    const CAFE_IMAGES = [
      'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=800&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1559925393-8be0ec4767c8?w=800&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1552566626-52f8b828add9?w=800&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1537047902294-62a40c20a6ae?w=800&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1466978913421-dad2ebd01d17?w=800&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1525610553991-2bede1a236e2?w=800&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=800&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=800&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1550966871-3ed3cdb5ed0c?w=800&auto=format&fit=crop&q=80',
    ];

    const supabase = getSupabaseClient();
    const existingRests = loadTable<Restaurant>('restaurants');

    const existingSeed = getMasterSeedData().restaurants;
    const allKnownRests = [...existingRests, ...existingSeed];

    for (let i = 0; i < parsedCafes.length; i++) {
      const c = parsedCafes[i];
      const angle = (i * 2.39996) % (2 * Math.PI);
      const radius = 0.0012 + ((i % 10) * 0.00045);
      const cafeLat = c.latitude || Number((lat + Math.sin(angle) * radius).toFixed(6));
      const cafeLng = c.longitude || Number((lng + Math.cos(angle) * radius).toFixed(6));
      const cafeCost = c.costForTwo || costForTwo;
      const priceRange: PriceRange = cafeCost <= 350 ? '₹' : cafeCost <= 700 ? '₹₹' : '₹₹₹';
      const dishName = c.specialDish || c.signatureDishes?.[0]?.name || 'House Signature Special';
      const dishPrice = c.dishPrice || c.signatureDishes?.[0]?.price || Math.round(cafeCost * 0.35);

      const lowerName = `${c.name} ${dishName} ${c.cuisine || ''}`.toLowerCase();
      let cuisines = c.cuisine
        ? c.cuisine.split(/[;|/]/).map((s) => s.trim()).filter(Boolean)
        : ['Cafe', 'Fast Food', 'Street Food'];
      let isVeg = c.isVeg ?? true;

      if (!c.cuisine) {
        if (/bikaner|haldiram|sweets|bhog|shakahari|thali|dosa|idli|chole|bhature|paneer/i.test(lowerName)) {
          cuisines = ['North Indian', 'Pure Vegetarian', 'Street Food'];
          isVeg = true;
        } else if (/momo|tibetan|dimsum|noodle|chinese|wok/i.test(lowerName)) {
          cuisines = ['Tibetan', 'Chinese', 'Fast Food', 'Cafe'];
        } else if (/pizza|pasta|italian|woodbox|crust/i.test(lowerName)) {
          cuisines = ['Italian', 'Continental', 'Cafe', 'Pizza'];
        } else if (/burger|fries|sandwich|shake|waffle|brew/i.test(lowerName)) {
          cuisines = ['Cafe', 'Burgers', 'Beverages', 'Desserts'];
        }
      }

      let rest = allKnownRests.find(
        (r) =>
          r.name.toLowerCase() === c.name.toLowerCase() &&
          ((r.city_area || '').toLowerCase().includes(areaName.toLowerCase()) ||
            r.city.toLowerCase().includes(areaName.toLowerCase()) ||
            (r.address_line1 && r.address_line1.toLowerCase().includes(areaName.toLowerCase())))
      );

      if (rest) {
        const patch: Partial<Restaurant> = {};
        if (c.googleMapsUrl && !rest.google_maps_url) {
          patch.google_maps_url = c.googleMapsUrl;
          patch.google_maps_place_id = c.googleMapsPlaceId || rest.google_maps_place_id;
          patch.map_profile_done = true;
        }
        if (c.phone && !isSyntheticPlaceholderPhone(c.phone) && (!rest.phone || isSyntheticPlaceholderPhone(rest.phone))) {
          patch.phone = c.phone;
        }
        if (
          c.whatsappNumber &&
          !isSyntheticPlaceholderPhone(c.whatsappNumber) &&
          !isLandlinePhone(c.whatsappNumber) &&
          (!rest.whatsapp_number || isSyntheticPlaceholderPhone(rest.whatsapp_number) || isLandlinePhone(rest.whatsapp_number))
        ) {
          patch.whatsapp_number = c.whatsappNumber;
        }
        if (Object.keys(patch).length > 0) {
          const updated = await this.updateRestaurant(rest.id, patch);
          if (updated) rest = updated;
        }
      }

      if (!rest) {
        const openingSchedule =
          c.openTime || c.closeTime
            ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].reduce(
                (acc, day) => {
                  acc[day] = {
                    open: c.openTime || '11:00 AM',
                    close: c.closeTime || '11:00 PM',
                    is_closed: false,
                  };
                  return acc;
                },
                {} as Record<string, { open: string; close: string; is_closed: boolean }>
              )
            : undefined;

        const baseSlug = slugify(`${c.name}-${c.cityArea || areaName}`);
        const uniqueSlug = allKnownRests.some((r) => r.slug === baseSlug)
          ? `${baseSlug}-${Math.floor(100 + Math.random() * 900)}`
          : baseSlug;

        const knownDishesList =
          c.signatureDishes && c.signatureDishes.length > 0
            ? c.signatureDishes.map((d) => d.name).slice(0, 5)
            : [dishName, 'Cold Coffee & Shakes', 'Crispy Starters'];

        rest = await this.saveRestaurant({
          name: c.name,
          slug: uniqueSlug,
          short_description:
            c.shortDescription ||
            `Popular dining cafe in ${c.cityArea || areaName} celebrated for great counter food, seating and transparent prices.`,
          long_description:
            c.longDescription ||
            `${c.name} is a neighborhood favorite in ${c.cityArea || areaName}. Known for ${dishName}, reliable counter pricing, and easy metro access.`,
          city: areaName,
          city_area: c.cityArea || areaName,
          address_line1: c.address || `${areaName}, Delhi NCR`,
          address_line2: c.addressLine2 || '',
          landmark: c.landmark || `Near ${c.metroStation || metro}`,
          pincode: c.pincode || '110001',
          latitude: cafeLat,
          longitude: cafeLng,
          phone: c.phone || '',
          whatsapp_number: c.whatsappNumber || c.phone || '',
          website_url: c.websiteUrl || '',
          social_instagram: c.socialInstagram || '',
          google_maps_url: c.googleMapsUrl || '',
          google_maps_place_id: c.googleMapsPlaceId || '',
          map_profile_done: Boolean(c.googleMapsUrl || c.googleMapsPlaceId),
          metro_station: c.metroStation || metro,
          metro_gate: c.metroGate || '',
          wifi_available: c.wifiAvailable,
          plug_points_available: c.plugPointsAvailable,
          average_cost_for_two: cafeCost,
          price_range: priceRange,
          cuisine_types: cuisines,
          meal_types: (c.mealTypes && c.mealTypes.length > 0
            ? c.mealTypes
            : ['Lunch', 'Snacks', 'Dinner']) as MealType[],
          dietary_options:
            c.dietaryOptions && c.dietaryOptions.length > 0
              ? c.dietaryOptions
              : isVeg
              ? ['Pure Veg']
              : ['Vegan Options'],
          facilities:
            c.facilities && c.facilities.length > 0
              ? c.facilities
              : ['Air Conditioned', 'UPI Accepted', ...(c.wifiAvailable ? ['Free Wi-Fi'] : [])],
          known_for_dishes: knownDishesList,
          best_for_tags: ['Budget Adda', 'Casual Dining', 'Counter Rates'],
          ambience_tags: ['Lively & Social', 'Cozy & Welcoming'],
          cover_image_url:
            c.coverImageUrl && /^https?:\/\//i.test(c.coverImageUrl)
              ? c.coverImageUrl
              : CAFE_IMAGES[i % CAFE_IMAGES.length],
          opening_hours: openingSchedule,
          rating_avg: c.rating || Number((4.1 + ((i % 8) * 0.08)).toFixed(1)),
          rating_count: 42 + i * 5,
          is_active: true,
          dine_in_available: true,
          takeaway_available: true,
          delivery_available: true,
        });
        allKnownRests.push(rest);

        const catSpecial = await this.saveCategory({
          restaurant_id: rest.id,
          name: "Chef's Signature Specials",
          description: 'Top recommended signature dishes voted by locals',
          sort_order: 1,
          is_active: true,
        });

        const catDrinks = await this.saveCategory({
          restaurant_id: rest.id,
          name: 'Bites & Beverages',
          description: 'Popular counter snacks, shakes & coolers',
          sort_order: 2,
          is_active: true,
        });

        const dishesToCreate =
          c.signatureDishes && c.signatureDishes.length > 0
            ? c.signatureDishes.slice(0, 10)
            : [
                { name: dishName, price: dishPrice },
                { name: 'Signature Cold Coffee / Shake', price: Math.max(90, Math.round(dishPrice * 0.7)) },
              ];

        for (let dIdx = 0; dIdx < dishesToCreate.length; dIdx++) {
          const entry = dishesToCreate[dIdx];
          const isBev = /coffee|shake|tea|chai|mojito|cooler|lassi|juice|latte|frappe/i.test(entry.name);
          await this.saveMenuItem({
            restaurant_id: rest.id,
            category_id: isBev ? catDrinks.id : catSpecial.id,
            name: entry.name,
            slug: slugify(`${entry.name}-${rest.slug.slice(0, 12)}-${dIdx + 1}`),
            price: entry.price || dishPrice,
            description: `Verified counter item at ${c.name} in ${c.cityArea || areaName}.`,
            image_url: getSmartDishImage(entry.name, isBev ? 'Beverages' : 'Specials'),
            dietary_tags: (isVeg ? ['Veg'] : ['Non-veg']) as DietaryTag[],
            spice_level: isBev ? 0 : 2,
            is_available: true,
            is_featured: dIdx < 2,
            is_must_try: dIdx === 0,
            sort_order: dIdx + 1,
          });
          totalDishesCount++;
        }
      }

      createdRestaurants.push(rest);

      // Collect top famous dishes (up to 8 distinct dishes)
      if (famousDishesList.length < 8 && dishName && !famousDishesList.some((d) => d.name.toLowerCase() === dishName.toLowerCase())) {
        famousDishesList.push({
          name: dishName,
          why_famous: `The crowd-puller item at ${c.name}, packed with signature flavor & unbeatable taste.`,
          restaurant_name: c.name,
          restaurant_slug: rest.slug,
          price: dishPrice,
          image_url: getSmartDishImage(dishName, 'Specials'),
          is_veg: isVeg,
        });
      }
    }

    // Link ALL restaurants to this Area Guide in collection_items
    const collectionItemsToSet = createdRestaurants.map((r, idx) => ({
      item_type: 'restaurant' as const,
      id: r.id,
      note: `Verified cafe #${idx + 1} in ${areaName}`,
    }));
    await this.setCollectionItems(col.id, collectionItemsToSet);

    // Build Curated 3-Stop Food Crawl
    const crawlStops: FoodCrawlStop[] = [];
    if (createdRestaurants.length >= 3) {
      crawlStops.push({
        stop_number: 1,
        time: '4:30 PM',
        type: 'Afternoon Starter & Momos/Chaat',
        venue_name: createdRestaurants[0]?.name || `${areaName} Snack Adda`,
        venue_slug: createdRestaurants[0]?.slug,
        recommended_dish: createdRestaurants[0]?.known_for_dishes?.[0] || 'Crispy Starters & Chai',
        distance_to_next: '150 meters (2 min walk)',
        note: 'Start here to beat the evening crowd and enjoy fresh hot appetizers.',
      });
      crawlStops.push({
        stop_number: 2,
        time: '7:00 PM',
        type: 'Hearty Main Sit-Down Dinner Feast',
        venue_name: createdRestaurants[1]?.name || `${areaName} Diner`,
        venue_slug: createdRestaurants[1]?.slug,
        recommended_dish: createdRestaurants[1]?.known_for_dishes?.[0] || 'Signature Main Course Feast',
        distance_to_next: '180 meters (3 min walk)',
        note: 'The prime dinner highlight with comfortable seating, air conditioning and great vibe.',
      });
      crawlStops.push({
        stop_number: 3,
        time: '9:30 PM',
        type: 'Late Night Desserts & Monster Shakes',
        venue_name: createdRestaurants[2]?.name || `${areaName} Shake Hub`,
        venue_slug: createdRestaurants[2]?.slug,
        recommended_dish: 'Warm Brownie Fudge / Ice Cream Shake',
        distance_to_next: 'Finish (Near Metro Gate)',
        note: 'Wind down your food walk with iconic sweet treats and chilled coolers.',
      });
    }

    areaMeta.famous_dishes = famousDishesList;
    areaMeta.food_crawl_stops = crawlStops;
    col.area_metadata = areaMeta;
    await this.saveCollection(col);

    // Direct batch sync to Supabase if connected
    if (supabase) {
      try {
        await supabase.from('collections').upsert(col);
      } catch (e) {
        console.warn('Supabase bulk import collection sync warning:', e);
      }
    }

    return {
      collection: col,
      createdCount: createdRestaurants.length,
      dishesCount: totalDishesCount,
      message: `Successfully imported & linked ${createdRestaurants.length} cafes and generated Iconic Guide for "${areaName}" with ${famousDishesList.length} Famous Dishes!`,
    };
  },

  // SEARCH ANALYTICS
  async logSearchAnalytic(query: string, resultsCount: number, filters?: Record<string, any>): Promise<void> {
    if (!query && !filters) return;
    const entry: SearchAnalytic = {
      id: crypto.randomUUID(),
      query: query.trim().toLowerCase(),
      filters,
      results_count: resultsCount,
      created_at: new Date().toISOString(),
    };
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('search_analytics').insert(entry);
      } catch (e) {}
    }
    const list = loadTable<SearchAnalytic>('search_analytics');
    list.unshift(entry);
    if (list.length > 500) list.pop(); // keep last 500
    saveTable('search_analytics', list);
  },

  async logItemClick(type: 'restaurant' | 'food', id: string): Promise<void> {
    const entry: SearchAnalytic = {
      id: crypto.randomUUID(),
      query: `click:${type}`,
      results_count: 1,
      clicked_item_type: type,
      clicked_item_id: id,
      created_at: new Date().toISOString(),
    };
    const list = loadTable<SearchAnalytic>('search_analytics');
    list.unshift(entry);
    saveTable('search_analytics', list);
  },

  async getSearchAnalytics(): Promise<SearchAnalytic[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase.from('search_analytics').select('*').order('created_at', { ascending: false }).limit(200);
        if (!error && data) return data as SearchAnalytic[];
      } catch (e) {}
    }
    return loadTable<SearchAnalytic>('search_analytics');
  },

  // ADMIN LOGS
  async logAdminAction(action: string, details?: Record<string, any>): Promise<void> {
    const entry: AdminLog = {
      id: crypto.randomUUID(),
      admin_email: ADMIN_EMAIL,
      action,
      details,
      created_at: new Date().toISOString(),
    };
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('admin_logs').insert(entry);
      } catch {}
    }
    const list = loadTable<AdminLog>('admin_logs');
    list.unshift(entry);
    if (list.length > 300) list.pop();
    saveTable('admin_logs', list);
  },

  async getAdminLogs(): Promise<AdminLog[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('admin_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200);
        if (!error && Array.isArray(data) && data.length > 0) {
          saveTable('admin_logs', data as AdminLog[]);
          return data as AdminLog[];
        }
      } catch {}
    }
    return loadTable<AdminLog>('admin_logs');
  },

  // SITE SETTINGS
  async getSettings(): Promise<SiteSettings> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('site_settings')
          .select('settings')
          .eq('id', 'current')
          .maybeSingle();

        if (!error && data?.settings) {
          const merged = { ...DEFAULT_SETTINGS, ...data.settings };
          localStorage.setItem(`${STORAGE_PREFIX}site_settings`, JSON.stringify(merged));
          return merged;
        }
      } catch (e) {
        console.error('Failed to fetch settings from Supabase cloud, falling back to local storage:', e);
      }
    }

    try {
      const raw = localStorage.getItem(`${STORAGE_PREFIX}site_settings`);
      if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch (e) {}
    return DEFAULT_SETTINGS;
  },

  async saveSettings(settings: Partial<SiteSettings>): Promise<SiteSettings> {
    const current = await this.getSettings();
    const updated = { ...current, ...settings };
    localStorage.setItem(`${STORAGE_PREFIX}site_settings`, JSON.stringify(updated));

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('site_settings').upsert({
          id: 'current',
          settings: updated,
          updated_at: new Date().toISOString(),
        });
      } catch (e) {
        console.error('Failed to persist settings to Supabase cloud:', e);
      }
    }

    return updated;
  },

  async checkSupabaseWriteAccess(): Promise<{ canWrite: boolean; error?: string }> {
    const supabase = getSupabaseClient();
    if (!supabase) return { canWrite: false, error: 'Supabase client not connected' };
    try {
      const testId = '00000000-0000-4000-8000-000000000000';
      const { error } = await supabase.from('restaurants').upsert({
        id: testId,
        name: 'MenuMap Ping',
        slug: 'menumap-ping-test',
        short_description: 'Test write permissions',
        address_line1: 'Delhi',
        city: 'Delhi',
        state: 'Delhi',
        pincode: '110001',
        latitude: 28.6,
        longitude: 77.2,
        cover_image_url: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4',
        is_active: false,
      });
      if (error) {
        return { canWrite: false, error: error.message };
      }
      await supabase.from('restaurants').delete().eq('id', testId);
      return { canWrite: true };
    } catch (e: any) {
      return { canWrite: false, error: e?.message || 'Connection error' };
    }
  },

  async syncAllToSupabase(): Promise<{ success: boolean; message: string; count?: { rests: number; cats: number; items: number; cols: number } }> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { success: false, message: 'Supabase client is not configured. Please enter your credentials in Settings.' };
    }

    // Pull current live and imported records from local database
    const localRests = loadTable<Restaurant>('restaurants');
    const localCats = loadTable<MenuCategory>('menu_categories');
    const localItems = loadTable<MenuItem>('menu_items');
    const localCols = await this.getCollections(false);
    const localCollectionItems = loadTable<CollectionItem>('collection_items');

    const seed = await loadMasterSeedData();
    const restaurantsToSync = localRests.length > 0 ? localRests : seed.restaurants;
    const categoriesToSync = localCats.length > 0 ? localCats : seed.categories;
    const itemsToSync = localItems.length > 0 ? localItems : seed.menuItems;
    const collectionsToSync = localCols.length > 0 ? localCols : seed.collections;
    const collectionItemsToSync = localCollectionItems.length > 0 ? localCollectionItems : seed.collectionItems;

    try {
      // 1. Restaurants in batches of 40
      for (let i = 0; i < restaurantsToSync.length; i += 40) {
        const batch = restaurantsToSync.slice(i, i + 40);
        const { error: restErr } = await supabase.from('restaurants').upsert(batch);
        if (restErr) {
          if (restErr.code === '42501' || restErr.message?.includes('violates row-level security policy')) {
            throw new Error('Supabase Row-Level Security (RLS) is blocking direct writes. Please run the Safe Fix SQL in your Supabase SQL Editor (Settings -> Database Setup) to enable full write permissions.');
          }
          throw new Error(`Restaurants: ${restErr.message}`);
        }
      }

      // 2. Categories in batches of 50
      for (let i = 0; i < categoriesToSync.length; i += 50) {
        const batch = categoriesToSync.slice(i, i + 50);
        const { error: catErr } = await supabase.from('menu_categories').upsert(batch);
        if (catErr) throw new Error(`Categories: ${catErr.message}`);
      }

      // 3. Menu items in batches of 40
      for (let i = 0; i < itemsToSync.length; i += 40) {
        const batch = itemsToSync.slice(i, i + 40);
        const { error: itemErr } = await supabase.from('menu_items').upsert(batch);
        if (itemErr) throw new Error(`Menu Items: ${itemErr.message}`);
      }

      // 4. Collections (including area_metadata JSONB)
      const { error: colErr } = await supabase.from('collections').upsert(collectionsToSync);
      if (colErr) throw new Error(`Collections: ${colErr.message}`);

      // 5. Collection Items in batches of 50
      for (let i = 0; i < collectionItemsToSync.length; i += 50) {
        const batch = collectionItemsToSync.slice(i, i + 50);
        const { error: ciErr } = await supabase.from('collection_items').upsert(batch);
        if (ciErr) throw new Error(`Collection Items: ${ciErr.message}`);
      }

      // 6. Site Settings (including Custom Chrome Tab Favicon)
      const currentSettings = await this.getSettings();
      await supabase.from('site_settings').upsert({
        id: 'current',
        settings: currentSettings,
        updated_at: new Date().toISOString()
      });

      return {
        success: true,
        message: `Successfully synchronized ${restaurantsToSync.length} restaurants, ${categoriesToSync.length} categories, ${itemsToSync.length} menu items, and ${collectionsToSync.length} collections (with living area guides) directly to Supabase cloud!`,
        count: {
          rests: restaurantsToSync.length,
          cats: categoriesToSync.length,
          items: itemsToSync.length,
          cols: collectionsToSync.length,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Error syncing data to Supabase.',
      };
    }
  },

  // --------------------------------------------------------------------------
  // RESTAURANT CLAIMS & OWNERSHIP ENGINE
  // --------------------------------------------------------------------------
  // --------------------------------------------------------------------------
  // RESTAURANT CLAIMS & OWNERSHIP ENGINE (EVIDENCE & EMAIL ACTIVATION)
  // --------------------------------------------------------------------------
  async submitRestaurantClaim(claimData: {
    restaurant_id: string;
    restaurant_name: string;
    owner_name: string;
    owner_email: string;
    phone_number: string;
    designation?: string;
    proof_type: 'fssai' | 'gst' | 'business_card' | 'electricity_bill' | 'menu_card' | 'manager_id';
    proof_reference?: string;
    evidence_images: string[];
    message?: string;
  }): Promise<RestaurantClaim> {
    const claimId = ensureUUID();
    const newClaim: RestaurantClaim = {
      id: claimId,
      restaurant_id: claimData.restaurant_id,
      restaurant_name: claimData.restaurant_name,
      owner_name: claimData.owner_name.trim(),
      owner_email: claimData.owner_email.trim().toLowerCase(),
      phone_number: claimData.phone_number.trim(),
      designation: claimData.designation?.trim() || 'Owner',
      proof_type: claimData.proof_type,
      proof_reference: claimData.proof_reference?.trim() || '',
      evidence_images: claimData.evidence_images || [],
      message: claimData.message?.trim() || '',
      status: 'pending_admin_approval',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        // Attempt 1: Full insert with all columns
        const { error: fullError } = await supabase.from('restaurant_claims').insert(newClaim);
        if (fullError) {
          console.warn('Supabase claim full insert note, attempting schema-adaptive fallback:', fullError.message);

          // Build adaptive payload using baseline columns that always exist
          const fallbackPayload: Record<string, any> = {
            id: newClaim.id,
            restaurant_name: newClaim.restaurant_name,
            owner_name: newClaim.owner_name,
            phone_number: newClaim.phone_number || 'N/A',
            proof_type: newClaim.proof_type || 'fssai',
            proof_reference: newClaim.proof_reference || '',
            message: `[Email: ${newClaim.owner_email}] [Role: ${newClaim.designation}] ${newClaim.message || ''}`,
            status: newClaim.status,
            created_at: newClaim.created_at,
            updated_at: newClaim.updated_at,
          };

          // Attach restaurant_id only if it looks like a valid UUID
          if (newClaim.restaurant_id && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(newClaim.restaurant_id)) {
            fallbackPayload.restaurant_id = newClaim.restaurant_id;
          }

          const { error: fallbackError } = await supabase.from('restaurant_claims').insert(fallbackPayload);
          if (fallbackError) {
            console.warn('Supabase fallback claim insert warning:', fallbackError.message);
          } else {
            console.info('✓ Successfully persisted claim via adaptive schema fallback in Supabase.');
          }
        } else {
          console.info('✓ Successfully persisted full claim with evidence in Supabase.');
        }
      } catch (cloudErr) {
        console.warn('Supabase cloud network or client error during claim insert:', cloudErr);
      }
    }

    // Save to local storage safely
    const list = loadTable<RestaurantClaim>('restaurant_claims');
    const existingIdx = list.findIndex((c) => c.id === newClaim.id);
    if (existingIdx >= 0) {
      list[existingIdx] = newClaim;
    } else {
      list.unshift(newClaim);
    }
    saveTable('restaurant_claims', list);

    // Broadcast update across windows & tabs
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('menumap_claim_updated', { detail: newClaim }));
        localStorage.setItem(`${STORAGE_PREFIX}claim_broadcast`, Date.now().toString());
      } catch (e) {}
    }

    return newClaim;
  },

  async getRestaurantClaims(restaurantId?: string): Promise<RestaurantClaim[]> {
    const localList = loadTable<RestaurantClaim>('restaurant_claims');
    const localMap = new Map<string, RestaurantClaim>();
    localList.forEach((c) => localMap.set(c.id, c));

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        let query = supabase.from('restaurant_claims').select('*');
        if (restaurantId) query = query.eq('restaurant_id', restaurantId);
        const { data, error } = await query.order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          const cloudClaims: RestaurantClaim[] = data.map((row: any) => {
            let email = row.owner_email;
            let designation = row.designation || 'Owner';
            let message = row.message || '';

            // If owner_email was not in its own column, parse from packed message
            if (!email && message) {
              const emailMatch = message.match(/\[Email:\s*([^\]]+)\]/i);
              if (emailMatch) email = emailMatch[1].trim();
              const desigMatch = message.match(/\[Role:\s*([^\]]+)\]/i);
              if (desigMatch) designation = desigMatch[1].trim();
            }

            let images: string[] = [];
            if (Array.isArray(row.evidence_images)) {
              images = row.evidence_images;
            } else if (typeof row.evidence_images === 'string') {
              try {
                images = JSON.parse(row.evidence_images);
              } catch (e) {
                images = row.evidence_images ? [row.evidence_images] : [];
              }
            }

            // If cloud didn't have images or email, enrich from local copy if available
            const localCopy = localMap.get(row.id);
            if ((!images || images.length === 0) && localCopy?.evidence_images?.length) {
              images = localCopy.evidence_images;
            }
            if (!email && localCopy?.owner_email) {
              email = localCopy.owner_email;
            }

            return {
              id: row.id,
              restaurant_id: row.restaurant_id,
              restaurant_name: row.restaurant_name,
              owner_name: row.owner_name,
              owner_email: email || '',
              phone_number: row.phone_number || '',
              designation: designation,
              proof_type: row.proof_type || 'fssai',
              proof_reference: row.proof_reference || '',
              evidence_images: images,
              message: message,
              status: (row.status as ClaimStatus) || 'pending_admin_approval',
              admin_notes: row.admin_notes || '',
              activation_token: row.activation_token || localCopy?.activation_token,
              activation_token_expires_at: row.activation_token_expires_at || localCopy?.activation_token_expires_at,
              activation_link: row.activation_link || localCopy?.activation_link,
              created_at: row.created_at || new Date().toISOString(),
              updated_at: row.updated_at || new Date().toISOString(),
            };
          });

          // Merge: Cloud claims are primary, local claims that are pending/new get added
          const mergedMap = new Map<string, RestaurantClaim>();
          // 1. Add all local claims
          localList.forEach((c) => mergedMap.set(c.id, c));
          // 2. Overwrite / merge with cloud claims
          cloudClaims.forEach((c) => mergedMap.set(c.id, c));

          const merged = Array.from(mergedMap.values()).sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );

          saveTable('restaurant_claims', merged);

          return restaurantId ? merged.filter((c) => c.restaurant_id === restaurantId) : merged;
        }
      } catch (e) {
        console.warn('Supabase fetch claims error:', e);
      }
    }

    return restaurantId ? localList.filter((c) => c.restaurant_id === restaurantId) : localList;
  },

  async getRestaurantOwners(): Promise<RestaurantOwnerAccount[]> {
    const localList = loadTable<RestaurantOwnerAccount>('restaurant_owners');
    const localMap = new Map<string, RestaurantOwnerAccount>();
    localList.forEach((o) => localMap.set(o.id, o));

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase.from('restaurant_owners').select('*').order('created_at', { ascending: false });
        if (!error && Array.isArray(data)) {
          const cloudOwners: RestaurantOwnerAccount[] = data.map((row: any) => ({
            id: row.id,
            owner_email: row.owner_email || '',
            phone_number: row.phone_number || '',
            owner_name: row.owner_name || '',
            restaurant_id: row.restaurant_id || '',
            restaurant_slug: row.restaurant_slug || '',
            restaurant_name: row.restaurant_name || '',
            password_hash: row.password_hash || '',
            created_at: row.created_at || new Date().toISOString(),
            last_login_at: row.last_login_at || row.created_at,
          }));

          const mergedMap = new Map<string, RestaurantOwnerAccount>();
          localList.forEach((o) => mergedMap.set(o.id, o));
          cloudOwners.forEach((o) => mergedMap.set(o.id, o));

          const merged = Array.from(mergedMap.values()).sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );

          saveTable('restaurant_owners', merged);
          return merged;
        }
      } catch (e) {
        console.warn('Supabase fetch restaurant_owners error:', e);
      }
    }

    return localList;
  },

  async updateClaimStatus(id: string, status: ClaimStatus, adminNotes?: string): Promise<RestaurantClaim | null> {
    const list = loadTable<RestaurantClaim>('restaurant_claims');
    let idx = list.findIndex((c) => c.id === id);
    let claimToUpdate: RestaurantClaim | null = idx >= 0 ? list[idx] : null;

    const supabase = getSupabaseClient();
    if (!claimToUpdate && supabase) {
      try {
        const { data } = await supabase.from('restaurant_claims').select('*').eq('id', id).maybeSingle();
        if (data) {
          claimToUpdate = data as RestaurantClaim;
          list.push(claimToUpdate);
          idx = list.length - 1;
        }
      } catch (e) {}
    }

    if (!claimToUpdate) return null;

    const updated: RestaurantClaim = {
      ...claimToUpdate,
      status,
      admin_notes: adminNotes !== undefined ? adminNotes : claimToUpdate.admin_notes,
      updated_at: new Date().toISOString(),
    };
    if (idx >= 0) {
      list[idx] = updated;
    } else {
      list.push(updated);
    }
    saveTable('restaurant_claims', list);

    if (supabase) {
      try {
        await supabase.from('restaurant_claims').update({
          status,
          admin_notes: updated.admin_notes,
          updated_at: updated.updated_at,
        }).eq('id', id);
      } catch (e) {}
    }

    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('menumap_claim_updated', { detail: updated }));
        localStorage.setItem(`${STORAGE_PREFIX}claim_broadcast`, Date.now().toString());
      } catch (e) {}
    }

    return updated;
  },

  async approveRestaurantClaim(claimId: string, adminNotes?: string): Promise<RestaurantClaim | null> {
    // 1. Check local table
    let list = loadTable<RestaurantClaim>('restaurant_claims');
    let claim = list.find((c) => c.id === claimId);

    // 2. If not found in local table, check Supabase
    const supabase = getSupabaseClient();
    if (!claim && supabase) {
      try {
        const { data } = await supabase.from('restaurant_claims').select('*').eq('id', claimId).maybeSingle();
        if (data) {
          claim = data as RestaurantClaim;
          list.push(claim);
        }
      } catch (e) {}
    }

    if (!claim) return null;

    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://menumaps.in';
    const activationToken = ensureUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(); // 7 days
    const activationLink = `${origin}/claim-verify?token=${activationToken}`;

    const updated: RestaurantClaim = {
      ...claim,
      status: 'approved',
      admin_notes: adminNotes || 'Approved by administrator. Verification link generated.',
      activation_token: activationToken,
      activation_token_expires_at: expiresAt,
      activation_link: activationLink,
      updated_at: new Date().toISOString(),
    };

    const idx = list.findIndex((c) => c.id === claimId);
    if (idx >= 0) {
      list[idx] = updated;
    } else {
      list.push(updated);
    }
    saveTable('restaurant_claims', list);

    if (supabase) {
      try {
        // Attempt full update
        const { error: updateErr } = await supabase.from('restaurant_claims').update({
          status: 'approved',
          admin_notes: updated.admin_notes,
          activation_token: updated.activation_token,
          activation_token_expires_at: updated.activation_token_expires_at,
          activation_link: updated.activation_link,
          updated_at: updated.updated_at,
        }).eq('id', claimId);

        if (updateErr) {
          console.warn('Full claim approval update note, attempting fallback:', updateErr.message);
          // If columns like activation_token don't exist yet, pack token into admin_notes
          await supabase.from('restaurant_claims').update({
            status: 'approved',
            admin_notes: `${updated.admin_notes} [Token: ${activationToken}] [Link: ${activationLink}]`,
            updated_at: updated.updated_at,
          }).eq('id', claimId);
        }

        // Attempt Supabase Edge Function email dispatch if configured
        try {
          await supabase.functions.invoke('send-claim-email', {
            body: {
              to: updated.owner_email,
              owner_name: updated.owner_name,
              restaurant_name: updated.restaurant_name,
              activation_link: activationLink,
            },
          });
        } catch (funcErr) {
          console.info('Supabase email function invocation note:', funcErr);
        }
      } catch (e) {
        console.warn('Supabase claim update warning:', e);
      }
    }

    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('menumap_claim_updated', { detail: updated }));
        localStorage.setItem(`${STORAGE_PREFIX}claim_broadcast`, Date.now().toString());
      } catch (e) {}
    }

    return updated;
  },

  async validateClaimToken(token: string): Promise<{
    valid: boolean;
    claim?: RestaurantClaim;
    restaurant?: Restaurant;
    error?: string;
  }> {
    if (!token) {
      return { valid: false, error: 'Missing activation token.' };
    }

    let claim: RestaurantClaim | undefined;
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        // Query direct activation_token
        const { data, error } = await supabase.from('restaurant_claims').select('*').eq('activation_token', token).maybeSingle();
        if (!error && data) {
          claim = data as RestaurantClaim;
        } else {
          // Fallback: check admin_notes containing token (escaped LIKE wildcards)
          const safeToken = token.replace(/[%_\\]/g, '\\$&');
          const { data: fallbackData } = await supabase
            .from('restaurant_claims')
            .select('*')
            .like('admin_notes', `%${safeToken}%`)
            .limit(1)
            .maybeSingle();
          if (fallbackData) {
            claim = fallbackData as RestaurantClaim;
          }
        }
      } catch (e) {}
    }

    if (!claim) {
      const list = loadTable<RestaurantClaim>('restaurant_claims');
      claim = list.find((c) => c.activation_token === token || c.admin_notes?.includes(token));
    }

    if (!claim) {
      return { valid: false, error: 'Invalid or unrecognized activation link.' };
    }

    if (claim.status === 'ownership_active') {
      return { valid: false, error: 'This restaurant ownership has already been activated. Please log in with your registered email.' };
    }

    if (claim.status !== 'approved') {
      return { valid: false, error: `This claim status is currently "${claim.status}".` };
    }

    if (claim.activation_token_expires_at && new Date(claim.activation_token_expires_at) < new Date()) {
      return { valid: false, error: 'This activation link has expired (valid for 7 days). Please contact support for a new approval link.' };
    }

    // Retrieve matching restaurant
    let restaurant: Restaurant | null = null;
    if (claim.restaurant_id) {
      restaurant = await this.getRestaurantById(claim.restaurant_id);
    }
    if (!restaurant) {
      const rests = loadTable<Restaurant>('restaurants');
      restaurant = rests.find((r) => r.id === claim?.restaurant_id || r.name.toLowerCase() === claim?.restaurant_name.toLowerCase()) || null;
    }

    return { valid: true, claim, restaurant: restaurant || undefined };
  },

  async activateOwnershipWithToken(
    token: string,
    password: string
  ): Promise<{ success: boolean; error?: string; owner?: RestaurantOwnerAccount }> {
    const validation = await this.validateClaimToken(token);
    if (!validation.valid || !validation.claim) {
      return { success: false, error: validation.error || 'Invalid or expired token.' };
    }

    if (!password || password.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters.' };
    }

    const claim = validation.claim;
    const passwordHash = await hashPassword(password);

    // Retrieve restaurant
    let rest = validation.restaurant;
    if (!rest && claim.restaurant_id) {
      rest = (await this.getRestaurantById(claim.restaurant_id)) || undefined;
    }
    const slug = rest?.slug || slugify(claim.restaurant_name);

    if (rest) {
      rest.is_claimed = true;
      rest.is_verified = true;
      const rests = loadTable<Restaurant>('restaurants');
      const rIdx = rests.findIndex((r) => r.id === rest?.id);
      if (rIdx >= 0) {
        rests[rIdx].is_claimed = true;
        rests[rIdx].is_verified = true;
        saveTable('restaurants', rests);
      }
    }

    // Create owner account
    const ownerAccount: RestaurantOwnerAccount = {
      id: ensureUUID(),
      owner_email: claim.owner_email,
      phone_number: claim.phone_number.replace(/\D/g, '').slice(-10) || '0000000000',
      owner_name: claim.owner_name,
      restaurant_id: claim.restaurant_id,
      restaurant_slug: slug,
      restaurant_name: claim.restaurant_name,
      password_hash: passwordHash,
      created_at: new Date().toISOString(),
      last_login_at: new Date().toISOString(),
    };

    const owners = loadTable<RestaurantOwnerAccount>('restaurant_owners');
    const existingIdx = owners.findIndex((o) => o.restaurant_id === claim.restaurant_id || (claim.owner_email && o.owner_email === claim.owner_email));
    if (existingIdx >= 0) {
      owners[existingIdx] = ownerAccount;
    } else {
      owners.push(ownerAccount);
    }
    saveTable('restaurant_owners', owners);

    // Mark claim as ownership_active & invalidate single-use token
    const list = loadTable<RestaurantClaim>('restaurant_claims');
    const claimIdx = list.findIndex((c) => c.id === claim.id);
    if (claimIdx >= 0) {
      list[claimIdx].status = 'ownership_active';
      list[claimIdx].verified_at = new Date().toISOString();
      list[claimIdx].updated_at = new Date().toISOString();
      delete list[claimIdx].activation_token;
      saveTable('restaurant_claims', list);
    }

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        // Try upserting owner with owner_email
        const { error: ownerErr } = await supabase.from('restaurant_owners').upsert(ownerAccount);
        if (ownerErr) {
          console.warn('Supabase owner upsert note, trying fallback without email column:', ownerErr.message);
          const fallbackOwner: Record<string, any> = {
            id: ownerAccount.id,
            phone_number: ownerAccount.phone_number,
            owner_name: ownerAccount.owner_name,
            restaurant_id: ownerAccount.restaurant_id,
            restaurant_slug: ownerAccount.restaurant_slug,
            restaurant_name: ownerAccount.restaurant_name,
            password_hash: ownerAccount.password_hash,
            created_at: ownerAccount.created_at,
            last_login_at: ownerAccount.last_login_at,
          };
          await supabase.from('restaurant_owners').upsert(fallbackOwner);
        }

        const cleanedNotes = (claim.admin_notes || '')
          .replace(/\s*\[Token:\s*[^\]]+\]/gi, '')
          .replace(/\s*\[Link:\s*[^\]]+\]/gi, '')
          .trim();

        await supabase.from('restaurant_claims').update({
          status: 'ownership_active',
          verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          activation_token: null,
          activation_link: null,
          admin_notes: cleanedNotes,
        }).eq('id', claim.id);

        if (rest?.id) {
          await supabase.from('restaurants').update({ is_claimed: true, is_verified: true }).eq('id', rest.id);
        }
      } catch (e) {
        console.warn('Supabase activation sync warning:', e);
      }
    }

    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('menumap_claim_updated', { detail: { id: claim.id, status: 'ownership_active' } }));
        localStorage.setItem(`${STORAGE_PREFIX}claim_broadcast`, Date.now().toString());
      } catch (e) {}
    }

    setOwnerSession(ownerAccount);
    return { success: true, owner: ownerAccount };
  },

  async loginRestaurantOwner(identifier: string, password: string): Promise<{ success: boolean; error?: string; owner?: RestaurantOwnerAccount }> {
    const trimmed = identifier.trim();
    if (!trimmed) {
      return { success: false, error: 'Please enter your registered email address or mobile number.' };
    }
    if (!password) {
      return { success: false, error: 'Please enter your password.' };
    }

    const isEmail = trimmed.includes('@');
    const rawDigits = trimmed.replace(/\D/g, '').slice(-10);

    let owners = loadTable<RestaurantOwnerAccount>('restaurant_owners');
    let matched = owners.find((o) => {
      if (isEmail && o.owner_email) {
        return o.owner_email.toLowerCase() === trimmed.toLowerCase();
      }
      return rawDigits.length >= 10 && o.phone_number.endsWith(rawDigits);
    });

    // If not found in local cache, query Supabase cloud!
    if (!matched) {
      const supabase = getSupabaseClient();
      if (supabase) {
        try {
          let query = supabase.from('restaurant_owners').select('*');
          if (isEmail) {
            query = query.ilike('owner_email', trimmed.toLowerCase());
          } else if (rawDigits.length >= 10) {
            query = query.like('phone_number', `%${rawDigits}%`);
          }
          const { data, error } = await query.order('created_at', { ascending: false }).limit(1);
          if (!error && Array.isArray(data) && data[0]) {
            matched = data[0] as RestaurantOwnerAccount;
            owners.push(matched);
            saveTable('restaurant_owners', owners);
          }
        } catch (e) {
          console.warn('Supabase owner fetch failed:', e);
        }
      }
    }

    if (!matched) {
      return {
        success: false,
        error: isEmail 
          ? 'No verified restaurant owner found with this email. Please claim your restaurant first.'
          : 'No verified restaurant owner found with this mobile number. Please claim your restaurant first.',
      };
    }

    const inputHash = await hashPassword(password);
    if (matched.password_hash !== inputHash) {
      return { success: false, error: 'Incorrect password. Please try again.' };
    }

    matched.last_login_at = new Date().toISOString();
    saveTable('restaurant_owners', owners);

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('restaurant_owners').update({ last_login_at: matched.last_login_at }).eq('id', matched.id);
      } catch (e) {}
    }

    setOwnerSession(matched);
    return { success: true, owner: matched };
  },

  async submitContactInquiry(data: {
    name: string;
    email: string;
    cafe_name?: string;
    message: string;
  }): Promise<{ success: boolean; error?: string; inquiry?: ContactInquiry }> {
    try {
      const inquiries = loadTable<ContactInquiry>('contact_inquiries');
      const newInquiry: ContactInquiry = {
        id: crypto.randomUUID(),
        name: data.name.trim(),
        email: data.email.trim(),
        cafe_name: data.cafe_name?.trim() || undefined,
        message: data.message.trim(),
        status: 'new',
        created_at: new Date().toISOString(),
      };
      inquiries.unshift(newInquiry);
      saveTable('contact_inquiries', inquiries);

      const supabase = getSupabaseClient();
      if (supabase) {
        try {
          await supabase.from('contact_inquiries').insert(newInquiry);
        } catch (e) {
          console.warn('Could not save contact inquiry to Supabase:', e);
        }
      }

      try {
        await api.logAdminAction('Contact inquiry submitted', {
          name: newInquiry.name,
          email: newInquiry.email,
          cafe_name: newInquiry.cafe_name,
        });
      } catch (e) {}

      return { success: true, inquiry: newInquiry };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to submit inquiry' };
    }
  },

  async getContactInquiries(): Promise<ContactInquiry[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('contact_inquiries')
          .select('*')
          .order('created_at', { ascending: false });
        if (!error && data) return data;
      } catch (e) {}
    }
    return loadTable<ContactInquiry>('contact_inquiries');
  },

  // --------------------------------------------------------------------------
  // RESTAURANT ANNOUNCEMENTS & LIVE BULLETIN ENGINE
  // --------------------------------------------------------------------------
  async getRestaurantAnnouncements(restaurantId: string, restaurantSlug?: string): Promise<RestaurantAnnouncement[]> {
    const rId = (restaurantId || '').trim().toLowerCase();
    const rSlug = (restaurantSlug || '').trim().toLowerCase();

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        let query = supabase.from('restaurant_announcements').select('*');
        if (restaurantSlug && restaurantSlug !== restaurantId) {
          query = query.or(`restaurant_id.eq.${restaurantId},restaurant_id.eq.${restaurantSlug}`);
        } else {
          query = query.eq('restaurant_id', restaurantId);
        }
        const { data, error } = await query.order('created_at', { ascending: false });
        if (!error && data && data.length > 0) return data as RestaurantAnnouncement[];
      } catch (e) {}
    }

    const all = loadTable<RestaurantAnnouncement>('restaurant_announcements');
    return all.filter((a) => {
      const aId = (a.restaurant_id || '').trim().toLowerCase();
      const aSlug = ((a as any).restaurant_slug || '').trim().toLowerCase();
      return (
        (rId && (aId === rId || aSlug === rId)) ||
        (rSlug && (aId === rSlug || aSlug === rSlug))
      );
    });
  },

  async getActiveRestaurantAnnouncement(
    restaurantId: string,
    restaurantSlug?: string,
    inlineAnnouncements?: RestaurantAnnouncement[]
  ): Promise<RestaurantAnnouncement | null> {
    const now = new Date().toISOString();

    // 1. Direct inline announcements on restaurant object
    if (inlineAnnouncements && Array.isArray(inlineAnnouncements) && inlineAnnouncements.length > 0) {
      const activeInline = inlineAnnouncements.find((a) => {
        if (!a.is_active) return false;
        if (a.expires_at && a.expires_at < now) return false;
        return true;
      }) || inlineAnnouncements.find((a) => a.is_active);
      if (activeInline) return activeInline;
    }

    // 2. Database & local table lookup
    const list = await this.getRestaurantAnnouncements(restaurantId, restaurantSlug);
    if (!list || list.length === 0) return null;
    
    // First try active and unexpired
    const activeValid = list.find((a) => {
      if (!a.is_active) return false;
      if (a.expires_at && a.expires_at < now) return false;
      return true;
    });

    if (activeValid) return activeValid;

    // Graceful fallback: If an owner set is_active=true but a short preset passed, preserve visibility
    return list.find((a) => a.is_active) || null;
  },

  async saveRestaurantAnnouncement(
    announcement: Partial<RestaurantAnnouncement> & { restaurant_slug?: string }
  ): Promise<RestaurantAnnouncement> {
    const now = new Date().toISOString();
    const record: RestaurantAnnouncement & { restaurant_slug?: string } = {
      id: announcement.id || crypto.randomUUID(),
      restaurant_id: announcement.restaurant_id || '',
      restaurant_slug: announcement.restaurant_slug,
      title: announcement.title?.trim() || '',
      message: announcement.message?.trim() || '',
      badge: announcement.badge || "Today's Special",
      action_label: announcement.action_label?.trim() || undefined,
      action_url: announcement.action_url?.trim() || undefined,
      is_active: announcement.is_active ?? true,
      starts_at: announcement.starts_at || now,
      expires_at: announcement.expires_at,
      created_at: announcement.created_at || now,
      updated_at: now,
    };

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { restaurant_slug: _omitSlug, ...dbPayload } = record;
        await supabase.from('restaurant_announcements').upsert(dbPayload);
      } catch (e) {
        console.warn('Supabase announcement upsert notice:', e);
      }
    }

    const all = loadTable<RestaurantAnnouncement>('restaurant_announcements');
    const filtered = all.filter((a) => a.id !== record.id);
    filtered.unshift(record);
    saveTable('restaurant_announcements', filtered);

    // Also attach to the restaurant in localStorage and discoveryEngine so it's instantly available without extra queries
    try {
      const restList = loadTable<Restaurant>('restaurants');
      const targetRest = restList.find(
        (r) => r.id === record.restaurant_id || (record.restaurant_slug && r.slug === record.restaurant_slug)
      );
      if (targetRest) {
        (targetRest as any).announcements = [record];
        saveTable('restaurants', restList);
        discoveryEngine.upsertRestaurant(targetRest);
      }
    } catch (e) {}

    // Notify active listeners across tabs/components
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('menumap_announcement_updated', {
          detail: { announcement: record, restaurantId: record.restaurant_id, restaurantSlug: record.restaurant_slug },
        })
      );
    }

    return record;
  },

  async deleteRestaurantAnnouncement(id: string): Promise<boolean> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('restaurant_announcements').delete().eq('id', id);
      } catch (e) {}
    }
    const all = loadTable<RestaurantAnnouncement>('restaurant_announcements');
    saveTable('restaurant_announcements', all.filter((a) => a.id !== id));
    return true;
  },

  // --------------------------------------------------------------------------
  // RESTAURANT PHOTO & PHYSICAL PAPER MENU GALLERY ENGINE
  // --------------------------------------------------------------------------
  async getRestaurantGallery(restaurantId: string): Promise<RestaurantGalleryImage[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('restaurant_gallery')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .order('sort_order', { ascending: true });
        if (!error && data && data.length > 0) return data as RestaurantGalleryImage[];
      } catch (e) {}
    }
    const all = loadTable<RestaurantGalleryImage>('restaurant_gallery');
    return all.filter((img) => img.restaurant_id === restaurantId);
  },

  async saveGalleryImage(image: Partial<RestaurantGalleryImage>): Promise<RestaurantGalleryImage> {
    const record: RestaurantGalleryImage = {
      id: image.id || crypto.randomUUID(),
      restaurant_id: image.restaurant_id || '',
      image_url: image.image_url || '',
      caption: image.caption?.trim() || '',
      category: image.category || 'ambiance',
      uploaded_by: image.uploaded_by || 'owner',
      sort_order: image.sort_order ?? 0,
      created_at: image.created_at || new Date().toISOString(),
    };

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('restaurant_gallery').upsert(record);
      } catch (e) {}
    }

    const all = loadTable<RestaurantGalleryImage>('restaurant_gallery');
    const filtered = all.filter((img) => img.id !== record.id);
    filtered.push(record);
    saveTable('restaurant_gallery', filtered);

    return record;
  },

  async deleteGalleryImage(id: string): Promise<boolean> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('restaurant_gallery').delete().eq('id', id);
      } catch (e) {}
    }
    const all = loadTable<RestaurantGalleryImage>('restaurant_gallery');
    saveTable('restaurant_gallery', all.filter((img) => img.id !== id));
    return true;
  },

  async updateRestaurantMenuPages(restaurantId: string, pageUrls: string[]): Promise<boolean> {
    const rest = await this.getRestaurantById(restaurantId);
    if (!rest) return false;
    rest.menu_pages = pageUrls;
    await this.saveRestaurant(rest);
    return true;
  },

  async createNewCafeWithOwner(params: {
    owner: {
      name: string;
      email: string;
      phone: string;
      password: string;
    };
    cafe: {
      name: string;
      city?: string;
      address_line1: string;
      landmark?: string;
      metro_station?: string;
      metro_gate?: string;
      phone?: string;
      whatsapp_number?: string;
      average_cost_for_two: number;
      cuisine_types?: string[];
      dietary_options?: DietaryOption[];
      cover_image_url?: string;
      logo_url?: string;
      short_description?: string;
      service_charge_percent?: number;
      water_policy?: 'free_ro' | 'paid_bottle' | 'both';
      cake_policy?: 'free' | 'charges_cutting_fee' | 'not_allowed';
    };
  }): Promise<{ success: boolean; restaurant?: Restaurant; owner?: RestaurantOwnerAccount; error?: string }> {
    const ownerName = params.owner.name?.trim();
    const ownerEmail = params.owner.email?.trim().toLowerCase();
    const ownerPhone = params.owner.phone?.trim();
    const password = params.owner.password;
    const cafeName = params.cafe.name?.trim();
    const address = params.cafe.address_line1?.trim();

    if (!ownerEmail || !ownerEmail.includes('@')) {
      return { success: false, error: 'A valid email address is required.' };
    }
    if (!password || password.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters long.' };
    }
    if (!cafeName) {
      return { success: false, error: 'Cafe or restaurant name is required.' };
    }
    if (!address) {
      return { success: false, error: 'Street address is required.' };
    }

    const restId = ensureUUID();
    let baseSlug = slugify(cafeName);
    if (!baseSlug) baseSlug = `cafe-${Date.now()}`;
    let finalSlug = baseSlug;

    // Check slug collision
    const existingRest = await this.getRestaurantBySlug(finalSlug);
    if (existingRest) {
      finalSlug = `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`;
    }

    const newRest: Partial<Restaurant> = {
      id: restId,
      name: cafeName,
      slug: finalSlug,
      short_description: params.cafe.short_description?.trim() || `${cafeName} - Authentic counter prices & dine-in in ${params.cafe.city || 'Delhi NCR'}.`,
      cuisine_types: params.cafe.cuisine_types && params.cafe.cuisine_types.length > 0 ? params.cafe.cuisine_types : ['Cafe', 'Fast Food'],
      meal_types: ['Lunch', 'Dinner', 'Late Night'],
      price_range: params.cafe.average_cost_for_two <= 350 ? '₹' : params.cafe.average_cost_for_two <= 700 ? '₹₹' : '₹₹₹',
      average_cost_for_two: Number(params.cafe.average_cost_for_two) || 450,
      address_line1: address,
      landmark: params.cafe.landmark?.trim() || '',
      city: params.cafe.city?.trim() || 'Delhi NCR',
      state: 'Delhi',
      country: 'India',
      phone: params.cafe.phone?.trim() || ownerPhone,
      whatsapp_number: params.cafe.whatsapp_number?.trim() || params.cafe.phone?.trim() || ownerPhone,
      email: ownerEmail,
      logo_url: params.cafe.logo_url || '',
      cover_image_url: params.cafe.cover_image_url || 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=1200&auto=format&fit=crop&q=80',
      is_claimed: true,
      is_verified: true,
      map_profile_done: true,
      metro_station: params.cafe.metro_station?.trim() || '',
      metro_gate: params.cafe.metro_gate?.trim() || '',
      service_charge_percent: Number(params.cafe.service_charge_percent) || 0,
      water_policy: params.cafe.water_policy || 'free_ro',
      cake_policy: params.cafe.cake_policy || 'free',
      dietary_options: params.cafe.dietary_options || ['Vegan Options'],
      facilities: ['Free Wi-Fi', 'Air Conditioned', 'UPI Accepted'],
      is_open: true,
      dine_in_available: true,
      takeaway_available: true,
      delivery_available: true,
      known_for_dishes: [cafeName + ' House Special', 'Counter Signature Combo'],
      specialty_dishes: [cafeName + ' Chef Platter'],
      rating_avg: 4.5,
      rating_count: 1,
    };

    const savedRestaurant = await this.saveRestaurant(newRest);

    // Create owner account
    const passwordHash = await hashPassword(password);
    const ownerAccount: RestaurantOwnerAccount = {
      id: ensureUUID(),
      owner_email: ownerEmail,
      phone_number: ownerPhone || '',
      owner_name: ownerName || cafeName + ' Owner',
      restaurant_id: savedRestaurant.id,
      restaurant_slug: savedRestaurant.slug,
      restaurant_name: savedRestaurant.name,
      password_hash: passwordHash,
      created_at: new Date().toISOString(),
      last_login_at: new Date().toISOString(),
    };

    // Save to local owners table
    const owners = loadTable<RestaurantOwnerAccount>('restaurant_owners');
    const existingIdx = owners.findIndex((o) => o.restaurant_id === savedRestaurant.id || (o.owner_email && o.owner_email === ownerEmail));
    if (existingIdx >= 0) {
      owners[existingIdx] = ownerAccount;
    } else {
      owners.push(ownerAccount);
    }
    saveTable('restaurant_owners', owners);

    // Cloud upsert to Supabase
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { error: ownerErr } = await supabase.from('restaurant_owners').upsert(ownerAccount);
        if (ownerErr) {
          console.warn('Supabase owner upsert fallback:', ownerErr.message);
          const fallbackOwner: Record<string, any> = {
            id: ownerAccount.id,
            phone_number: ownerAccount.phone_number,
            owner_name: ownerAccount.owner_name,
            restaurant_id: ownerAccount.restaurant_id,
            restaurant_slug: ownerAccount.restaurant_slug,
            restaurant_name: ownerAccount.restaurant_name,
            password_hash: ownerAccount.password_hash,
            created_at: ownerAccount.created_at,
            last_login_at: ownerAccount.last_login_at,
          };
          await supabase.from('restaurant_owners').upsert(fallbackOwner);
        }
      } catch (e) {
        console.warn('Supabase cloud owner registration note:', e);
      }
    }

    // Auto-create a starter category so the owner can immediately add dishes
    try {
      await this.saveCategory({
        restaurant_id: savedRestaurant.id,
        name: 'House Specials & Bestsellers',
        description: 'Our most loved counter favorites',
        sort_order: 1,
        is_active: true,
      });
    } catch (e) {}

    // Auto-login owner
    setOwnerSession(ownerAccount);

    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('menumap_claim_updated', { detail: { restaurant_id: savedRestaurant.id, is_claimed: true } }));
        localStorage.setItem(`${STORAGE_PREFIX}claim_broadcast`, Date.now().toString());
      } catch (e) {}
    }

    return {
      success: true,
      restaurant: savedRestaurant,
      owner: ownerAccount,
    };
  },

  // --------------------------------------------------------------------------
  // MANDATORY EMAIL OTP VERIFICATION FOR CAFE ONBOARDING (POWERED BY SUPABASE AUTH)
  // --------------------------------------------------------------------------
  async sendOwnerEmailVerificationOtp(email: string, passwordCandidate?: string): Promise<{
    success: boolean;
    error?: string;
    isSmtpConfigured?: boolean;
    fallbackCode?: string;
  }> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      return { success: false, error: 'Please enter a valid email address.' };
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return { success: false, error: 'Supabase cloud client is not connected.' };
    }

    // Generate a secure 6-digit numeric OTP code for database persistence
    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 mins validity

    // Store OTP server-side in email_verifications table (never expose OTP in browser localStorage)
    try {
      await supabase.from('email_verifications').insert({
        id: crypto.randomUUID(),
        email: cleanEmail,
        otp_code: otpCode,
        is_verified: false,
        expires_at: expiresAt,
        created_at: new Date().toISOString(),
      });
    } catch (e) {}

    // Dispatch via Supabase Auth with an 8-second timeout
    try {
      // 1. Try signInWithOtp first (Supabase's dedicated OTP dispatch method)
      const otpPromise = supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
        },
      });

      const timeoutPromise = new Promise<{ data: any; error: any }>((resolve) =>
        setTimeout(() => resolve({
          data: null,
          error: { message: 'Supabase mailer timeout', status: 504 }
        }), 8000)
      );

      let res = await Promise.race([otpPromise, timeoutPromise]);

      if (!res.error) {
        return { success: true, isSmtpConfigured: true };
      }

      // 2. Fallback to signUp if signInWithOtp had an issue
      const pass = passwordCandidate && passwordCandidate.length >= 6
        ? passwordCandidate
        : 'MenuMapsOwner2026!#' + Math.random().toString(36).slice(2, 8);

      const signupPromise = supabase.auth.signUp({
        email: cleanEmail,
        password: pass,
      });

      res = await Promise.race([signupPromise, timeoutPromise]);

      if (!res.error && res.data?.user) {
        return { success: true, isSmtpConfigured: true };
      }

      // 3. If user already registered, try resend
      if (res.error?.message?.toLowerCase().includes('already registered')) {
        const resendRes = await supabase.auth.resend({
          type: 'signup',
          email: cleanEmail,
        });
        if (!resendRes.error) {
          return { success: true, isSmtpConfigured: true };
        }
      }

      // If Supabase returned 'Error sending confirmation email' or timed out:
      console.warn('Supabase mailer unavailable or rate-limited:', res.error?.message);
      return {
        success: false,
        error: res.error?.message || 'Verification email could not be sent right now. Please try again in a moment.',
        isSmtpConfigured: false,
      };
    } catch (err: any) {
      console.warn('Supabase auth email dispatch caught error:', err);
      return {
        success: false,
        error: err?.message || 'Unable to send verification email.',
        isSmtpConfigured: false,
      };
    }
  },

  async verifyOwnerEmailOtp(email: string, code: string): Promise<{ success: boolean; error?: string }> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = code.trim();

    if (!cleanCode || cleanCode.length < 4) {
      return { success: false, error: 'Please enter the verification code sent to your email.' };
    }

    const supabase = getSupabaseClient();

    // 1. Try Supabase Auth verifyOtp first (check 'email' type for signInWithOtp, then 'signup' type)
    if (supabase) {
      try {
        let authRes = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: cleanCode,
          type: 'email',
        });

        if (authRes.error) {
          authRes = await supabase.auth.verifyOtp({
            email: cleanEmail,
            token: cleanCode,
            type: 'signup',
          });
        }

        if (!authRes.error && (authRes.data?.user || authRes.data?.session)) {
          try {
            await supabase.from('email_verifications').update({ is_verified: true }).ilike('email', cleanEmail);
          } catch (e) {}
          return { success: true };
        }
      } catch (e) {}
    }

    // 2. Check email_verifications table in Supabase only
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('email_verifications')
          .select('*')
          .ilike('email', cleanEmail)
          .eq('otp_code', cleanCode)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!error && data && new Date(data.expires_at).getTime() > Date.now()) {
          await supabase.from('email_verifications').update({ is_verified: true }).eq('id', data.id);
          return { success: true };
        }
      } catch (e) {}
    }

    return {
      success: false,
      error: 'Invalid or expired verification code. Please check the code or request a new one.',
    };
  },

  // --------------------------------------------------------------------------
  // STORE SETUP REQUESTS (VIP CONCIERGE ONBOARDING & MENU DIGITIZATION - ₹499)
  // --------------------------------------------------------------------------
  async getStoreSetupRequests(): Promise<StoreSetupRequest[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('store_setup_requests')
          .select('*')
          .order('created_at', { ascending: false });
        if (!error && data && data.length > 0) return data as StoreSetupRequest[];
      } catch (e) {}
    }
    const all = loadTable<StoreSetupRequest>('store_setup_requests');
    return all.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },

  async createStoreSetupRequest(params: {
    restaurant_id: string;
    restaurant_name: string;
    restaurant_slug?: string;
    owner_phone: string;
    owner_name?: string;
    owner_email?: string;
    notes?: string;
  }): Promise<StoreSetupRequest> {
    const now = new Date().toISOString();
    const record: StoreSetupRequest = {
      id: crypto.randomUUID(),
      restaurant_id: params.restaurant_id,
      restaurant_name: params.restaurant_name,
      restaurant_slug: params.restaurant_slug,
      owner_phone: params.owner_phone.trim(),
      owner_name: params.owner_name?.trim() || '',
      owner_email: params.owner_email?.trim() || '',
      plan: 'auto_499',
      price: 499,
      notes: params.notes?.trim() || '',
      status: 'pending',
      created_at: now,
      updated_at: now,
    };

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('store_setup_requests').upsert(record);
      } catch (e) {
        console.warn('Supabase store setup request upsert note:', e);
      }
    }

    const all = loadTable<StoreSetupRequest>('store_setup_requests');
    const filtered = all.filter((r) => r.id !== record.id);
    filtered.unshift(record);
    saveTable('store_setup_requests', filtered);

    // Broadcast across browser tabs so Admin Panel immediately alerts
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('menumaps_store_setup_requested', {
          detail: { request: record },
        })
      );
    }

    return record;
  },

  async updateStoreSetupRequestStatus(id: string, status: StoreSetupStatus): Promise<boolean> {
    const now = new Date().toISOString();
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('store_setup_requests').update({ status, updated_at: now }).eq('id', id);
      } catch (e) {}
    }
    const all = loadTable<StoreSetupRequest>('store_setup_requests');
    const updated = all.map((r) => (r.id === id ? { ...r, status, updated_at: now } : r));
    saveTable('store_setup_requests', updated);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('menumaps_store_setup_status_changed', {
          detail: { id, status },
        })
      );
    }
    return true;
  },

  async deleteStoreSetupRequest(id: string): Promise<boolean> {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('store_setup_requests').delete().eq('id', id);
      } catch (e) {}
    }
    const all = loadTable<StoreSetupRequest>('store_setup_requests');
    saveTable('store_setup_requests', all.filter((r) => r.id !== id));
    return true;
  },
};

// slugify helper imported from ./slugify and re-exported at top of file
