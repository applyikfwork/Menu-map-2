/**
 * Dynamic SEO, AEO & GEO Engine for Menu Maps
 * Handles Page Titles, Meta Descriptions, OpenGraph, Twitter Cards,
 * Canonical URLs, Googlebot / AI Bot Indexing directives, and Schema.org Multi-Type JSON-LD Graphs
 */

import { APP_NAME } from './constants';

export interface SeoConfig {
  title: string;
  description: string;
  keywords?: string[];
  canonicalUrl?: string;
  ogImage?: string;
  ogType?: string;
  jsonLd?: Record<string, any> | Array<Record<string, any>>;
  noIndex?: boolean;
}

function setMetaTag(selector: string, attributeName: string, attributeValue: string, content: string) {
  let element = document.querySelector(selector) as HTMLMetaElement | null;
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attributeName, attributeValue);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function setCanonicalTag(url: string) {
  let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

function setJsonLd(data?: Record<string, any> | Array<Record<string, any>>) {
  const SCRIPT_ID = 'menumap-schema-jsonld';
  let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;

  if (!data) {
    if (script) script.remove();
    return;
  }

  if (!script) {
    script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }

  script.textContent = JSON.stringify(data);
}

export function updatePageSeo(config: SeoConfig) {
  // 1. Page Title (Optimal 45-65 characters)
  document.title = config.title;

  // 2. Meta Description
  setMetaTag('meta[name="description"]', 'name', 'description', config.description);

  // 3. Keywords (reset or apply)
  const kwSelector = document.querySelector('meta[name="keywords"]');
  if (config.keywords && config.keywords.length > 0) {
    setMetaTag('meta[name="keywords"]', 'name', 'keywords', config.keywords.join(', '));
  } else if (kwSelector) {
    kwSelector.remove();
  }

  // 4. Googlebot & Search Engine Indexing Directives
  const robotsContent = config.noIndex
    ? 'noindex, nofollow'
    : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

  setMetaTag('meta[name="robots"]', 'name', 'robots', robotsContent);
  setMetaTag('meta[name="googlebot"]', 'name', 'googlebot', robotsContent);

  // 5. Canonical URL
  const canonical = config.canonicalUrl || window.location.href.split('?')[0];
  setCanonicalTag(canonical);

  // 6. OpenGraph Social Tags
  setMetaTag('meta[property="og:title"]', 'property', 'og:title', config.title);
  setMetaTag('meta[property="og:description"]', 'property', 'og:description', config.description);
  setMetaTag('meta[property="og:url"]', 'property', 'og:url', canonical);
  setMetaTag('meta[property="og:type"]', 'property', 'og:type', config.ogType || 'website');
  setMetaTag('meta[property="og:site_name"]', 'property', 'og:site_name', APP_NAME);

  const resolvedOgImage = config.ogImage || 'https://menumaps.in/logo.jpg';
  setMetaTag('meta[property="og:image"]', 'property', 'og:image', resolvedOgImage);

  // 7. Twitter / X Cards
  setMetaTag('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
  setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', config.title);
  setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', config.description);
  setMetaTag('meta[name="twitter:image"]', 'name', 'twitter:image', resolvedOgImage);

  // 8. Schema.org JSON-LD Structured Data
  setJsonLd(config.jsonLd);
}

/**
 * Builds connected Multi-Type Schema.org Graph for a Restaurant / Cafe
 * Enables Google Search Rich Snippets, AEO Direct Answers, and Generative Engine Grounding
 */
export function buildRestaurantSchema(
  restaurant: any,
  categories: any[] = [],
  menuItems: any[] = [],
  url: string
) {
  const isCafe = (restaurant.cuisine_types || []).some((c: string) => /cafe|coffee|bakery|dessert/i.test(c)) ||
    /cafe|coffee|roasters|bake/i.test(restaurant.name || '');

  const types = isCafe ? ['Restaurant', 'CafeOrCoffeeShop'] : ['Restaurant'];

  const sameAs: string[] = [];
  const siteUrl = restaurant.website_url || restaurant.website;
  const igHandle = restaurant.social_instagram || restaurant.instagram_handle;
  const gPlaceId = restaurant.google_maps_place_id || restaurant.google_place_id;
  const costForTwo = restaurant.average_cost_for_two || restaurant.avg_cost_for_two;

  if (siteUrl) sameAs.push(siteUrl);
  if (igHandle) {
    const handle = igHandle.startsWith('http')
      ? igHandle
      : `https://www.instagram.com/${igHandle.replace(/^@/, '')}`;
    sameAs.push(handle);
  }
  if (gPlaceId) {
    sameAs.push(`https://www.google.com/maps/place/?q=place_id:${gPlaceId}`);
  }

  const primaryImage = restaurant.cover_image_url || 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4';
  const restaurantName = restaurant.name || 'Restaurant';
  const locality = restaurant.city_area || restaurant.city || 'Delhi';
  const metroNote = restaurant.metro_station ? ` near ${restaurant.metro_station}` : '';

  // 1. Restaurant Entity Node
  const restaurantNode: Record<string, any> = {
    '@type': types,
    '@id': `${url}#restaurant`,
    'name': restaurantName,
    'url': url,
    'image': [primaryImage],
    'description': restaurant.short_description || restaurant.long_description || `${restaurantName} in ${locality}, Delhi with verified digital menu and prices.`,
    ...(restaurant.phone || restaurant.whatsapp_number
      ? { telephone: restaurant.phone || restaurant.whatsapp_number }
      : {}),
    'servesCuisine': restaurant.cuisine_types || ['Multi-cuisine', 'Cafe', 'Fast Food'],
    'priceRange': costForTwo ? `₹${costForTwo} for two` : '₹₹',
    'currenciesAccepted': 'INR',
    'paymentAccepted': 'Cash, Credit Card, UPI, Digital Wallets',
    'address': {
      '@type': 'PostalAddress',
      'streetAddress': restaurant.address_line1 || locality,
      'addressLocality': restaurant.city || 'Delhi',
      'addressRegion': restaurant.state || 'Delhi',
      'postalCode': restaurant.pincode || '110001',
      'addressCountry': 'IN',
    },
    'geo': {
      '@type': 'GeoCoordinates',
      'latitude': restaurant.latitude || 28.6139,
      'longitude': restaurant.longitude || 77.2090,
    },
    ...(sameAs.length > 0 ? { 'sameAs': sameAs } : {}),
    ...(restaurant.opening_hours &&
    typeof restaurant.opening_hours === 'object' &&
    !Array.isArray(restaurant.opening_hours)
      ? {
          'openingHoursSpecification': Object.entries(restaurant.opening_hours).map(
            ([day, hours]: [string, any]) => ({
              '@type': 'OpeningHoursSpecification',
              'dayOfWeek': day,
              'opens': hours?.is_closed ? '00:00' : hours?.open || '11:00',
              'closes': hours?.is_closed ? '00:00' : hours?.close || '23:00',
            })
          ),
        }
      : {}),
  };

  // Add AggregateRating if available
  if (restaurant.rating_avg) {
    restaurantNode['aggregateRating'] = {
      '@type': 'AggregateRating',
      'ratingValue': restaurant.rating_avg.toFixed(1),
      'reviewCount': Math.max(1, restaurant.rating_count || 1),
      'bestRating': '5',
      'worstRating': '1',
    };
  }

  // Add Full Menu hierarchy
  if (menuItems && menuItems.length > 0) {
    restaurantNode['hasMenu'] = {
      '@type': 'Menu',
      'name': `${restaurantName} Full Digital Menu`,
      'url': url,
      'hasMenuSection': categories.map((cat) => ({
        '@type': 'MenuSection',
        'name': cat.name,
        'hasMenuItem': menuItems
          .filter((item) => item.category_id === cat.id)
          .slice(0, 30)
          .map((item) => ({
            '@type': 'MenuItem',
            'name': item.name,
            'description': item.description || `${item.name} at ${restaurantName}`,
            'offers': {
              '@type': 'Offer',
              'price': item.price,
              'priceCurrency': 'INR',
              'availability': item.is_available
                ? 'https://schema.org/InStock'
                : 'https://schema.org/OutOfStock',
            },
          })),
      })),
    };
  }

  // 2. BreadcrumbList Node
  const breadcrumbNode = {
    '@type': 'BreadcrumbList',
    '@id': `${url}#breadcrumbs`,
    'itemListElement': [
      {
        '@type': 'ListItem',
        'position': 1,
        'name': 'Home',
        'item': 'https://menumaps.in/',
      },
      {
        '@type': 'ListItem',
        'position': 2,
        'name': 'Restaurants',
        'item': 'https://menumaps.in/restaurants',
      },
      {
        '@type': 'ListItem',
        'position': 3,
        'name': locality,
        'item': `https://menumaps.in/restaurants?search=${encodeURIComponent(locality)}`,
      },
      {
        '@type': 'ListItem',
        'position': 4,
        'name': restaurantName,
        'item': url,
      },
    ],
  };

  // 3. AEO FAQPage Node (Zero-Click Answer Optimization)
  const topDishesText = menuItems.slice(0, 5).map((m: any) => m.name).join(', ') || 'signature dishes';
  const faqNode = {
    '@type': 'FAQPage',
    '@id': `${url}#faq`,
    'mainEntity': [
      {
        '@type': 'Question',
        'name': `What are the most popular must-try dishes at ${restaurantName}?`,
        'acceptedAnswer': {
          '@type': 'Answer',
          'text': `Must-order popular dishes at ${restaurantName} include ${topDishesText}. All dishes feature verified menu prices on Menu Maps.`,
        },
      },
      {
        '@type': 'Question',
        'name': `What is the average cost for two people at ${restaurantName}?`,
        'acceptedAnswer': {
          '@type': 'Answer',
          'text': costForTwo
            ? `The average cost for two people dining at ${restaurantName} is approximately ₹${costForTwo}. Prices are verified directly from physical cafe menus.`
            : `Dining at ${restaurantName} typically ranges between ₹800 to ₹1,500 for two people depending on selected dishes.`,
        },
      },
      {
        '@type': 'Question',
        'name': `Where is ${restaurantName} located and what are the opening hours?`,
        'acceptedAnswer': {
          '@type': 'Answer',
          'text': `${restaurantName} is situated at ${restaurant.address_line1 || locality}, ${restaurant.city || 'Delhi'}${metroNote}. Operating schedules vary by day; refer to the live hours schedule on this page for current timings.`,
        },
      },
      {
        '@type': 'Question',
        'name': `Can I view the real digital menu with prices for ${restaurantName}?`,
        'acceptedAnswer': {
          '@type': 'Answer',
          'text': `Yes, Menu Maps provides the complete, 100% verified digital menu for ${restaurantName} with up-to-date item-level pricing, dietary tags, and dish details.`,
        },
      },
    ],
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [restaurantNode, breadcrumbNode, faqNode],
  };
}

/**
 * Builds Schema.org for Individual Dish / Food Item (AEO & Long-tail Search Capture)
 */
export function buildDishSchema(dish: any, restaurant: any, url: string) {
  const dishName = dish.name || 'Dish';
  const restaurantName = restaurant?.name || 'Restaurant';
  const locality = restaurant?.city_area || restaurant?.city || 'Delhi NCR';
  const price = dish.price || 0;
  const deliveryEst = Math.round(price * 1.32 + 25);
  const savings = Math.max(0, deliveryEst - price);
  const isPureVeg = (dish.dietary_tags || []).some((t: string) =>
    ['Veg', 'Pure Veg', 'Vegetarian', 'Vegan', 'Jain'].includes(t)
  );

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': ['MenuItem', 'Product'],
        '@id': `${url}#dish`,
        'name': dishName,
        'description': dish.description || `${dishName} served fresh at ${restaurantName} in ${locality} at ₹${price} counter price.`,
        'image': dish.image_url ? [dish.image_url] : [],
        ...(isPureVeg ? { 'suitableForDiet': 'https://schema.org/VegetarianDiet' } : {}),
        'offers': {
          '@type': 'Offer',
          'price': price,
          'priceCurrency': 'INR',
          'availability': dish.is_available !== false
            ? 'https://schema.org/InStock'
            : 'https://schema.org/OutOfStock',
          'seller': {
            '@type': 'Restaurant',
            'name': restaurantName,
            ...(restaurant?.slug ? { 'url': `https://menumaps.in/restaurant/${restaurant.slug}` } : {}),
          },
        },
      },
      {
        '@type': 'FAQPage',
        '@id': `${url}#faq`,
        'mainEntity': [
          {
            '@type': 'Question',
            'name': `What is the price of ${dishName} at ${restaurantName}?`,
            'acceptedAnswer': {
              '@type': 'Answer',
              'text': `${dishName} at ${restaurantName} (${locality}) costs ₹${price} directly at the counter — saving approximately ₹${savings} compared to delivery app markups.`,
            },
          },
          {
            '@type': 'Question',
            'name': `Is ${dishName} at ${restaurantName} vegetarian or Jain friendly?`,
            'acceptedAnswer': {
              '@type': 'Answer',
              'text': isPureVeg
                ? `Yes, ${dishName} at ${restaurantName} is tagged vegetarian (${(dish.dietary_tags || []).join(', ')}).`
                : `Dietary tags for ${dishName}: ${(dish.dietary_tags || ['Standard Menu']).join(', ')}.`,
            },
          },
        ],
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumbs`,
        'itemListElement': [
          {
            '@type': 'ListItem',
            'position': 1,
            'name': 'Home',
            'item': 'https://menumaps.in/',
          },
          {
            '@type': 'ListItem',
            'position': 2,
            'name': restaurantName,
            'item': `https://menumaps.in/restaurant/${restaurant?.slug || ''}`,
          },
          {
            '@type': 'ListItem',
            'position': 3,
            'name': dishName,
            'item': url,
          },
        ],
      },
    ],
  };
}

