import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Train,
  Upload,
} from 'lucide-react';
import { Restaurant } from '../../types/database';
import { DELHI_LOCATIONS, DELHI_ZONES, DelhiLocation } from '../../lib/delhiLocationsData';
import { restaurantMatchesArea } from '../../lib/seo/programmaticHubs';
import { api } from '../../lib/supabase';
import { useToast } from '../Toast';

interface DelhiExpansionCenterProps {
  restaurants: Restaurant[];
  onDataImported: () => void;
  onEditVenue: (rest: Restaurant) => void;
}

interface AreaCoverageRow {
  location: DelhiLocation;
  matchedRestaurants: Restaurant[];
  count: number;
  withMapProfileCount: number;
  status: 'left' | 'low' | 'covered';
}

const CSV_HEADER_COLUMNS =
  'name,short_description,cuisine_types,meal_types,average_cost_for_two,address_line1,landmark,city_area,pincode,latitude,longitude,phone,whatsapp_number,google_maps_url,google_maps_place_id,metro_station,metro_gate,wifi_available,plug_points_available,dietary_options,facilities,social_instagram,open_time,close_time,rating_avg,signature_dishes';

export const DelhiExpansionCenter: React.FC<DelhiExpansionCenterProps> = ({
  restaurants,
  onDataImported,
  onEditVenue,
}) => {
  const { showToast } = useToast();

  // Coverage Filter State
  const [statusFilter, setStatusFilter] = useState<'all' | 'left' | 'low' | 'covered'>('left');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [areaSearch, setAreaSearch] = useState('');
  const [coveredThreshold, setCoveredThreshold] = useState<number>(5);
  const [expandedAreaId, setExpandedAreaId] = useState<string | null>(null);

  // Selected Area(s) & Editable Prompt Controls
  const [selectedAreaIds, setSelectedAreaIds] = useState<string[]>([]);
  const [totalCafesPrompt, setTotalCafesPrompt] = useState<number>(20);
  const [dishesPerCafePrompt, setDishesPerCafePrompt] = useState<number>(4);
  const [venueFocusPrompt, setVenueFocusPrompt] = useState<string>(
    'Popular Cafes, Student Hangouts, Family Restaurants & Iconic Street Food Spots'
  );
  const [budgetNotePrompt, setBudgetNotePrompt] = useState<string>('Mix of ₹250 to ₹1,200 for two');
  const [requireGoogleMapsProfile, setRequireGoogleMapsProfile] = useState<boolean>(true);
  const [excludeAlreadyAdded, setExcludeAlreadyAdded] = useState<boolean>(true);
  const [customInstructions, setCustomInstructions] = useState<string>(
    'Verify active walk-in counter menu prices (INR). Prioritize places within 1.5 km of the metro station.'
  );
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  // Built-In CSV Import State
  const [importTargetAreaId, setImportTargetAreaId] = useState<string>(DELHI_LOCATIONS[0].id);
  const [csvImportText, setCsvImportText] = useState('');
  const [importingCsv, setImportingCsv] = useState(false);

  // Compute live coverage across all 85+ Delhi NCR areas
  const coverageRows: AreaCoverageRow[] = useMemo(() => {
    return DELHI_LOCATIONS.map((loc) => {
      const matched = restaurants.filter((r) => restaurantMatchesArea(r, loc));
      const withMapProfileCount = matched.filter(
        (r) => r.google_maps_url && /^https?:\/\//i.test(r.google_maps_url.trim())
      ).length;
      const status: 'left' | 'low' | 'covered' =
        matched.length === 0
          ? 'left'
          : matched.length < coveredThreshold
          ? 'low'
          : 'covered';
      return {
        location: loc,
        matchedRestaurants: matched,
        count: matched.length,
        withMapProfileCount,
        status,
      };
    });
  }, [restaurants, coveredThreshold]);

  const summary = useMemo(() => {
    const total = coverageRows.length;
    const leftCount = coverageRows.filter((r) => r.status === 'left').length;
    const lowCount = coverageRows.filter((r) => r.status === 'low').length;
    const coveredCount = coverageRows.filter((r) => r.status === 'covered').length;
    const totalWithMaps = restaurants.filter(
      (r) => r.google_maps_url && /^https?:\/\//i.test(r.google_maps_url.trim())
    ).length;
    return {
      total,
      leftCount,
      lowCount,
      coveredCount,
      totalWithMaps,
      coveragePct: total > 0 ? Math.round(((coveredCount + lowCount) / total) * 100) : 0,
    };
  }, [coverageRows, restaurants]);

  // Auto-select first uncovered area if none chosen yet
  const activeAreasForPrompt = useMemo(() => {
    if (selectedAreaIds.length > 0) {
      return coverageRows.filter((r) => selectedAreaIds.includes(r.location.id));
    }
    const firstLeft = coverageRows.find((r) => r.status === 'left') || coverageRows[0];
    return firstLeft ? [firstLeft] : [];
  }, [selectedAreaIds, coverageRows]);

  const filteredRows = useMemo(() => {
    const q = areaSearch.trim().toLowerCase();
    return coverageRows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (zoneFilter !== 'all' && row.location.zoneKey !== zoneFilter) return false;
      if (q) {
        const hay = `${row.location.name} ${row.location.shortName} ${row.location.metroStation} ${row.location.pincode || ''} ${row.location.zone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [coverageRows, statusFilter, zoneFilter, areaSearch]);

  // Build prompt for selected area(s)
  const buildCsvPrompt = (areas: AreaCoverageRow[]): string => {
    const targetList = areas.length > 0 ? areas : activeAreasForPrompt;
    const perAreaCount = Math.max(1, totalCafesPrompt);
    const totalTarget = perAreaCount * targetList.length;

    const areaSpecBlock = targetList
      .map((row) => {
        const existingNames = row.matchedRestaurants.map((r) => r.name).slice(0, 40);
        const excludeLine =
          excludeAlreadyAdded && existingNames.length > 0
            ? `\n  - EXCLUDE ALREADY ADDED (${existingNames.length} existing): ${existingNames.join('; ')}`
            : '\n  - Currently 0 restaurants added in Menu Maps for this area.';
        return `• Area: ${row.location.name} (city_area: "${row.location.shortName}")
  - District/Zone: ${row.location.zone} | Pincode: ${row.location.pincode || '110001'}
  - Nearest Metro: ${row.location.metroStation}
  - Center GPS: ${row.location.latitude}, ${row.location.longitude}
  - Landmarks: ${(row.location.landmarks || []).join(', ') || row.location.shortName}${excludeLine}`;
      })
      .join('\n\n');

    return `You are a hyperlocal Delhi NCR restaurant & cafe data researcher for Menu Maps (menumaps.in).
Generate a clean, downloadable UTF-8 CSV file containing ${totalTarget} REAL, currently open restaurants & cafes (${perAreaCount} per target area below).

TARGET DELHI AREA(S):
${areaSpecBlock}

COLLECTION REQUIREMENTS:
- Total venues required: ${totalTarget} (${perAreaCount} per area)
- Venue Focus & Mix: ${venueFocusPrompt}
- Price Range Mix: ${budgetNotePrompt}
- Signature Dishes per restaurant: At least ${dishesPerCafePrompt} authentic dishes with real dine-in counter INR prices formatted inside "signature_dishes" as: Dish Name:Price; Dish Name:Price (example: "Cold Coffee:140; Veg Steamed Momos:110; Paneer Tikka:240; Tandoori Chai:50")
${requireGoogleMapsProfile ? '- Google Maps Profile REQUIRED: Include the exact real Google Maps listing URL in "google_maps_url" (e.g. https://www.google.com/maps/place/... or https://maps.app.goo.gl/...) and accurate latitude & longitude for EVERY row. Do NOT invent fake URLs.' : ''}
- Wrap any text field containing commas inside double quotes (standard RFC-4180 CSV).
- Use semicolons (;) inside multi-value fields like cuisine_types, meal_types, dietary_options, facilities, and signature_dishes.
${customInstructions.trim() ? `- Extra Instructions: ${customInstructions.trim()}` : ''}

EXACT CSV COLUMN HEADER (keep exact spelling & order):
${CSV_HEADER_COLUMNS}

FIELD FORMAT RULES:
- wifi_available / plug_points_available: true or false
- dietary_options: Pure Veg; Jain Friendly; Halal; Vegan Options (semicolon separated)
- meal_types: Breakfast; Lunch; Snacks; Dinner; Late Night
- average_cost_for_two: integer INR number only (e.g. 450)
- open_time / close_time: e.g. 11:00 AM and 11:00 PM
- rating_avg: number from 3.8 to 4.9

OUTPUT ONLY:
Return a single downloadable .csv file (or raw CSV code block starting directly with the header row above) with zero extra commentary.`;
  };

  const liveGeneratedPrompt = useMemo(
    () => buildCsvPrompt(activeAreasForPrompt),
    [
      activeAreasForPrompt,
      totalCafesPrompt,
      dishesPerCafePrompt,
      venueFocusPrompt,
      budgetNotePrompt,
      requireGoogleMapsProfile,
      excludeAlreadyAdded,
      customInstructions,
    ]
  );

  const handleCopyPromptForAreas = (areas?: AreaCoverageRow[]) => {
    const txt = areas ? buildCsvPrompt(areas) : liveGeneratedPrompt;
    navigator.clipboard?.writeText(txt);
    setCopiedPrompt(true);
    showToast(
      `Copied CSV agent prompt for ${(areas || activeAreasForPrompt).map((a) => a.location.shortName).join(', ')}!`,
      'success'
    );
    setTimeout(() => setCopiedPrompt(false), 2500);
  };

  const handleDownloadPromptTxt = () => {
    const blob = new Blob([liveGeneratedPrompt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const areaSlug = activeAreasForPrompt[0]?.location.id || 'delhi-expansion';
    a.download = `menumaps-prompt-${areaSlug}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded prompt .txt file!', 'success');
  };

  const handleToggleSelectArea = (areaId: string) => {
    setSelectedAreaIds((prev) =>
      prev.includes(areaId) ? prev.filter((id) => id !== areaId) : [...prev, areaId]
    );
    setImportTargetAreaId(areaId);
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result || '');
      setCsvImportText(content);
      showToast(`Loaded CSV file "${file.name}" ready to import!`, 'success');
    };
    reader.readAsText(file);
  };

  const detectedCsvStats = useMemo(() => {
    if (!csvImportText.trim()) return { rows: 0, mapLinks: 0 };
    const lines = csvImportText
      .trim()
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);
    const hasHeader = lines.length > 0 && /^name[,|\t]/i.test(lines[0].trim());
    const dataLines = hasHeader ? lines.slice(1) : lines;
    const mapLinks = dataLines.filter((l) => /https?:\/\/(maps\.app\.goo\.gl|www\.google\.com\/maps|goo\.gl\/maps)/i.test(l)).length;
    return { rows: dataLines.length, mapLinks };
  }, [csvImportText]);

  const handleImportCsvNow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvImportText.trim()) {
      showToast('Paste CSV content or upload a .csv file first.', 'error');
      return;
    }
    const targetLoc =
      DELHI_LOCATIONS.find((l) => l.id === importTargetAreaId) ||
      activeAreasForPrompt[0]?.location ||
      DELHI_LOCATIONS[0];

    setImportingCsv(true);
    try {
      const res = await api.bulkImportAreaWithRestaurants({
        areaName: targetLoc.shortName,
        zone: targetLoc.zone,
        vibeBadge: targetLoc.tagline,
        famousForSummary: `Verified counter dining around ${targetLoc.name} famous for ${targetLoc.famousSpecialties.join(', ')}.`,
        nearestMetro: targetLoc.metroStation,
        avgCostForTwo: targetLoc.avgCostForTwo,
        latitude: targetLoc.latitude,
        longitude: targetLoc.longitude,
        rawCafesData: csvImportText,
      });
      showToast(res.message, 'success');
      setCsvImportText('');
      onDataImported();
    } catch (err: any) {
      showToast(err?.message || 'CSV import failed.', 'error');
    } finally {
      setImportingCsv(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. DELHI COVERAGE HERO & STATS */}
      <div className="bg-gradient-to-br from-[#1C1917] via-stone-900 to-black text-white rounded-3xl p-6 sm:p-8 border border-stone-800 shadow-lg space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FF5A36]/20 border border-[#FF5A36]/40 text-orange-300 text-xs font-bold uppercase tracking-wider">
              <Compass className="w-3.5 h-3.5" />
              <span>Delhi NCR All-District Expansion Cockpit</span>
            </div>
            <h2 className="font-heading text-2xl sm:text-3xl font-black tracking-tight">
              Expand Delhi Coverage &amp; Agent CSV Prompt Studio
            </h2>
            <p className="text-xs sm:text-sm text-stone-300 max-w-2xl">
              Track which major Delhi markets already have restaurants, see uncovered areas left to fill, copy tailored AI agent prompts that output downloadable CSV files (with Google Map Profiles), and bulk-import directly.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
            <div className="bg-white/10 border border-white/15 rounded-2xl p-3.5 text-center">
              <div className="text-2xl font-black text-white">{summary.total}</div>
              <div className="text-[10px] text-stone-300 font-bold uppercase">Delhi Areas</div>
            </div>
            <div className="bg-emerald-500/20 border border-emerald-400/30 rounded-2xl p-3.5 text-center">
              <div className="text-2xl font-black text-emerald-300">{summary.coveredCount}</div>
              <div className="text-[10px] text-emerald-200 font-bold uppercase">Covered (≥{coveredThreshold})</div>
            </div>
            <div className="bg-rose-500/20 border border-rose-400/30 rounded-2xl p-3.5 text-center">
              <div className="text-2xl font-black text-rose-300">{summary.leftCount}</div>
              <div className="text-[10px] text-rose-200 font-bold uppercase">Left (0 Cafes)</div>
            </div>
            <div className="bg-amber-500/20 border border-amber-400/30 rounded-2xl p-3.5 text-center">
              <div className="text-2xl font-black text-amber-300">{summary.totalWithMaps}</div>
              <div className="text-[10px] text-amber-200 font-bold uppercase">Map Profiles</div>
            </div>
          </div>
        </div>

        {/* Coverage Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-bold text-stone-300">
            <span>Delhi Area Footprint ({summary.coveredCount + summary.lowCount}/{summary.total} areas started)</span>
            <span className="text-emerald-300">{summary.coveragePct}% Active</span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#FF5A36] to-emerald-400 rounded-full transition-all"
              style={{ width: `${summary.coveragePct}%` }}
            />
          </div>
        </div>
      </div>

      {/* 2. TWO-COLUMN OPERATIONAL LAYOUT */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (7 cols): AREA TRACKER (ADDED VS LEFT) */}
        <div className="xl:col-span-7 bg-white rounded-3xl border border-stone-200 shadow-xs overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-stone-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-heading font-extrabold text-lg text-slate-900">
                  Major Delhi Areas Status ({filteredRows.length})
                </h3>
                <p className="text-xs text-stone-500">
                  Select one or multiple areas to customize an agent CSV prompt or view existing cafes.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-stone-500">Covered ≥</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={coveredThreshold}
                  onChange={(e) => setCoveredThreshold(Math.max(1, Number(e.target.value) || 5))}
                  className="w-16 px-2.5 py-1 rounded-xl border border-stone-200 bg-stone-50 font-bold text-center text-slate-900"
                />
              </div>
            </div>

            {/* Filter Pills */}
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'left', label: `Left / 0 Cafes (${summary.leftCount})` },
                { id: 'low', label: `Needs More (${summary.lowCount})` },
                { id: 'covered', label: `Covered (${summary.coveredCount})` },
                { id: 'all', label: `All Areas (${summary.total})` },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id as any)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    statusFilter === pill.id
                      ? 'bg-[#FF5A36] text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {/* Zone & Search Filters */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={areaSearch}
                  onChange={(e) => setAreaSearch(e.target.value)}
                  placeholder="Search area, metro station, or pincode…"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs outline-none focus:border-[#FF5A36]"
                />
              </div>
              <select
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs font-semibold text-slate-800 outline-none"
              >
                {DELHI_ZONES.map((z) => (
                  <option key={z.key} value={z.key}>
                    {z.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Areas List */}
          <div className="divide-y divide-stone-100 max-h-[820px] overflow-y-auto">
            {filteredRows.length === 0 ? (
              <div className="p-10 text-center text-xs text-stone-500">
                No Delhi areas match the current filter. Try switching to "All Areas" or clearing search.
              </div>
            ) : (
              filteredRows.map((row) => {
                const isSelected = selectedAreaIds.includes(row.location.id);
                const isExpanded = expandedAreaId === row.location.id;

                return (
                  <div
                    key={row.location.id}
                    className={`p-4 sm:p-5 transition-colors ${
                      isSelected ? 'bg-orange-50/60' : 'hover:bg-stone-50/80'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectArea(row.location.id)}
                          aria-label={`Select ${row.location.shortName} for batch prompt`}
                          className="mt-1 w-4 h-4 accent-[#FF5A36] rounded cursor-pointer shrink-0"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-heading font-extrabold text-sm text-slate-900">
                              {row.location.shortName}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                row.status === 'left'
                                  ? 'bg-rose-100 text-rose-800'
                                  : row.status === 'low'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {row.count} Cafes {row.status === 'left' ? '(LEFT)' : ''}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 text-[10px] font-semibold">
                              {row.location.zone}
                            </span>
                          </div>
                          <div className="text-xs text-stone-500 truncate">
                            {row.location.name} {row.location.pincode ? `· ${row.location.pincode}` : ''}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-500">
                            <span className="inline-flex items-center gap-1">
                              <Train className="w-3 h-3 text-indigo-500" />
                              {row.location.metroStation}
                            </span>
                            {row.count > 0 && (
                              <span className="inline-flex items-center gap-1 text-[#0F766E] font-semibold">
                                <MapPin className="w-3 h-3" />
                                {row.withMapProfileCount}/{row.count} Map Profiles
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-7 sm:pl-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAreaIds([row.location.id]);
                            setImportTargetAreaId(row.location.id);
                            handleCopyPromptForAreas([row]);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[#FF5A36] hover:bg-[#D8350F] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copy CSV Prompt</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAreaIds([row.location.id]);
                            setImportTargetAreaId(row.location.id);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-slate-800 text-[11px] font-bold cursor-pointer"
                        >
                          Customize
                        </button>
                        {row.count > 0 && (
                          <button
                            type="button"
                            onClick={() => setExpandedAreaId(isExpanded ? null : row.location.id)}
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold cursor-pointer"
                          >
                            {isExpanded ? 'Hide Added' : `View (${row.count})`}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Preview of Already Added Venues in Area */}
                    {isExpanded && row.matchedRestaurants.length > 0 && (
                      <div className="mt-3 ml-7 p-3 rounded-2xl bg-stone-50 border border-stone-200 space-y-2">
                        <div className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                          Added Restaurants in {row.location.shortName} ({row.count})
                        </div>
                        <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                          {row.matchedRestaurants.map((r) => (
                            <span
                              key={r.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-[11px] font-semibold text-slate-800"
                            >
                              <button
                                type="button"
                                onClick={() => onEditVenue(r)}
                                className="hover:text-[#FF5A36] cursor-pointer"
                                title="Edit venue details"
                              >
                                {r.name}
                              </button>
                              {r.google_maps_url && /^https?:\/\//i.test(r.google_maps_url) && (
                                <a
                                  href={r.google_maps_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-emerald-600 hover:text-emerald-800"
                                  title="Open saved Google Map Profile"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (5 cols): CUSTOMIZABLE PROMPT BUILDER + CSV IMPORTER */}
        <div className="xl:col-span-5 space-y-6">
          {/* Prompt Builder Card */}
          <div className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-[#FF5A36]">
                  <Sparkles className="w-3 h-3" />
                  <span>Agent CSV Prompt Builder</span>
                </div>
                <h3 className="font-heading font-extrabold text-lg text-slate-900">
                  Target: {activeAreasForPrompt.map((a) => a.location.shortName).join(', ')}
                </h3>
              </div>
              {selectedAreaIds.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSelectedAreaIds([])}
                  className="text-[11px] font-bold text-stone-500 hover:text-slate-900 cursor-pointer"
                >
                  Clear Batch ({selectedAreaIds.length})
                </button>
              )}
            </div>

            {/* Editable Prompt Controls */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Total Cafes / Area
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={totalCafesPrompt}
                  onChange={(e) => setTotalCafesPrompt(Math.max(1, Number(e.target.value) || 20))}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Dishes / Cafe
                </label>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={dishesPerCafePrompt}
                  onChange={(e) => setDishesPerCafePrompt(Math.max(1, Number(e.target.value) || 4))}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 font-bold"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-bold text-slate-700 mb-1">
                Venue Types / Category Focus (Editable)
              </label>
              <input
                type="text"
                value={venueFocusPrompt}
                onChange={(e) => setVenueFocusPrompt(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50"
              />
            </div>

            <div className="text-xs">
              <label className="block font-bold text-slate-700 mb-1">
                Budget / Cost Mix
              </label>
              <input
                type="text"
                value={budgetNotePrompt}
                onChange={(e) => setBudgetNotePrompt(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50"
              />
            </div>

            <div className="text-xs">
              <label className="block font-bold text-slate-700 mb-1">
                Extra Prompt Rules
              </label>
              <textarea
                rows={2}
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 resize-none"
              />
            </div>

            <div className="flex flex-col gap-2 text-xs font-semibold text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireGoogleMapsProfile}
                  onChange={(e) => setRequireGoogleMapsProfile(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E] rounded"
                />
                <span>Require Google Map Profile URL &amp; GPS coordinates per venue</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={excludeAlreadyAdded}
                  onChange={(e) => setExcludeAlreadyAdded(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E] rounded"
                />
                <span>Auto-exclude already added restaurants to avoid duplicates</span>
              </label>
            </div>

            {/* Live Prompt Preview */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Generated Prompt Preview
                </span>
                <span className="text-[10px] font-semibold text-emerald-700">
                  26 Menu Maps CSV Columns
                </span>
              </div>
              <textarea
                readOnly
                rows={7}
                value={liveGeneratedPrompt}
                className="w-full p-3 rounded-2xl bg-stone-900 text-stone-100 font-mono text-[11px] leading-relaxed border border-stone-800 outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleCopyPromptForAreas()}
                className="flex-1 px-4 py-2.5 rounded-2xl bg-[#FF5A36] hover:bg-[#D8350F] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
              >
                {copiedPrompt ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedPrompt ? 'Copied Prompt!' : 'Copy Full Agent Prompt'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPromptTxt}
                className="px-4 py-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>.TXT</span>
              </button>
            </div>
          </div>

          {/* Built-In Area CSV Upload / Paste Importer */}
          <form
            onSubmit={handleImportCsvNow}
            className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-[#0F766E]">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Direct CSV Importer</span>
                </div>
                <h3 className="font-heading font-extrabold text-lg text-slate-900">
                  Import Agent CSV Into Website
                </h3>
              </div>

              <label className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload .CSV</span>
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleCsvFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="text-xs">
              <label className="block font-bold text-slate-700 mb-1">
                Target Delhi Area for Fallback Metadata
              </label>
              <select
                value={importTargetAreaId}
                onChange={(e) => setImportTargetAreaId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 font-semibold text-slate-800"
              >
                {DELHI_LOCATIONS.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.shortName} ({loc.zone})
                  </option>
                ))}
              </select>
            </div>

            <textarea
              rows={5}
              value={csvImportText}
              onChange={(e) => setCsvImportText(e.target.value)}
              placeholder={`Paste CSV returned by your agent here (starting with:\n${CSV_HEADER_COLUMNS.slice(0, 95)}...\n)`}
              className="w-full p-3 rounded-2xl bg-stone-50 border border-stone-200 font-mono text-[11px] outline-none focus:border-[#0F766E]"
            />

            {detectedCsvStats.rows > 0 && (
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
                <span className="font-bold text-emerald-900 inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  {detectedCsvStats.rows} CSV row(s) detected
                </span>
                <span className="font-semibold text-emerald-700">
                  {detectedCsvStats.mapLinks} Google Maps links
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={importingCsv || !csvImportText.trim()}
              className="w-full py-3 rounded-2xl bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              {importingCsv ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Importing Restaurants, Menus &amp; Map Profiles…</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Import CSV to Menu Maps Database</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
