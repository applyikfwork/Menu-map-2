import React, { useEffect, useRef } from 'react';
import {
  MapPin,
  Star,
  Navigation,
  ArrowRight,
  Clock,
  Sparkles,
  X,
  Train,
  ShieldCheck,
  Tag,
} from 'lucide-react';
import {
  ActiveFilterChip,
  MapChatResponse,
  MapChatRestaurantMatch,
} from '../../lib/engine/mapChatEngine';

export interface ChatTurnItem {
  id: string;
  userPrompt: string;
  response: MapChatResponse;
  timestamp: number;
}

interface MapChatPanelProps {
  turns: ChatTurnItem[];
  selectedRestaurantId: string | null;
  onFocusOnMap: (match: MapChatRestaurantMatch) => void;
  onOpenRestaurant: (slug: string) => void;
  onOpenDish: (slug: string) => void;
  onRemoveChip: (turnId: string, chip: ActiveFilterChip) => void;
  onQuickPrompt: (prompt: string) => void;
  layoutVariant?: 'sidebar' | 'sheet';
}

export const MapChatPanel: React.FC<MapChatPanelProps> = ({
  turns,
  selectedRestaurantId,
  onFocusOnMap,
  onOpenRestaurant,
  onOpenDish,
  onRemoveChip,
  onQuickPrompt,
  layoutVariant = 'sidebar',
}) => {
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns.length]);

  const isSheet = layoutVariant === 'sheet';

  return (
    <div className="flex flex-col gap-4">
      {turns.map((turn, turnIndex) => {
        const isLatestTurn = turnIndex === turns.length - 1;
        const { response } = turn;

        return (
          <div key={turn.id} className="flex flex-col gap-2.5 animate-fade-in">
            {/* User Prompt Bubble */}
            {turn.userPrompt && (
              <div className="flex justify-end">
                <div className="max-w-[86%] rounded-2xl rounded-br-sm bg-gradient-to-br from-[#292524] to-[#1C1917] text-white px-4 py-2.5 text-[13px] font-semibold shadow-sm border border-stone-700/60">
                  {turn.userPrompt}
                </div>
              </div>
            )}

            {/* Assistant Structured Response Surface */}
            <div className="bg-[#FFFDF9] rounded-2xl border border-[#E7E0D5] p-3.5 sm:p-4 shadow-[0_6px_22px_rgba(28,25,23,0.05)] flex flex-col gap-3">
              {/* Title + Summary */}
              <div className="flex items-start gap-2.5">
                <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-[#FFF1ED] to-[#FFE2D6] border border-[#FED7AA] text-[#D8350F] flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                  <Sparkles className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="hd text-[13px] sm:text-sm font-extrabold text-[#1C1917] leading-snug">
                    {response.assistantTitle}
                  </h3>
                  <p className="mt-1 text-[12.5px] sm:text-[13px] leading-relaxed font-medium text-[#44403C]">
                    {response.assistantSummary}
                  </p>

                  {response.didYouMeanNote && (
                    <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#0F766E] bg-emerald-50/90 border border-emerald-200/80 rounded-lg px-2 py-1">
                      <Sparkles className="w-3 h-3" />
                      {response.didYouMeanNote}
                    </p>
                  )}

                  {response.personalizedTip && (
                    <p className="mt-1.5 flex items-start gap-1.5 text-[11.5px] font-semibold text-[#0F766E] bg-[#F0FDFA] border border-teal-200/70 rounded-xl px-2.5 py-1.5">
                      <Tag className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{response.personalizedTip}</span>
                    </p>
                  )}

                  {response.relaxedFallbackNote && (
                    <p className="mt-1.5 text-[11px] font-semibold text-[#9A3412] bg-[#FFF7ED] border border-orange-200/90 rounded-xl px-2.5 py-1.5">
                      {response.relaxedFallbackNote}
                    </p>
                  )}
                </div>
              </div>

              {/* Quick Key Metrics Bar */}
              {response.highlights.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-[#F6F1EA] rounded-xl p-1.5 border border-[#EAE2D6]">
                  {response.highlights.map((hl) => (
                    <div
                      key={hl.label}
                      className="px-2 py-1 rounded-lg bg-white/75"
                    >
                      <span className="block text-[9.5px] font-extrabold uppercase tracking-wider text-[#78716C]">
                        {hl.label}
                      </span>
                      <span className="block text-xs font-extrabold text-[#1C1917] truncate">
                        {hl.value}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Active Parsed Filter Chips */}
              {response.activeChips.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {response.activeChips.map((chip) => (
                    <span
                      key={chip.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FAF5EE] text-[#44403C] border border-[#E5DDD0]"
                    >
                      {chip.label}
                      {isLatestTurn && (
                        <button
                          type="button"
                          onClick={() => onRemoveChip(turn.id, chip)}
                          className="ml-0.5 p-0.5 rounded-full hover:bg-stone-200 text-[#78716C] hover:text-[#1C1917] transition-colors cursor-pointer"
                          aria-label={`Remove ${chip.label}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}

              {/* Systematic Restaurant Result Cards */}
              {response.results.length > 0 && (
                <div
                  className={
                    isSheet
                      ? 'flex gap-2.5 overflow-x-auto pb-1 snap-x snap-mandatory no-scrollbar'
                      : 'flex flex-col gap-2.5'
                  }
                >
                  {response.results
                    .slice(0, isLatestTurn ? 8 : 3)
                    .map((match, idx) => {
                      const r = match.restaurant;
                      const isSelected = r.id === selectedRestaurantId;
                      const rating = (r.rating_avg || r.rating || 4.4).toFixed(1);
                      const isPureVeg = (r.dietary_options || []).some((d) =>
                        d.toLowerCase().includes('pure veg')
                      );

                      return (
                        <div
                          key={r.id}
                          className={`rounded-xl border transition-all p-2.5 flex flex-col gap-2 ${
                            isSheet ? 'w-[272px] shrink-0 snap-start' : 'w-full'
                          } ${
                            isSelected
                              ? 'bg-[#FFF8F4] border-[#EA580C] ring-1 ring-[#EA580C]/35 shadow-sm'
                              : 'bg-white hover:bg-[#FCF9F4] border-[#EAE2D6]'
                          }`}
                        >
                          {/* Top Card Row: Photo + Core Info */}
                          <div className="flex gap-2.5 items-start">
                            <div className="relative shrink-0">
                              <img
                                src={
                                  r.cover_image_url ||
                                  'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=400&auto=format&fit=crop&q=75'
                                }
                                alt={r.name}
                                loading="lazy"
                                className="w-16 h-16 rounded-xl object-cover bg-stone-200 border border-[#E7E0D5]"
                              />
                              <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-[#1C1917] text-white text-[10px] font-extrabold flex items-center justify-center border border-white shadow-xs">
                                {idx + 1}
                              </span>
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-1.5">
                                <h4 className="font-extrabold text-[13px] text-[#1C1917] leading-tight line-clamp-1">
                                  {r.name}
                                </h4>
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold shrink-0">
                                  <Star className="w-2.5 h-2.5 fill-current" />
                                  {rating}
                                </span>
                              </div>

                              <p className="text-[11px] font-medium text-[#78716C] truncate mt-0.5">
                                {r.landmark || r.city_area || r.city}
                              </p>

                              {/* Systematic Distance + Cost + Open Status */}
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1.5 text-[11px] font-bold">
                                {match.distanceKm !== null && (
                                  <span className="inline-flex items-center gap-1 text-[#0F766E]">
                                    <MapPin className="w-3 h-3 shrink-0" />
                                    {match.distanceKm.toFixed(1)} km
                                    {match.travelEstimate
                                      ? ` · ${match.travelEstimate.primaryTimeLabel}`
                                      : ''}
                                  </span>
                                )}
                                <span className="text-[#1C1917] price-num">
                                  ₹{r.average_cost_for_two || 400} for 2
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 ${
                                    match.isOpenNow
                                      ? 'text-emerald-700'
                                      : 'text-stone-500'
                                  }`}
                                >
                                  <Clock className="w-2.5 h-2.5" />
                                  {match.isOpenNow
                                    ? 'Open Now'
                                    : match.todayHoursLabel}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Reason & Metro Strip */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isPureVeg && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                Pure Veg
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#E7E0D5] text-[#57534E] text-[10px] font-bold">
                              <ShieldCheck className="w-2.5 h-2.5 text-[#0F766E]" />
                              0% Markup
                            </span>
                            {match.nearestMetro && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#E7E0D5] text-[#57534E] text-[10px] font-semibold truncate max-w-[180px]">
                                <Train className="w-2.5 h-2.5 text-[#EA580C] shrink-0" />
                                {match.nearestMetro.name} (
                                {match.nearestMetro.distanceKm < 1
                                  ? `${match.nearestMetro.distanceMeters} m`
                                  : `${match.nearestMetro.distanceKm.toFixed(1)} km`}
                                )
                              </span>
                            )}
                          </div>

                          {/* Matched Counter Dishes */}
                          {match.matchedDishes.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {match.matchedDishes.slice(0, 2).map((dish) => (
                                <button
                                  key={dish.id}
                                  type="button"
                                  onClick={() => onOpenDish(dish.slug)}
                                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#FAF8F5] hover:bg-[#FFF1ED] border border-[#E7E0D5] hover:border-[#EA580C]/40 text-[11px] font-semibold text-[#1C1917] transition-colors cursor-pointer"
                                >
                                  <span className="truncate max-w-[130px]">
                                    {dish.name}
                                  </span>
                                  <span className="font-extrabold text-[#EA580C] price-num">
                                    ₹{dish.price}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Actions */}
                          <div className="flex items-center gap-2 pt-1.5 border-t border-[#EFE9E0]">
                            <button
                              type="button"
                              onClick={() => onFocusOnMap(match)}
                              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#1C1917] text-white'
                                  : 'bg-[#FAF8F5] hover:bg-stone-200/60 text-[#1C1917] border border-[#E7E0D5]'
                              }`}
                            >
                              <Navigation className="w-3 h-3 text-[#EA580C]" />
                              {isSelected ? 'On Map' : 'Show on Map'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenRestaurant(r.slug)}
                              className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg bg-[#EA580C] hover:bg-[#D8350F] text-white text-[11px] font-bold transition-colors cursor-pointer shadow-2xs"
                            >
                              View Menu
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              {/* Contextual Follow-up Prompts (Only on latest turn) */}
              {isLatestTurn && response.followUpSuggestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#78716C] mr-0.5">
                    Refine:
                  </span>
                  {response.followUpSuggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => onQuickPrompt(sug)}
                      className="px-2.5 py-1 rounded-full bg-[#FFF7F3] hover:bg-[#FFEDE5] text-[#C2410C] border border-[#FED7AA] text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      + {sug}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
      <div ref={bottomAnchorRef} />
    </div>
  );
};
