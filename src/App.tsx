/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { ToastProvider, useToast } from './components/Toast';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DiscoveryProvider } from './context/DiscoveryContext';
import { LocationProvider } from './context/LocationContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Home } from './pages/Home';
import { lazyWithRetry } from './lib/lazyWithRetry';

// Lazy-loaded routes with auto-retry and smooth deployment self-healing
const Search = lazyWithRetry(() => import('./pages/Search'), 'Search', 'Search');
const RestaurantsList = lazyWithRetry(() => import('./pages/RestaurantsList'), 'RestaurantsList', 'RestaurantsList');
const RestaurantDetail = lazyWithRetry(() => import('./pages/RestaurantDetail'), 'RestaurantDetail', 'RestaurantDetail');
const FoodDetail = lazyWithRetry(() => import('./pages/FoodDetail'), 'FoodDetail', 'FoodDetail');
const DishRadar = lazyWithRetry(() => import('./pages/DishRadar'), 'DishRadar', 'DishRadar');
const StaticPage = lazyWithRetry(() => import('./pages/StaticPages'), 'StaticPage', 'StaticPage');
const AdminPanel = lazyWithRetry(() => import('./pages/AdminPanel'), 'AdminPanel', 'AdminPanel');
const OwnerLogin = lazyWithRetry(() => import('./pages/OwnerLogin'), 'OwnerLogin', 'OwnerLogin');
const OwnerDashboard = lazyWithRetry(() => import('./pages/OwnerDashboard'), 'OwnerDashboard', 'OwnerDashboard');
const ListCafe = lazyWithRetry(() => import('./pages/ListCafe'), 'ListCafe', 'ListCafe');
const ClaimVerify = lazyWithRetry(() => import('./pages/ClaimVerify'), 'ClaimVerify', 'ClaimVerify');
const NotFound = lazyWithRetry(() => import('./pages/NotFound'), 'NotFound', 'NotFound');
const FoodGuidesHub = lazyWithRetry(() => import('./pages/FoodGuidesHub'), 'FoodGuidesHub', 'FoodGuidesHub');
const GuideDetail = lazyWithRetry(() => import('./pages/GuideDetail'), 'GuideDetail', 'GuideDetail');
const MapDiscovery = lazyWithRetry(() => import('./pages/MapDiscovery'), 'MapDiscovery', 'MapDiscovery');
const ProgrammaticHubPage = lazyWithRetry(() => import('./pages/ProgrammaticHubPage'), 'ProgrammaticHubPage', 'ProgrammaticHubPage');
const BlogHub = lazyWithRetry(() => import('./pages/BlogHub'), 'BlogHub', 'BlogHub');
const BlogPostDetail = lazyWithRetry(() => import('./pages/BlogPostDetail'), 'BlogPostDetail', 'BlogPostDetail');

import { ADMIN_EMAIL, getCurrentAdminSession } from './lib/supabase';

// Local stub for platform analytics
const Analytics = () => null;

