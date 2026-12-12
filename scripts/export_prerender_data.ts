import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { generateSeedData } from '../src/lib/seedData';
import { isSyntheticPlaceholderPhone, isLandlinePhone } from '../src/lib/phoneUtils';
import { FOOD_GUIDES } from '../src/data/foodGuidesData';
import { BLOG_POSTS } from '../src/data/blogRegistry';
import { buildAllQualifiedHubs } from '../src/lib/seo/programmaticHubs';
import fs from 'fs';
import path from 'path';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://ifurnbsejdwrrfwtvivg.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlmdXJuYnNlamR3cnJmd3R2aXZnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA3Njc3NTgsImV4cCI6MjEwNjM0Mzc1OH0.lNyyKz5PxYScYYo1dvkwBfqa5RjdN_7V-HgxEdI23zU';

async function fetchAllPaginated<T>(
  supabase: SupabaseClient,
  table: string,
  activeOnly = false
): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    let q = supabase.from(table).select('*');
    if (activeOnly) q = q.eq('is_active', true);
    const { data, error } = await q.range(from, from + pageSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...(data as T[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

async function loadPrerenderSource() {
  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const [restaurants, categories, menuItems] = await Promise.all([
      fetchAllPaginated<any>(supabase, 'restaurants', true),
      fetchAllPaginated<any>(supabase, 'menu_categories', false),
      fetchAllPaginated<any>(supabase, 'menu_items', false),
    ]);

    if (restaurants.length > 0 && menuItems.length > 0) {
      const sanitizedRestaurants = restaurants.map((r) => ({
        ...r,
        phone: r.phone && !isSyntheticPlaceholderPhone(r.phone) ? r.phone : '',
        whatsapp_number:
          r.whatsapp_number &&
          !isSyntheticPlaceholderPhone(r.whatsapp_number) &&
          !isLandlinePhone(r.whatsapp_number)
            ? r.whatsapp_number
            : '',
      }));
      console.log(
        `[export_prerender_data] Loaded live Supabase cloud dataset (${sanitizedRestaurants.length} restaurants, ${menuItems.length} dishes).`
      );
      return {
        restaurants: sanitizedRestaurants,
        categories,
        menuItems,
      };
    }
  } catch (err: any) {
    console.warn(
      `[export_prerender_data] Supabase unreachable during build (${err?.message || err}); falling back to static seed dataset.`
    );
  }

  return generateSeedData();
}

async function main() {
  const data = await loadPrerenderSource();

  // Deduplicate restaurants by slug
  const restaurantsBySlug = new Map<string, any>();
  const restaurantIdToSlug = new Map<string, string>();

  for (const r of data.restaurants) {
    if (r.slug && !restaurantsBySlug.has(r.slug)) {
      restaurantsBySlug.set(r.slug, r);
      restaurantIdToSlug.set(r.id, r.slug);
    }
  }

  // Group dishes by restaurant_id and deduplicate by slug
  const dishesByRestaurantId = new Map<string, any[]>();
  const dishesBySlug = new Map<string, any>();

  for (const dish of data.menuItems) {
    if (!dish.slug) continue;
    if (!dishesBySlug.has(dish.slug)) {
      const restSlug = restaurantIdToSlug.get(dish.restaurant_id);
      const rest = restSlug ? restaurantsBySlug.get(restSlug) : null;
      const safePhone =
        (rest?.whatsapp_number &&
        !isSyntheticPlaceholderPhone(rest.whatsapp_number) &&
        !isLandlinePhone(rest.whatsapp_number)
          ? rest.whatsapp_number
          : '') ||
        (rest?.phone && !isSyntheticPlaceholderPhone(rest.phone) ? rest.phone : '');

      dishesBySlug.set(dish.slug, {
        ...dish,
        restaurant_name: rest ? rest.name : 'Delhi Cafe',
        restaurant_slug: restSlug || '',
        restaurant_address: rest ? rest.address_line1 || rest.city || 'Delhi' : 'Delhi',
        restaurant_city: rest ? rest.city || 'Delhi NCR' : 'Delhi NCR',
        restaurant_cover_image: rest ? rest.cover_image_url || 'https://menumaps.in/logo.jpg' : 'https://menumaps.in/logo.jpg',
        restaurant_phone: safePhone,
      });
    }
    if (!dishesByRestaurantId.has(dish.restaurant_id)) {
      dishesByRestaurantId.set(dish.restaurant_id, []);
    }
    dishesByRestaurantId.get(dish.restaurant_id)!.push(dish);
  }

  // Group categories by restaurant_id for complete MenuSection schema
  const categoriesByRestaurantId = new Map<string, any[]>();
  for (const cat of data.categories || []) {
    if (!categoriesByRestaurantId.has(cat.restaurant_id)) {
      categoriesByRestaurantId.set(cat.restaurant_id, []);
    }
    categoriesByRestaurantId.get(cat.restaurant_id)!.push(cat);
  }

  const uniqueRestaurants = Array.from(restaurantsBySlug.values());
  const uniqueDishes = Array.from(dishesBySlug.values());
  const { qualifiedHubs } = buildAllQualifiedHubs(uniqueRestaurants, data.menuItems);

  const payload = {
    restaurants: uniqueRestaurants,
    dishes: uniqueDishes,
    dishes_by_restaurant: Object.fromEntries(dishesByRestaurantId),
    categories_by_restaurant: Object.fromEntries(categoriesByRestaurantId),
    food_guides: FOOD_GUIDES,
    area_guides: [],
    qualified_hubs: qualifiedHubs,
    blog_posts: BLOG_POSTS,
  };

  fs.mkdirSync('dist', { recursive: true });
  const outPath = path.resolve('dist', 'prerender_data.json');
  fs.writeFileSync(outPath, JSON.stringify(payload));
  console.log(`Successfully exported data for pre-rendering:`);
  console.log(`  - Unique Restaurants: ${payload.restaurants.length}`);
  console.log(`  - Unique Dishes: ${payload.dishes.length}`);
  console.log(`  - Food Decision Guides: ${payload.food_guides.length}`);
  console.log(`  - Qualified Programmatic Hubs: ${payload.qualified_hubs.length}`);
  console.log(`  - Published Blog Posts: ${payload.blog_posts.length}`);
}

main().catch((err) => {
  console.error('export_prerender_data failed:', err);
  process.exit(1);
});
