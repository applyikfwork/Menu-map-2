/**
 * One-time & on-demand Cloud Database Reconciliation Script
 * - Cleans synthetic placeholder phone/WhatsApp numbers & 011 landlines in WhatsApp from Supabase
 * - Upserts all verified restaurants, menu_categories, menu_items, collections, and collection_items
 * - Preserves live cloud claims, verification flags, and real owner-entered phone/WhatsApp/maps URLs
 */
import { createClient } from '@supabase/supabase-js';
import { generateSeedData } from '../src/lib/seedData';
import { isSyntheticPlaceholderPhone, isLandlinePhone } from '../src/lib/phoneUtils';
import { Restaurant } from '../src/types/database';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://ifurnbsejdwrrfwtvivg.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlmdXJuYnNlamR3cnJmd3R2aXZnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA3Njc3NTgsImV4cCI6MjEwNjM0Mzc1OH0.lNyyKz5PxYScYYo1dvkwBfqa5RjdN_7V-HgxEdI23zU';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

async function fetchAll<T>(table: string, selectCols = '*'): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select(selectCols)
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Fetch ${table} failed: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...(data as T[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

function cleanPhone(raw?: string | null): string {
  if (!raw) return '';
  return isSyntheticPlaceholderPhone(raw) ? '' : raw;
}

function cleanWhatsApp(raw?: string | null): string {
  if (!raw) return '';
  if (isSyntheticPlaceholderPhone(raw) || isLandlinePhone(raw)) return '';
  return raw;
}

async function main() {
  console.log('1. Loading master dataset & live cloud restaurants...');
  const seed = generateSeedData();
  const cloudRestaurants = await fetchAll<Restaurant>('restaurants');
  const cloudById = new Map(cloudRestaurants.map((r) => [r.id, r]));
  const cloudBySlug = new Map(cloudRestaurants.map((r) => [r.slug, r]));
  const seedById = new Map(seed.restaurants.map((r) => [r.id, r]));
  const seedBySlug = new Map(seed.restaurants.map((r) => [r.slug, r]));

  let cleanedCloudPhones = 0;
  let cleanedCloudWa = 0;

  // Step A: Clean synthetic numbers on cloud-only rows (not in seed)
  const cloudOnlyUpdates: Restaurant[] = [];
  for (const cr of cloudRestaurants) {
    if (!seedById.has(cr.id) && !seedBySlug.has(cr.slug)) {
      const nextPhone = cleanPhone(cr.phone);
      const nextWa = cleanWhatsApp(cr.whatsapp_number);
      if (nextPhone !== (cr.phone ?? '') || nextWa !== (cr.whatsapp_number ?? '')) {
        if (nextPhone !== (cr.phone ?? '')) cleanedCloudPhones++;
        if (nextWa !== (cr.whatsapp_number ?? '')) cleanedCloudWa++;
        cloudOnlyUpdates.push({
          ...cr,
          phone: nextPhone,
          whatsapp_number: nextWa,
          updated_at: new Date().toISOString(),
        });
      }
    }
  }

  if (cloudOnlyUpdates.length > 0) {
    console.log(`Cleaning ${cloudOnlyUpdates.length} cloud-only venue contacts...`);
    const { error } = await supabase.from('restaurants').upsert(cloudOnlyUpdates);
    if (error) throw new Error(`Cloud-only cleanup error: ${error.message}`);
  }

  // Step B: Reconcile all 770 seed restaurants into Supabase without losing real cloud edits
  const mergedRestaurants: Restaurant[] = seed.restaurants.map((sr) => {
    const existing = cloudById.get(sr.id) || cloudBySlug.get(sr.slug);
    const existingCleanPhone = cleanPhone(existing?.phone);
    const existingCleanWa = cleanWhatsApp(existing?.whatsapp_number);
    const seedCleanPhone = cleanPhone(sr.phone);
    const seedCleanWa = cleanWhatsApp(sr.whatsapp_number);

    if (existing) {
      if ((existing.phone ?? '') !== existingCleanPhone) cleanedCloudPhones++;
      if ((existing.whatsapp_number ?? '') !== existingCleanWa) cleanedCloudWa++;
    }

    return {
      ...sr,
      id: existing?.id || sr.id,
      phone: existingCleanPhone || seedCleanPhone,
      whatsapp_number: existingCleanWa || seedCleanWa,
      google_maps_url: existing?.google_maps_url || sr.google_maps_url || '',
      google_maps_place_id: existing?.google_maps_place_id || sr.google_maps_place_id || '',
      map_profile_done: Boolean(existing?.map_profile_done || sr.map_profile_done || existing?.google_maps_url || sr.google_maps_url),
      is_claimed: existing?.is_claimed ?? sr.is_claimed,
      is_verified: existing?.is_verified ?? sr.is_verified,
      updated_at: new Date().toISOString(),
    };
  });

  console.log(`2. Upserting ${mergedRestaurants.length} restaurants to Supabase...`);
  for (let i = 0; i < mergedRestaurants.length; i += 40) {
    const batch = mergedRestaurants.slice(i, i + 40);
    const { error } = await supabase.from('restaurants').upsert(batch);
    if (error) throw new Error(`Restaurants batch ${i} failed: ${error.message}`);
  }

  console.log(`3. Upserting ${seed.categories.length} menu categories...`);
  for (let i = 0; i < seed.categories.length; i += 50) {
    const batch = seed.categories.slice(i, i + 50);
    const { error } = await supabase.from('menu_categories').upsert(batch);
    if (error) throw new Error(`Categories batch ${i} failed: ${error.message}`);
  }

  console.log(`4. Upserting ${seed.menuItems.length} menu items...`);
  for (let i = 0; i < seed.menuItems.length; i += 50) {
    const batch = seed.menuItems.slice(i, i + 50);
    const { error } = await supabase.from('menu_items').upsert(batch);
    if (error) throw new Error(`Menu items batch ${i} failed: ${error.message}`);
  }

  console.log(`5. Upserting ${seed.collections.length} collections & ${seed.collectionItems.length} collection items...`);
  if (seed.collections.length > 0) {
    const { error } = await supabase.from('collections').upsert(seed.collections);
    if (error) throw new Error(`Collections failed: ${error.message}`);
  }
  for (let i = 0; i < seed.collectionItems.length; i += 50) {
    const batch = seed.collectionItems.slice(i, i + 50);
    const { error } = await supabase.from('collection_items').upsert(batch);
    if (error) throw new Error(`Collection items batch ${i} failed: ${error.message}`);
  }

  console.log(
    JSON.stringify(
      {
        success: true,
        cleanedCloudPhones,
        cleanedCloudWa,
        syncedRestaurants: mergedRestaurants.length,
        syncedCategories: seed.categories.length,
        syncedMenuItems: seed.menuItems.length,
        syncedCollections: seed.collections.length,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('Cloud sync failed:', err);
  process.exit(1);
});
