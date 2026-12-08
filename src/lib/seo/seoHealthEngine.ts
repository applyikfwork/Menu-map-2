/**
 * Menu Maps SEO Health, Scoring & Opportunity Engine
 * Computes real-time page-by-page SEO readiness (0-100), highlights missing high-impact attributes
 * ("Where We Need More SEO"), flags potential cannibalization, and supports IndexNow pinging.
 */

import { MenuItem, Restaurant } from '../../types/database';
import {
  buildAllQualifiedHubs,
  HubOpportunityItem,
  ResolvedHubData,
} from './programmaticHubs';

export interface VenueSeoScore {
  restaurantId: string;
  name: string;
  slug: string;
  area: string;
  score: number; // 0..100
  dishCount: number;
  issues: string[];
  quickWin: string;
}

export interface DishSeoSummary {
  totalDishes: number;
  withDescription: number;
  withDietaryTags: number;
  withImageUrl: number;
  missingDescriptionCount: number;
  score: number;
}

export interface SeoAuditReport {
  overallScore: number;
  generatedAt: string;
  totals: {
    restaurants: number;
    dishes: number;
    qualifiedHubs: number;
    nearUnlockHubs: number;
    cannibalizationConflicts: number;
  };
  breakdown: {
    metaAndCopyScore: number;
    menuHtmlDensityScore: number;
    localTransitTagsScore: number;
    mediaAndAltScore: number;
    programmaticHubScore: number;
  };
  hubCountsByKind: Record<string, number>;
  lowestScoringVenues: VenueSeoScore[];
  dishSummary: DishSeoSummary;
  opportunities: HubOpportunityItem[];
  sampleQualifiedHubs: ResolvedHubData[];
  cannibalizedPaths: string[];
}

export const INDEXNOW_KEY = 'c7f6b92a184d41e2b5821c901e9e30a5';
export const INDEXNOW_KEY_LOCATION = `https://menumaps.in/${INDEXNOW_KEY}.txt`;

export function scoreRestaurantSeo(
  r: Restaurant,
  dishesForVenue: MenuItem[]
): VenueSeoScore {
  let score = 0;
  const issues: string[] = [];

  // 1. Name + Slug + Area clarity (15 pts)
  if (r.name && r.slug && (r.city_area || r.city)) {
    score += 15;
  } else {
    issues.push('Missing clean slug or locality label');
  }

  // 2. First-100-Words Copy / Short + Long Description (20 pts)
  const descLen = (r.short_description || '').trim().length + (r.long_description || '').trim().length;
  if (descLen >= 120) {
    score += 20;
  } else if (descLen >= 50) {
    score += 12;
    issues.push('Expand description copy to 120+ chars for richer snippet context');
  } else {
    issues.push('Missing or very thin restaurant description (<50 chars)');
  }

  // 3. Text HTML Menu Items (25 pts — never rely on flat menu images alone)
  if (dishesForVenue.length >= 8) {
    score += 25;
  } else if (dishesForVenue.length >= 3) {
    score += 16;
    issues.push(`Only ${dishesForVenue.length} typed dishes (aim for 8+ indexed dishes)`);
  } else if (dishesForVenue.length > 0) {
    score += 8;
    issues.push(`Thin menu: only ${dishesForVenue.length} dish(es) indexed in HTML`);
  } else {
    issues.push('CRITICAL: 0 typed HTML dishes — add menu items so Google indexes prices');
  }

  // 4. Local Transit, Landmarks & Hours (15 pts)
  const hasMetroOrLandmark = Boolean(r.metro_station || r.landmark || r.address_line1);
  const hasHours = Boolean(r.opening_hours && Object.keys(r.opening_hours).length >= 5);
  if (hasMetroOrLandmark && hasHours) {
    score += 15;
  } else {
    if (!r.metro_station) issues.push('Missing metro_station tag (blocks /near-metro/ authority)');
    if (!hasHours) issues.push('Incomplete opening_hours schema');
    score += hasMetroOrLandmark || hasHours ? 7 : 0;
  }

  // 5. Amenity & Dietary Richness for Programmatic Hub Matching (15 pts)
  const hasAmenitySignals =
    typeof r.wifi_available === 'boolean' ||
    (r.facilities && r.facilities.length > 0) ||
    (r.ambience_tags && r.ambience_tags.length > 0);
  const hasDiet = Boolean(r.dietary_options && r.dietary_options.length > 0);
  if (hasAmenitySignals && hasDiet) {
    score += 15;
  } else {
    if (!hasAmenitySignals) issues.push('Tag Wi-Fi, outdoor/rooftop, or seating facilities');
    if (!hasDiet) issues.push('Missing dietary_options (Pure Veg / Jain Friendly)');
    score += hasAmenitySignals || hasDiet ? 8 : 0;
  }

  // 6. Visual Media & Social Entity Links (10 pts)
  const hasCover = Boolean(r.cover_image_url && r.cover_image_url.startsWith('http'));
  const hasEntity = Boolean(r.social_instagram || r.google_maps_place_id || r.website_url);
  if (hasCover) score += 6;
  else issues.push('Missing cover_image_url for Google Image & OpenGraph');
  if (hasEntity) score += 4;
  else issues.push('Add Instagram / Google Place ID for Schema sameAs entity trust');

  const quickWin =
    issues[0] || 'Fully optimized — strong candidate for top local SERP & AI Overviews';

  return {
    restaurantId: r.id,
    name: r.name,
    slug: r.slug,
    area: r.city_area || r.city || 'Delhi NCR',
    score: Math.min(100, score),
    dishCount: dishesForVenue.length,
    issues,
    quickWin,
  };
}

