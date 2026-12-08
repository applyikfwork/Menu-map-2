/**
 * Menu Maps Future-Ready Blog & Internal-Linking Engine (menumaps.in/blog)
 * Designed around the 15 local comparison & discovery content pillars.
 *
 * NOTE: BLOG_POSTS starts empty so zero placeholder pages are indexed.
 * As soon as you add an article object to BLOG_POSTS, /blog, /blog/:slug,
 * static SSG snapshots, sitemap-blog.xml, and internal hub cards activate automatically.
 */

export type BlogPillarCategory =
  | 'Dine-In vs Delivery'
  | 'Metro Food Trails'
  | 'Work From Cafe'
  | 'Budget Challenges'
  | 'Dish Showdowns'
  | 'Date & Occasions'
  | 'Dietary Guides'
  | 'Late Night Maps'
  | 'Campus & Openings';

export type BlogContentBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'callout'; title: string; text: string }
  | { type: 'checklist'; items: string[] }
  | {
      type: 'priceComparisonTable';
      caption: string;
      rows: Array<{ item: string; cafeOrArea: string; counterPrice: number; appPrice: number }>;
    };

export interface BlogArticle {
  slug: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  targetKeyword: string;
  secondaryKeywords?: string[];
  pillarCategory: BlogPillarCategory;
  publishedDate: string;
  updatedDate: string;
  readTime: string;
  heroImage: string;
  heroAlt: string;
  summary: string;
  blocks: BlogContentBlock[];
  embeddedRestaurantSlugs?: string[];
  embeddedDishSlugs?: string[];
  relatedHubPaths?: Array<{ label: string; path: string }>;
  faqs?: Array<{ q: string; a: string }>;
}

export const BLOG_CONTENT_PILLARS: Array<{
  pillar: BlogPillarCategory;
  formula: string;
  recommendedHubLink: string;
}> = [
  {
    pillar: 'Dine-In vs Delivery',
    formula: 'Why restaurant menu prices are higher on delivery apps vs dine-in',
    recommendedHubLink: '/explore/connaught-place/under-500',
  },
  {
    pillar: 'Metro Food Trails',
    formula: '10 best street food & cafe spots within walking distance of [Metro Station]',
    recommendedHubLink: '/near-metro/guru-tegh-bahadur-nagar-gtb-nagar',
  },
  {
    pillar: 'Work From Cafe',
    formula: 'Best cafes with free Wi-Fi, plug points & no time limit in [Area]',
    recommendedHubLink: '/explore/hudson-lane/wifi-and-plug-points',
  },
  {
    pillar: 'Budget Challenges',
    formula: 'Best places to eat a full meal under ₹200 in [Neighborhood]',
    recommendedHubLink: '/best/combo-meals',
  },
  {
    pillar: 'Dish Showdowns',
    formula: 'Top 7 places for authentic [Trending Dish] ranked by counter price',
    recommendedHubLink: '/best/momos',
  },
  {
    pillar: 'Date & Occasions',
    formula: 'Best quiet cafes for a first date in [Area] with cost for two',
    recommendedHubLink: '/explore/satya-niketan/couple-friendly-under-500',
  },
  {
    pillar: 'Dietary Guides',
    formula: 'Complete guide to Pure Veg & Jain-friendly cafes in [Area]',
    recommendedHubLink: '/explore/pitampura/pure-veg',
  },
  {
    pillar: 'Late Night Maps',
    formula: 'Every restaurant and food joint open after midnight in Delhi NCR',
    recommendedHubLink: '/explore/hauz-khas-village/late-night',
  },
  {
    pillar: 'Campus & Openings',
    formula: 'Ultimate food guide near DU North Campus / new cafes opened in 2026',
    recommendedHubLink: '/explore/hudson-lane',
  },
];

// Add published BlogArticle entries here when ready to go live
export const BLOG_POSTS: BlogArticle[] = [];