function AppContent() {
  const { showToast } = useToast();
  const [currentPath, setCurrentPath] = useState<string>(() => {
    return window.location.pathname || '/';
  });
  const [searchParams, setSearchParams] = useState<URLSearchParams>(() => {
    return new URLSearchParams(window.location.search);
  });


  // Client-side router navigation
  const navigate = (pathWithQuery: string) => {
    const url = new URL(pathWithQuery, window.location.origin);
    window.history.pushState({}, '', pathWithQuery);
    setCurrentPath(url.pathname);
    setSearchParams(new URLSearchParams(url.search));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
      setSearchParams(new URLSearchParams(window.location.search));
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Strict Admin route guard check
  useEffect(() => {
    if (currentPath === '/admin-secure-panel2010') {
      const session = getCurrentAdminSession();
      // If session exists but email is not xyzapplywork@gmail.com, force kick
      if (session && session.email !== ADMIN_EMAIL) {
        showToast('Unauthorized: Restricted administrator access only.', 'error');
        navigate('/');
      }
    }
  }, [currentPath]);

  // Route Dispatcher with normalized path matching (handles trailing slashes & case-insensitivity)
  const renderRoute = () => {
    const normPath = (currentPath.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/').toLowerCase();

    // 1. Admin panel
    if (normPath === '/admin-secure-panel2010') {
      return <AdminPanel navigate={navigate} />;
    }

    // 1b. Restaurant Owner Portal & Login
    if (normPath === '/owner/login') {
      return <OwnerLogin navigate={navigate} />;
    }
    if (normPath === '/owner/dashboard') {
      return <OwnerDashboard navigate={navigate} />;
    }
    if (normPath === '/list-cafe' || normPath === '/create-cafe') {
      return <ListCafe navigate={navigate} />;
    }

    // 2. Home
    if (normPath === '/' || normPath === '') {
      return <Home navigate={navigate} />;
    }

    // 3. Search
    if (normPath === '/search') {
      return (
        <Search
          navigate={navigate}
          initialQuery={searchParams.get('q') || ''}
          initialCuisine={searchParams.get('cuisine') || ''}
          initialTab={searchParams.get('tab') as any}
        />
      );
    }

    // 4. Restaurants Directory & Unified Explore
    if (normPath === '/restaurants') {
      return <RestaurantsList navigate={navigate} initialMode="explore" />;
    }

    // 5. Restaurant Detail: /restaurant/[slug] (Full backward compatibility for all previously shared links)
    if (normPath.startsWith('/restaurant/')) {
      const slug = normPath.slice('/restaurant/'.length).split('/')[0].trim();
      if (slug) {
        return <RestaurantDetail key={slug} slug={slug} navigate={navigate} />;
      }
    }

    // 6. Food Detail: /food/[itemSlug] or /dish/[itemSlug]
    if (normPath.startsWith('/food/')) {
      const slug = normPath.slice('/food/'.length).split('/')[0].trim();
      return <FoodDetail key={slug} slug={slug} navigate={navigate} />;
    }
    if (normPath.startsWith('/dish/')) {
      const slug = normPath.slice('/dish/'.length).split('/')[0].trim();
      return <FoodDetail key={slug} slug={slug} navigate={navigate} />;
    }

    // 6.1. Dish Intelligence & Craving Radar Hub
    if (
      normPath === '/dishes' ||
      normPath === '/dish-radar' ||
      normPath === '/cravings' ||
      normPath.startsWith('/dishes/') ||
      normPath.startsWith('/dish-radar/') ||
      normPath.startsWith('/cravings/')
    ) {
      return <DishRadar navigate={navigate} />;
    }

    // 7. Legacy Iconic Area URL Fallback (render explore cleanly without render-time navigate side-effect)
    if (
      normPath === '/iconic-area' ||
      normPath === '/iconic-areas' ||
      normPath === '/collections' ||
      normPath.startsWith('/iconic-area/') ||
      normPath.startsWith('/iconic-areas/') ||
      normPath.startsWith('/collection/')
    ) {
      return <RestaurantsList navigate={navigate} initialMode="explore" />;
    }

    // 9. Interactive Map & Prompt Chat Discovery
    if (normPath === '/map' || normPath === '/ask-map') {
      return (
        <MapDiscovery
          navigate={navigate}
          initialQuery={searchParams.get('q') || ''}
        />
      );
    }

    // 9b. Nearby (Unified with Explore Discovery)
    if (normPath === '/nearby') {
      return <RestaurantsList navigate={navigate} initialMode="near_me" />;
    }

    // 10. Bookmarks / Saved -> seamlessly opens Search with Saved tab active
    if (normPath === '/bookmarks') {
      return <Search navigate={navigate} initialTab="saved" />;
    }

    // 11. Static Pages
    if (normPath === '/about') {
      return <StaticPage type="about" navigate={navigate} />;
    }
    if (normPath === '/contact') {
      return <StaticPage type="contact" navigate={navigate} />;
    }
    if (normPath === '/terms') {
      return <StaticPage type="terms" navigate={navigate} />;
    }
    if (normPath === '/privacy') {
      return <StaticPage type="privacy" navigate={navigate} />;
    }

    // 11.5. Exclusive Cafe Ownership Activation Route: /claim-verify
    if (normPath === '/claim-verify') {
      return <ClaimVerify navigate={navigate} searchParams={searchParams} />;
    }

    // 11.6. High-Intent Food Decision Guides (/guides and /guides/:slug)
    if (normPath === '/guides' || normPath === '/food-guides') {
      return <FoodGuidesHub navigate={navigate} />;
    }
    if (normPath.startsWith('/guides/')) {
      const slug = normPath.slice('/guides/'.length).split('/')[0].trim();
      return <GuideDetail slug={slug} navigate={navigate} />;
    }
    if (normPath.startsWith('/food-guides/')) {
      const slug = normPath.slice('/food-guides/'.length).split('/')[0].trim();
      return <GuideDetail slug={slug} navigate={navigate} />;
    }

    // 11.7. Programmatic SEO Hubs (/explore/*, /near-metro/*, /best/*)
    if (
      normPath.startsWith('/explore/') ||
      normPath.startsWith('/near-metro/') ||
      normPath.startsWith('/best/')
    ) {
      return <ProgrammaticHubPage key={normPath} pathname={normPath} navigate={navigate} />;
    }

    // 11.8. Future-Ready Blog Engine (/blog and /blog/:slug)
    if (normPath === '/blog') {
      return <BlogHub navigate={navigate} />;
    }
    if (normPath.startsWith('/blog/')) {
      const blogSlug = normPath.slice('/blog/'.length).split('/')[0].trim();
      return <BlogPostDetail key={blogSlug} slug={blogSlug} navigate={navigate} />;
    }

    // 12. Direct Clean Restaurant Slug Route: /:slug (e.g. /the-pizza-family)
    const directSlug = normPath.replace(/^\/+/, '').split('/')[0].trim();
    const RESERVED_ROUTES = new Set([
      'admin-secure-panel2010', 'owner', 'list-cafe', 'create-cafe', 'search',
      'restaurants', 'restaurant', 'food', 'dish', 'dishes', 'dish-radar', 'cravings', 'map', 'ask-map', 'nearby', 'bookmarks', 'about', 'contact',
      'terms', 'privacy', 'claim-verify', 'guides', 'food-guides', 'explore', 'near-metro', 'best', 'blog', 'api', 'assets', 'favicon.ico',
      'manifest.json', 'robots.txt', 'sitemap.xml', 'index.html'
    ]);

    if (directSlug && !RESERVED_ROUTES.has(directSlug)) {
      return <RestaurantDetail key={directSlug} slug={directSlug} navigate={navigate} />;
    }

    // Fallback: 404
    return <NotFound navigate={navigate} />;
  };

  const normAppPath = (currentPath.split('?')[0].replace(/\/+$/, '') || '/').toLowerCase();
  const isAdminPage = normAppPath === '/admin-secure-panel2010';
  const isMapPage = normAppPath === '/map' || normAppPath === '/ask-map';

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-[#1C1917]">
      {!isAdminPage && (
        <Navbar
          currentPath={currentPath}
          navigate={navigate}
        />
      )}
      
      <main className={`flex-1 ${isMapPage ? 'pb-[66px] md:pb-0' : 'pb-32 md:pb-0'}`}>
        <React.Suspense
          fallback={
            <div className="min-h-[50vh] flex items-center justify-center">
              <div className="w-8 h-8 rounded-full border-2 border-[#FF5A36] border-t-transparent animate-spin" />
            </div>
          }
        >
          {renderRoute()}
        </React.Suspense>
      </main>

      {!isAdminPage && !isMapPage && <Footer navigate={navigate} />}
      {!isAdminPage && <MobileBottomNav currentPath={currentPath} navigate={navigate} />}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <LocationProvider>
          <DiscoveryProvider>
            <AppContent />
            <Analytics />
          </DiscoveryProvider>
        </LocationProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