export function runFullSeoAudit(
  restaurants: Restaurant[],
  menuItems: MenuItem[]
): SeoAuditReport {
  const dishesByRest = new Map<string, MenuItem[]>();
  for (const d of menuItems) {
    if (!dishesByRest.has(d.restaurant_id)) dishesByRest.set(d.restaurant_id, []);
    dishesByRest.get(d.restaurant_id)!.push(d);
  }

  const venueScores = restaurants.map((r) =>
    scoreRestaurantSeo(r, dishesByRest.get(r.id) || [])
  );

  // Dish quality aggregation
  let withDescription = 0;
  let withDietaryTags = 0;
  let withImageUrl = 0;
  for (const d of menuItems) {
    if ((d.description || '').trim().length >= 15) withDescription++;
    if (d.dietary_tags && d.dietary_tags.length > 0) withDietaryTags++;
    if (d.image_url && d.image_url.startsWith('http')) withImageUrl++;
  }
  const totalDishes = Math.max(1, menuItems.length);
  const dishScore = Math.round(
    ((withDescription / totalDishes) * 40 +
      (withDietaryTags / totalDishes) * 35 +
      (withImageUrl / totalDishes) * 25)
  );

  // Programmatic hubs & cannibalization check
  const { qualifiedHubs, opportunities } = buildAllQualifiedHubs(restaurants, menuItems);

  const hubCountsByKind: Record<string, number> = {};
  const titleSet = new Map<string, string>();
  const cannibalizedPaths: string[] = [];

  for (const h of qualifiedHubs) {
    hubCountsByKind[h.kind] = (hubCountsByKind[h.kind] || 0) + 1;
    const normTitle = h.title.trim().toLowerCase();
    if (titleSet.has(normTitle)) {
      cannibalizedPaths.push(`${h.path} vs ${titleSet.get(normTitle)}`);
    } else {
      titleSet.set(normTitle, h.path);
    }
  }

  const avgVenueScore = venueScores.length
    ? venueScores.reduce((acc, v) => acc + v.score, 0) / venueScores.length
    : 0;

  const metaAndCopyScore = Math.round(
    (restaurants.filter((r) => (r.short_description || '').length >= 50).length /
      Math.max(1, restaurants.length)) *
      100
  );
  const menuHtmlDensityScore = Math.round(
    (venueScores.filter((v) => v.dishCount >= 3).length / Math.max(1, venueScores.length)) *
      100
  );
  const localTransitTagsScore = Math.round(
    (restaurants.filter((r) => Boolean(r.metro_station || r.landmark)).length /
      Math.max(1, restaurants.length)) *
      100
  );
  const mediaAndAltScore = Math.round(
    (restaurants.filter((r) => Boolean(r.cover_image_url)).length /
      Math.max(1, restaurants.length)) *
      100
  );
  const programmaticHubScore = Math.min(100, Math.round((qualifiedHubs.length / 220) * 100));

  const overallScore = Math.round(
    avgVenueScore * 0.45 +
      dishScore * 0.2 +
      programmaticHubScore * 0.2 +
      localTransitTagsScore * 0.15
  );

  const lowestScoringVenues = [...venueScores]
    .sort((a, b) => a.score - b.score)
    .slice(0, 30);

  return {
    overallScore: Math.min(100, Math.max(0, overallScore)),
    generatedAt: new Date().toISOString(),
    totals: {
      restaurants: restaurants.length,
      dishes: menuItems.length,
      qualifiedHubs: qualifiedHubs.length,
      nearUnlockHubs: opportunities.length,
      cannibalizationConflicts: cannibalizedPaths.length,
    },
    breakdown: {
      metaAndCopyScore,
      menuHtmlDensityScore,
      localTransitTagsScore,
      mediaAndAltScore,
      programmaticHubScore,
    },
    hubCountsByKind,
    lowestScoringVenues,
    dishSummary: {
      totalDishes: menuItems.length,
      withDescription,
      withDietaryTags,
      withImageUrl,
      missingDescriptionCount: Math.max(0, menuItems.length - withDescription),
      score: dishScore,
    },
    opportunities: opportunities.sort((a, b) => a.needed - b.needed).slice(0, 40),
    sampleQualifiedHubs: qualifiedHubs.slice(0, 30),
    cannibalizedPaths,
  };
}

/**
 * Generates an IndexNow API JSON payload and attempts a direct POST ping.
 * Safe in browser; reports status accurately without throwing.
 */
export async function submitUrlsToIndexNow(
  urls: string[]
): Promise<{ ok: boolean; status?: number; count: number; message: string }> {
  const cleanUrls = Array.from(
    new Set(urls.filter((u) => u.startsWith('https://menumaps.in')))
  ).slice(0, 10000);

  if (cleanUrls.length === 0) {
    return { ok: false, count: 0, message: 'No valid https://menumaps.in URLs provided.' };
  }

  const payload = {
    host: 'menumaps.in',
    key: INDEXNOW_KEY,
    keyLocation: INDEXNOW_KEY_LOCATION,
    urlList: cleanUrls,
  };

  try {
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
    });

    if (res.ok || res.status === 202) {
      return {
        ok: true,
        status: res.status,
        count: cleanUrls.length,
        message: `Successfully pinged IndexNow (${res.status}) with ${cleanUrls.length} URL(s).`,
      };
    }

    return {
      ok: false,
      status: res.status,
      count: cleanUrls.length,
      message: `IndexNow returned HTTP ${res.status}. Note: Browser CORS or rate limits may block direct client pings; use curl/CI if needed.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      count: cleanUrls.length,
      message: `Client IndexNow ping blocked by network/CORS (${err?.message || 'fetch error'}). Payload is ready to copy/run via curl.`,
    };
  }
}
