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
    <div className="flex flex-col gap-5">
      {turns.map((turn, turnIndex) => {
        const isLatestTurn = turnIndex === turns.length - 1;
        const { response } = turn;

        return (
          <div key={turn.id} className="flex flex-col gap-3">
            {/* User Prompt Bubble */}
            {turn.userPrompt && (
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#1C1917] text-white px-4 py-2.5 text-[13px] font-semibold shadow-sm">
                  {turn.userPrompt}
                </div>
              </div>
            )}

            {/* Assistant Structured Response */}
            <div className="bg-white rounded-2xl border border-[#EAE5DD] p-3.5 sm:p-4 shadow-sm flex flex-col gap-3">
              {/* Header + Summary */}
              <div className="flex items-start gap-2.5">
                <span className="w-7 h-7 rounded-xl bg-[#FFF1ED] text-[#EA580C] flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] leading-relaxed font-medium text-[#1C1917]">
                    {response.assistantSummary}
                  </p>
                  {response.relaxedFallbackNote && (
                    <p className="mt-1.5 text-[11px] font-semibold text-[#B45309] bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1.5">
                      {response.relaxedFallbackNote}
                    </p>
                  )}
                </div>
              </div>

              {/* Quick Key Metrics Bar */}
              {response.highlights.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-[#FAF8F5] rounded-xl p-2 border border-[#EFEAE2]">
                  {response.highlights.map((hl) => (
                    <div key={hl.label} className="px-2 py-1">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[#78716C]">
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
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FAF8F5] text-[#44403C] border border-[#E7E2DA]"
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
                      ? 'flex gap-3 overflow-x-auto pb-1 snap-x snap-mandatory no-scrollbar'
                      : 'flex flex-col gap-2.5'
                  }
                >
                  {response.results.slice(0, isLatestTurn ? 8 : 4).map((match) => {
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
                          isSheet ? 'w-[275px] shrink-0 snap-start' : 'w-full'
                        } ${
                          isSelected
                            ? 'bg-[#FFF9F6] border-[#EA580C] ring-1 ring-[#EA580C]/30 shadow-sm'
                            : 'bg-[#FAF8F5]/75 hover:bg-white border-[#EAE5DD]'
                        }`}
                      >
                        {/* Top Card Row: Photo + Core Info */}
                        <div className="flex gap-2.5 items-start">
                          <img
                            src={
                              r.cover_image_url ||
                              'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=400&auto=format&fit=crop&q=75'
                            }
                            alt={r.name}
                            loading="lazy"
                            className="w-16 h-16 rounded-xl object-cover shrink-0 bg-stone-200 border border-[#E7E2DA]"
                          />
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
                              <span className="text-[#1C1917]">
                                ₹{r.average_cost_for_two || 400} for 2
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 ${
                                  match.isOpenNow ? 'text-emerald-700' : 'text-stone-500'
                                }`}
                              >
                                <Clock className="w-2.5 h-2.5" />
                                {match.isOpenNow ? 'Open Now' : match.todayHoursLabel}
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
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#E7E2DA] text-[#57534E] text-[10px] font-bold">
                            <ShieldCheck className="w-2.5 h-2.5 text-[#0F766E]" />
                            0% Markup
                          </span>
                          {match.nearestMetro && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#E7E2DA] text-[#57534E] text-[10px] font-semibold truncate max-w-[180px]">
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
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white hover:bg-[#FFF1ED] border border-[#E7E2DA] hover:border-[#EA580C]/40 text-[11px] font-semibold text-[#1C1917] transition-colors cursor-pointer"
                              >
                                <span className="truncate max-w-[130px]">{dish.name}</span>
                                <span className="font-extrabold text-[#EA580C]">
                                  ₹{dish.price}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Actions: Focus on Map & View Menu */}
                        <div className="flex items-center gap-2 pt-1 border-t border-[#EAE5DD]/80">
                          <button
                            type="button"
                            onClick={() => onFocusOnMap(match)}
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#1C1917] text-white'
                                : 'bg-white hover:bg-stone-100 text-[#1C1917] border border-[#E7E2DA]'
                            }`}
                          >
                            <Navigation className="w-3 h-3 text-[#EA580C]" />
                            {isSelected ? 'Focused on Map' : 'Show on Map'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenRestaurant(r.slug)}
                            className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg bg-[#EA580C] hover:bg-[#D8350F] text-white text-[11px] font-bold transition-colors cursor-pointer"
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
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#78716C] mr-0.5">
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