/**
 * Builds keyword-rich SEO payload for a Restaurant page (shared by Runtime + SSG).
 */
export function buildRestaurantSeoMeta(restaurant: any, menuItems: any[] = []) {
  const area = restaurant.city_area || restaurant.city || 'Delhi NCR';
  const cost = restaurant.average_cost_for_two || restaurant.avg_cost_for_two || 450;
  const metro = restaurant.metro_station ? ` near ${restaurant.metro_station}` : '';
  const topDishes = menuItems.slice(0, 3).map((m: any) => `${m.name} (₹${m.price})`).join(', ');
  const dishSnippet = topDishes ? ` Top items: ${topDishes}.` : '';

  return {
    title: `${restaurant.name} Menu with Price (${area}) – 2026 Dine-In Card & Timings | Menu Maps`,
    description: `${restaurant.name} ${area} full menu with verified counter prices (₹${cost} for two)${metro}.${dishSnippet} Check walk-in hours & order direct via WhatsApp at 0% markup.`,
    keywords: [
      `${restaurant.name} menu with price`,
      `${restaurant.name} ${area} full menu card`,
      `${restaurant.name} dine in menu and timings`,
      `${restaurant.name} bestseller dishes`,
      `restaurants in ${area}`,
    ],
  };
}

/**
 * Builds keyword-rich SEO payload for a Dish page (shared by Runtime + SSG).
 */
