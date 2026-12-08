import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSearch,
  Globe,
  Layers,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { MenuItem, Restaurant } from '../../types/database';
import {
  INDEXNOW_KEY,
  runFullSeoAudit,
  submitUrlsToIndexNow,
} from '../../lib/seo/seoHealthEngine';
import { BLOG_CONTENT_PILLARS, BLOG_POSTS } from '../../data/blogRegistry';
import { useToast } from '../Toast';

interface SeoCommandCenterProps {
  restaurants: Restaurant[];
  menuItems: MenuItem[];
  onEditVenue: (restaurant: Restaurant) => void;
  navigate: (path: string) => void;
}

export const SeoCommandCenter: React.FC<SeoCommandCenterProps> = ({
  restaurants,
  menuItems,
  onEditVenue,
  navigate,
}) => {
  const { showToast } = useToast();
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'fixes' | 'hubs' | 'blog_tools'>('overview');
  const [pinging, setPinging] = useState(false);
  const [pingResult, setPingResult] = useState<string | null>(null);
  const [customPingUrl, setCustomPingUrl] = useState('https://menumaps.in/sitemap.xml');

  const audit = useMemo(
    () => runFullSeoAudit(restaurants, menuItems),
    [restaurants, menuItems]
  );

  const handlePingTopUrls = async () => {
    setPinging(true);
    setPingResult(null);
    const urlsToPing = [
      'https://menumaps.in/',
      'https://menumaps.in/restaurants',
      'https://menumaps.in/dishes',
      'https://menumaps.in/map',
      'https://menumaps.in/guides',
      ...audit.sampleQualifiedHubs.slice(0, 20).map((h) => h.canonicalUrl),
      ...restaurants.slice(0, 25).map((r) => `https://menumaps.in/restaurant/${r.slug}`),
    ];

    const res = await submitUrlsToIndexNow(urlsToPing);
    setPingResult(res.message);
    showToast(res.message, res.ok ? 'success' : 'info');
    setPinging(false);
  };

  const handleCopyCurlIndexNow = () => {
    const urls = [
      customPingUrl.trim() || 'https://menumaps.in/',
      ...audit.sampleQualifiedHubs.slice(0, 10).map((h) => h.canonicalUrl),
    ];
    const cmd = `curl -X POST https://api.indexnow.org/indexnow -H "Content-Type: application/json; charset=utf-8" -d '${JSON.stringify({
      host: 'menumaps.in',
      key: INDEXNOW_KEY,
      keyLocation: `https://menumaps.in/${INDEXNOW_KEY}.txt`,
      urlList: urls,
    })}'`;
    navigator.clipboard?.writeText(cmd);
    showToast('Copied IndexNow curl command to clipboard!', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Header Summary Banner */}
      <div className="bg-gradient-to-br from-[#1C1917] via-stone-900 to-black text-white rounded-3xl p-6 sm:p-8 border border-stone-800 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Menu Maps Programmatic SEO, AEO &amp; GEO Engine</span>
            </div>
            <h2 className="font-heading text-2xl sm:text-3xl font-black tracking-tight">
              SEO Command Center &amp; Opportunity Auditor
            </h2>
            <p className="text-xs sm:text-sm text-stone-300 max-w-2xl">
              Live page-by-page diagnostics across {audit.totals.restaurants} cafes, {audit.totals.dishes} dishes, and {audit.totals.qualifiedHubs} quality-gated landing hubs — showing exactly where to enrich data to unlock higher Google rankings.
            </p>
          </div>

          {/* Live Score Ring / Badge */}
          <div className="bg-white/10 border border-white/15 rounded-2xl p-5 flex items-center gap-4 shrink-0">
            <div className="text-center">
              <div className="text-4xl font-black text-emerald-400">{audit.overallScore}</div>
              <div className="text-[10px] uppercase tracking-wider text-stone-300 font-bold">
                / 100 SEO Score
              </div>
            </div>
            <div className="h-12 w-px bg-white/15" />
            <div className="text-xs space-y-1">
              <div className="font-bold text-white">
                {audit.totals.qualifiedHubs} Active Hubs
              </div>
              <div className="text-amber-300 font-semibold">
                {audit.totals.nearUnlockHubs} Near-Unlock Hubs
              </div>
              <div className="text-emerald-300 font-semibold">
                {audit.totals.cannibalizationConflicts} Title Conflicts
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'overview', label: 'Scorecard & Breakdown', icon: Activity },
          { id: 'fixes', label: `Where We Need More SEO (${audit.lowestScoringVenues.length})`, icon: AlertTriangle },
          { id: 'hubs', label: `Unlockable Keyword Hubs (${audit.totals.nearUnlockHubs})`, icon: Layers },
          { id: 'blog_tools', label: 'Blog Engine & IndexNow Tools', icon: Globe },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id as any)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer ${
                active
                  ? 'bg-[#FF5A36] text-white shadow-sm'
                  : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. OVERVIEW TAB */}
      {activeSubTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'Meta & Copy Density', val: audit.breakdown.metaAndCopyScore },
              { label: 'Typed HTML Menu Depth', val: audit.breakdown.menuHtmlDensityScore },
              { label: 'Local & Metro Tags', val: audit.breakdown.localTransitTagsScore },
              { label: 'Image & Alt Readiness', val: audit.breakdown.mediaAndAltScore },
              { label: 'Programmatic Hub Coverage', val: audit.breakdown.programmaticHubScore },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2">
                <div className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                  {kpi.label}
                </div>
                <div className="text-2xl font-black text-slate-900">{kpi.val}%</div>
                <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      kpi.val >= 80 ? 'bg-emerald-500' : kpi.val >= 55 ? 'bg-amber-500' : 'bg-rose-500'
                    }`}
                    style={{ width: `${Math.min(100, kpi.val)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Programmatic Hub Layer Breakdown */}
            <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4">
              <h3 className="font-heading font-bold text-lg text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-[#FF5A36]" />
                <span>Qualified Pre-Rendered Hub Pages (Quality-Gated ≥ 3)</span>
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200">
                  <div className="text-stone-500 font-semibold">Area Hubs (/explore/:area)</div>
                  <div className="text-xl font-black text-slate-900 mt-1">
                    {audit.hubCountsByKind.area || 0}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200">
                  <div className="text-stone-500 font-semibold">Intent Hubs (Wi-Fi / Veg / Budget)</div>
                  <div className="text-xl font-black text-slate-900 mt-1">
                    {audit.hubCountsByKind.area_filter || 0}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200">
                  <div className="text-stone-500 font-semibold">Metro Hubs (/near-metro/:st)</div>
                  <div className="text-xl font-black text-slate-900 mt-1">
                    {audit.hubCountsByKind.metro || 0}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200">
                  <div className="text-stone-500 font-semibold">Dish Hubs (/best/:dish/in-:area)</div>
                  <div className="text-xl font-black text-slate-900 mt-1">
                    {(audit.hubCountsByKind.dish_city || 0) + (audit.hubCountsByKind.dish_area || 0)}
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <div className="text-xs font-bold text-stone-500 mb-2">Sample Live Qualified URLs</div>
                <div className="flex flex-wrap gap-1.5">
                  {audit.sampleQualifiedHubs.slice(0, 8).map((hub) => (
                    <a
                      key={hub.path}
                      href={hub.path}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(hub.path);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100"
                    >
                      {hub.path}
                    </a>
                  ))}
                </div>
              </div>
            </div>

            {/* Dish SEO Quality Summary */}
            <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4">
              <h3 className="font-heading font-bold text-lg text-slate-900 flex items-center gap-2">
                <FileSearch className="w-5 h-5 text-[#0F766E]" />
                <span>Food &amp; Dish Pages Readiness ({audit.dishSummary.score}/100)</span>
              </h3>
              <div className="space-y-3 text-xs">
                <div className="flex justify-between items-center p-3 rounded-xl bg-stone-50">
                  <span className="font-semibold text-stone-600">Total Indexed Food Pages</span>
                  <span className="font-black text-slate-900">{audit.dishSummary.totalDishes}</span>
                </div>
                <div className="flex justify-between items-center p-3 rounded-xl bg-stone-50">
                  <span className="font-semibold text-stone-600">Dishes With Descriptive Copy</span>
                  <span className="font-black text-emerald-700">{audit.dishSummary.withDescription}</span>
                </div>
                <div className="flex justify-between items-center p-3 rounded-xl bg-stone-50">
                  <span className="font-semibold text-stone-600">Dishes Tagged Dietary (Veg/Jain/Protein)</span>
                  <span className="font-black text-emerald-700">{audit.dishSummary.withDietaryTags}</span>
                </div>
                <div className="flex justify-between items-center p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <span className="font-semibold text-amber-900">Dishes Missing Rich Description</span>
                  <span className="font-black text-amber-800">{audit.dishSummary.missingDescriptionCount}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. WHERE WE NEED MORE SEO TAB */}
      {activeSubTab === 'fixes' && (
        <div className="bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-xs">
          <div className="p-6 border-b border-stone-200">
            <h3 className="font-heading font-bold text-lg text-slate-900">
              Priority Venue SEO Fixes (Lowest Scoring Profiles First)
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              Click "Edit Venue" on any row to add missing metro station tags, Wi-Fi/rooftop amenities, richer descriptions, or typed menu items.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 font-bold uppercase text-[10px]">
                <tr>
                  <th className="px-5 py-3">Venue</th>
                  <th className="px-5 py-3">SEO Score</th>
                  <th className="px-5 py-3">Dishes</th>
                  <th className="px-5 py-3">Top SEO Improvement Needed</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {audit.lowestScoringVenues.map((v) => {
                  const fullRest = restaurants.find((r) => r.id === v.restaurantId);
                  return (
                    <tr key={v.restaurantId} className="hover:bg-stone-50">
                      <td className="px-5 py-3.5">
                        <div className="font-bold text-slate-900">{v.name}</div>
                        <div className="text-[11px] text-stone-400">{v.area} · /restaurant/{v.slug}</div>
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`px-2.5 py-1 rounded-full font-black ${
                            v.score >= 80
                              ? 'bg-emerald-100 text-emerald-800'
                              : v.score >= 60
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {v.score}/100
                        </span>
                      </td>
                      <td className="px-5 py-3.5 font-bold text-slate-700">{v.dishCount}</td>
                      <td className="px-5 py-3.5 text-stone-600 max-w-md">{v.quickWin}</td>
                      <td className="px-5 py-3.5 text-right space-x-2">
                        {fullRest && (
                          <button
                            type="button"
                            onClick={() => onEditVenue(fullRest)}
                            className="px-3 py-1.5 rounded-xl bg-[#FF5A36] hover:bg-[#D8350F] text-white font-bold text-[11px] cursor-pointer"
                          >
                            Edit Venue
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. UNLOCKABLE KEYWORD HUBS TAB */}
      {activeSubTab === 'hubs' && (
        <div className="bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-xs">
          <div className="p-6 border-b border-stone-200">
            <h3 className="font-heading font-bold text-lg text-slate-900">
              Near-Unlock Programmatic Hubs (Add 1–2 Tagged Cafes to Rank)
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              Menu Maps protects you from thin doorway penalties by indexing a hub only when ≥ 3 verified cafes match. These neighborhoods already have 1–2 matches and just need 1–2 more!
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 font-bold uppercase text-[10px]">
                <tr>
                  <th className="px-5 py-3">Target Hub &amp; URL</th>
                  <th className="px-5 py-3">Matches</th>
                  <th className="px-5 py-3">How to Unlock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {audit.opportunities.map((opp) => (
                  <tr key={opp.path} className="hover:bg-stone-50">
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-slate-900">{opp.label}</div>
                      <div className="text-[11px] text-[#0F766E] font-mono">{opp.path}</div>
                    </td>
                    <td className="px-5 py-3.5 font-bold text-amber-700">
                      {opp.currentCount} / 3
                    </td>
                    <td className="px-5 py-3.5 text-stone-600">{opp.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. BLOG ENGINE & INDEXNOW TOOLS TAB */}
      {activeSubTab === 'blog_tools' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* IndexNow Pinger */}
          <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4">
            <h3 className="font-heading font-bold text-lg text-slate-900 flex items-center gap-2">
              <Send className="w-4 h-4 text-[#FF5A36]" />
              <span>Instant IndexNow Pinger</span>
            </h3>
            <p className="text-xs text-stone-600">
              Key verified at <code className="bg-stone-100 px-1.5 py-0.5 rounded">/{INDEXNOW_KEY}.txt</code>. Submit updated venues &amp; programmatic hubs immediately to Bing / Yandex / IndexNow.
            </p>

            <input
              type="url"
              value={customPingUrl}
              onChange={(e) => setCustomPingUrl(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-xs"
              placeholder="https://menumaps.in/..."
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pinging}
                onClick={handlePingTopUrls}
                className="px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-bold cursor-pointer"
              >
                {pinging ? 'Pinging IndexNow…' : 'Ping Top 50 URLs to IndexNow'}
              </button>
              <button
                type="button"
                onClick={handleCopyCurlIndexNow}
                className="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy CLI Curl Command</span>
              </button>
            </div>

            {pingResult && (
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-700">
                {pingResult}
              </div>
            )}

            <div className="pt-3 border-t border-stone-100 flex flex-wrap gap-3 text-xs font-bold">
              <a
                href="https://search.google.com/test/rich-results"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#FF5A36] hover:underline inline-flex items-center gap-1"
              >
                <span>Google Rich Results Test</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="/sitemap.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0F766E] hover:underline inline-flex items-center gap-1"
              >
                <span>Inspect Live Sitemap Index</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Blog Pillar Blueprint */}
          <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading font-bold text-lg text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
                <span>Blog Engine Blueprint ({BLOG_POSTS.length} Published)</span>
              </h3>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                SSG &amp; Schema Ready
              </span>
            </div>
            <p className="text-xs text-stone-600">
              Currently set to <code className="bg-stone-100 px-1 rounded">noindex</code> while empty. As soon as you add articles to <code className="bg-stone-100 px-1 rounded">src/data/blogRegistry.ts</code>, they auto-render with live counter cards &amp; enter <code className="bg-stone-100 px-1 rounded">sitemap-blog.xml</code>:
            </p>
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {BLOG_CONTENT_PILLARS.map((item) => (
                <div key={item.pillar} className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs flex justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{item.pillar}</div>
                    <div className="text-stone-500 text-[11px]">{item.formula}</div>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