export function buildDishSeoMeta(dish: any, restaurant: any) {
  const restName = restaurant?.name || 'Delhi Cafe';
  const area = restaurant?.city_area || restaurant?.city || 'Delhi NCR';
  const price = dish.price || 0;
  const deliveryEst = Math.round(price * 1.32 + 25);
  const savings = Math.max(0, deliveryEst - price);

  return {
    title: `${dish.name} Price in ${restName} (₹${price}) – Counter Menu & ${area} Rates | Menu Maps`,
    description: `${dish.name} price at ${restName}, ${area} is ₹${price} in-store (save ~₹${savings} vs delivery apps). View verified ingredients, dietary tags & full cafe menu on Menu Maps.`,
    keywords: [
      `${dish.name} price in ${restName}`,
      `${dish.name} in ${area}`,
      `${restName} bestseller dishes and prices`,
      `${restName} menu card`,
    ],
  };
}

/**
 * Builds Schema.org @graph for Programmatic Discovery Hubs (/explore/*, /near-metro/*, /best/*).
 */
export function buildHubSchema(hub: {
  canonicalUrl: string;
  h1: string;
  metaDescription: string;
  restaurants: any[];
  dishes: Array<{ dish: any; restaurant: any }>;
  faqs: Array<{ q: string; a: string }>;
  breadcrumbs: Array<{ name: string; url: string }>;
}) {
  const listItems =
    hub.restaurants.length > 0
      ? hub.restaurants.slice(0, 20).map((r, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: r.name,
          url: `https://menumaps.in/restaurant/${r.slug}`,
        }))
      : hub.dishes.slice(0, 20).map((d, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: `${d.dish.name} at ${d.restaurant.name} (₹${d.dish.price})`,
          url: d.dish.slug
            ? `https://menumaps.in/food/${d.dish.slug}`
            : `https://menumaps.in/restaurant/${d.restaurant.slug}`,
        }));

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${hub.canonicalUrl}#collection`,
        name: hub.h1,
        description: hub.metaDescription,
        url: hub.canonicalUrl,
        publisher: {
          '@type': 'Organization',
          name: 'Menu Maps',
          url: 'https://menumaps.in',
          logo: 'https://menumaps.in/logo.jpg',
        },
      },
      {
        '@type': 'ItemList',
        '@id': `${hub.canonicalUrl}#items`,
        name: hub.h1,
        numberOfItems: listItems.length,
        itemListElement: listItems,
      },
      {
        '@type': 'FAQPage',
        '@id': `${hub.canonicalUrl}#faq`,
        mainEntity: hub.faqs.map((fq) => ({
          '@type': 'Question',
          name: fq.q,
          acceptedAnswer: { '@type': 'Answer', text: fq.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${hub.canonicalUrl}#breadcrumbs`,
        itemListElement: hub.breadcrumbs.map((b, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: b.name,
          item: b.url,
        })),
      },
    ],
  };
}

/**
 * Builds Schema.org @graph for future Blog Articles (/blog/:slug).
 */
export function buildBlogArticleSchema(article: {
  slug: string;
  title: string;
  metaDescription: string;
  heroImage: string;
  publishedDate: string;
  updatedDate: string;
  faqs?: Array<{ q: string; a: string }>;
}) {
  const url = `https://menumaps.in/blog/${article.slug}`;
  const graph: any[] = [
    {
      '@type': 'Article',
      '@id': `${url}#article`,
      headline: article.title,
      description: article.metaDescription,
      image: article.heroImage ? [article.heroImage] : ['https://menumaps.in/logo.jpg'],
      datePublished: article.publishedDate,
      dateModified: article.updatedDate,
      author: {
        '@type': 'Organization',
        name: 'Menu Maps Editorial Team',
        url: 'https://menumaps.in/about',
      },
      publisher: {
        '@type': 'Organization',
        name: 'Menu Maps',
        url: 'https://menumaps.in',
        logo: 'https://menumaps.in/logo.jpg',
      },
      mainEntityOfPage: url,
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumbs`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://menumaps.in/' },
        { '@type': 'ListItem', position: 2, name: 'Blog', item: 'https://menumaps.in/blog' },
        { '@type': 'ListItem', position: 3, name: article.title, item: url },
      ],
    },
  ];

  if (article.faqs && article.faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: article.faqs.map((fq) => ({
        '@type': 'Question',
        name: fq.q,
        acceptedAnswer: { '@type': 'Answer', text: fq.a },
      })),
    });
  }

  return { '@context': 'https://schema.org', '@graph': graph };
}
