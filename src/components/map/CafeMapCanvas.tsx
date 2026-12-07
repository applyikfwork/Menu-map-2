import React, { useEffect, useRef, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { GeoCoordinates } from '../../lib/location';
import { MapChatRestaurantMatch } from '../../lib/engine/mapChatEngine';

interface CafeMapCanvasProps {
  anchorCoords: GeoCoordinates;
  anchorLabel: string;
  radiusKm: number;
  pins: MapChatRestaurantMatch[];
  selectedRestaurantId: string | null;
  onSelectRestaurant: (match: MapChatRestaurantMatch) => void;
  onUserPanChange?: (center: GeoCoordinates) => void;
  fitNonce: number;
  flyToNonce: number;
  hasCravingQuery: boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncateLabel(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1).trim()}…`;
}

export const CafeMapCanvas: React.FC<CafeMapCanvasProps> = ({
  anchorCoords,
  anchorLabel,
  radiusKm,
  pins,
  selectedRestaurantId,
  onSelectRestaurant,
  onUserPanChange,
  fitNonce,
  flyToNonce,
  hasCravingQuery,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinsLayerRef = useRef<L.LayerGroup | null>(null);
  const anchorLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectRestaurant);
  const onPanRef = useRef(onUserPanChange);
  const pinsRef = useRef(pins);
  const selectedIdRef = useRef(selectedRestaurantId);
  const hasCravingRef = useRef(hasCravingQuery);
  const programmaticMoveRef = useRef(false);

  onSelectRef.current = onSelectRestaurant;
  onPanRef.current = onUserPanChange;
  pinsRef.current = pins;
  selectedIdRef.current = selectedRestaurantId;
  hasCravingRef.current = hasCravingQuery;

  // Render zoom-aware, non-overlapping pins
  const renderSmartPins = useCallback(() => {
    const map = mapRef.current;
    const layer = pinsLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const currentPins = pinsRef.current;
    const activeId = selectedIdRef.current;
    const showDishPrice = hasCravingRef.current;
    const zoom = map.getZoom();
    const maxPillLabels = zoom >= 15 ? 20 : zoom >= 14 ? 12 : 7;

    // Track screen-space pill rectangles [x1, y1, x2, y2] so full pills never stack awkwardly
    const occupiedBoxes: [number, number, number, number][] = [];
    const overlapsExisting = (cx: number, cy: number, w: number, h: number) => {
      const x1 = cx - w / 2 - 4;
      const x2 = cx + w / 2 + 4;
      const y1 = cy - h - 4;
      const y2 = cy + 4;
      for (const [ox1, oy1, ox2, oy2] of occupiedBoxes) {
        if (x1 < ox2 && x2 > ox1 && y1 < oy2 && y2 > oy1) return true;
      }
      return false;
    };

    // Place selected pin first so it always claims pill space
    const orderedPins = [...currentPins].sort((a, b) => {
      if (a.restaurant.id === activeId) return -1;
      if (b.restaurant.id === activeId) return 1;
      return 0;
    });

    let pillCount = 0;

    orderedPins.forEach((match, idx) => {
      const r = match.restaurant;
      if (typeof r.latitude !== 'number' || typeof r.longitude !== 'number') return;

      const isSelected = r.id === activeId;
      const rating = (r.rating_avg || r.rating || 4.4).toFixed(1);
      const isPureVeg = (r.dietary_options || []).some((d) =>
        d.toLowerCase().includes('pure veg')
      );
      const pt = map.latLngToContainerPoint([r.latitude, r.longitude]);

      const chipSecondary =
        showDishPrice && match.matchedDishes[0]
          ? `₹${match.matchedDishes[0].price}`
          : truncateLabel(r.name, 13);

      const estimatedWidth = Math.min(148, 56 + chipSecondary.length * 6.8);
      const estimatedHeight = 30;

      const canRenderPill =
        isSelected ||
        (pillCount < maxPillLabels &&
          !overlapsExisting(pt.x, pt.y, estimatedWidth, estimatedHeight));

      if (canRenderPill) {
        pillCount++;
        occupiedBoxes.push([
          pt.x - estimatedWidth / 2,
          pt.y - estimatedHeight,
          pt.x + estimatedWidth / 2,
          pt.y,
        ]);

        const isTopHighlighted = pillCount <= 3;
        const bg = isSelected
          ? '#EA580C'
          : isTopHighlighted
            ? '#1C1917'
            : '#FFFDF9';
        const fg = isSelected || isTopHighlighted ? '#FFFFFF' : '#1C1917';
        const border = isSelected
          ? '#FFFFFF'
          : isTopHighlighted
            ? '#EA580C'
            : 'rgba(28,25,23,0.18)';

        const pinHtml = `
          <div style="
            position:relative;
            display:inline-flex;
            align-items:center;
            gap:5px;
            padding:5px 9px;
            border-radius:9999px;
            background:${bg};
            color:${fg};
            border:1.5px solid ${border};
            box-shadow:${
              isSelected
                ? '0 10px 26px rgba(234,88,12,0.48)'
                : '0 4px 14px rgba(28,25,23,0.18)'
            };
            font-family:'Plus Jakarta Sans',system-ui,sans-serif;
            font-size:11px;
            font-weight:800;
            white-space:nowrap;
            transform:translate(-50%,-100%) ${isSelected ? 'scale(1.12)' : 'scale(1)'};
            cursor:pointer;
          ">
            ${
              isPureVeg
                ? '<span style="width:7px;height:7px;border-radius:9999px;background:#16A34A;flex-shrink:0;"></span>'
                : ''
            }
            <span style="color:${isSelected ? '#FEF3C7' : '#EA580C'};">★ ${rating}</span>
            <span style="opacity:0.4;">·</span>
            <span>${escapeHtml(chipSecondary)}</span>
          </div>
        `;

        const marker = L.marker([r.latitude, r.longitude], {
          icon: L.divIcon({
            className: 'mm-cafe-pin',
            html: pinHtml,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
          zIndexOffset: isSelected ? 1000 : 400 - idx,
        });

        marker.on('click', () => onSelectRef.current(match));
        marker.addTo(layer);
      } else {
        // Compact anti-clutter dot marker with crisp hover tooltip
        const dotColor = isPureVeg ? '#0F766E' : '#EA580C';
        const dotHtml = `
          <div style="
            width:14px;
            height:14px;
            border-radius:9999px;
            background:${dotColor};
            border:2px solid #FFFFFF;
            box-shadow:0 2px 6px rgba(28,25,23,0.32);
            transform:translate(-50%,-50%);
            cursor:pointer;
          "></div>
        `;
        const marker = L.marker([r.latitude, r.longitude], {
          icon: L.divIcon({
            className: 'mm-cafe-dot',
            html: dotHtml,
            iconSize: [14, 14],
            iconAnchor: [0, 0],
          }),
          zIndexOffset: 50,
        });
        marker.bindTooltip(
          `${escapeHtml(r.name)} · ★ ${rating} · ₹${r.average_cost_for_two || 400}`,
          { direction: 'top', offset: [0, -8] }
        );
        marker.on('click', () => onSelectRef.current(match));
        marker.addTo(layer);
      }
    });
  }, []);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [anchorCoords.latitude, anchorCoords.longitude],
      zoom: 13,
      zoomControl: false,
      attributionControl: true,
    });

    // Key-free Esri World Street Map with automatic OpenStreetMap fallback
    const primaryTiles = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: '&copy; Esri &copy; OpenStreetMap',
        maxNativeZoom: 18,
        maxZoom: 19,
      }
    ).addTo(map);

    let fallbackLoaded = false;
    primaryTiles.on('tileerror', () => {
      if (fallbackLoaded || !mapRef.current) return;
      fallbackLoaded = true;
      map.removeLayer(primaryTiles);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);
    });

    L.control.zoom({ position: 'topright' }).addTo(map);

    anchorLayerRef.current = L.layerGroup().addTo(map);
    pinsLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    map.on('zoomend', () => {
      renderSmartPins();
    });

    map.on('dragend', () => {
      const c = map.getCenter();
      if (!programmaticMoveRef.current && onPanRef.current) {
        onPanRef.current({ latitude: c.lat, longitude: c.lng });
      }
    });

    const resizeObs = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      renderSmartPins();
    });
    resizeObs.observe(containerRef.current);

    return () => {
      resizeObs.disconnect();
      map.remove();
      mapRef.current = null;
      pinsLayerRef.current = null;
      anchorLayerRef.current = null;
    };
  }, [renderSmartPins]);

  // Render Anchor Marker & Search Radius Circle
  useEffect(() => {
    const layer = anchorLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (radiusKm > 0 && radiusKm <= 15) {
      L.circle([anchorCoords.latitude, anchorCoords.longitude], {
        radius: radiusKm * 1000,
        color: '#EA580C',
        weight: 1.5,
        opacity: 0.45,
        dashArray: '6 6',
        fillColor: '#EA580C',
        fillOpacity: 0.05,
        interactive: false,
      }).addTo(layer);
    }

    const anchorIcon = L.divIcon({
      className: 'mm-anchor-marker',
      html: `
        <div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
          <span style="position:absolute;inset:-6px;border-radius:9999px;background:rgba(15,118,110,0.28);animation:ping 2s cubic-bezier(0,0,0.2,1) infinite;"></span>
          <span style="width:14px;height:14px;border-radius:9999px;background:#0F766E;border:2.5px solid #FFFFFF;box-shadow:0 2px 8px rgba(0,0,0,0.35);"></span>
        </div>
      `,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });

    const anchorMarker = L.marker([anchorCoords.latitude, anchorCoords.longitude], {
      icon: anchorIcon,
      zIndexOffset: 400,
    });
    anchorMarker.bindTooltip(escapeHtml(anchorLabel), {
      direction: 'top',
      offset: [0, -10],
    });
    anchorMarker.addTo(layer);
  }, [anchorCoords.latitude, anchorCoords.longitude, anchorLabel, radiusKm]);

  // Re-render pins when pins or selection changes
  useEffect(() => {
    renderSmartPins();
  }, [pins, selectedRestaurantId, hasCravingQuery, renderSmartPins]);

  // Fit bounds when a new prompt executes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    programmaticMoveRef.current = true;
    const validPins = pins
      .slice(0, 14)
      .filter(
        (p) =>
          typeof p.restaurant.latitude === 'number' &&
          typeof p.restaurant.longitude === 'number'
      );

    if (validPins.length === 0) {
      map.flyTo([anchorCoords.latitude, anchorCoords.longitude], 13, {
        duration: 0.55,
      });
    } else {
      const bounds = L.latLngBounds([
        [anchorCoords.latitude, anchorCoords.longitude],
        ...validPins.map(
          (p) =>
            [p.restaurant.latitude, p.restaurant.longitude] as [number, number]
        ),
      ]);

      map.fitBounds(bounds, {
        padding: [56, 56],
        maxZoom: 15,
        animate: true,
      });
    }

    const timer = setTimeout(() => {
      programmaticMoveRef.current = false;
      renderSmartPins();
    }, 600);
    return () => clearTimeout(timer);
  }, [fitNonce]);

  // Fly cleanly to focused restaurant when triggered from chat cards
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedRestaurantId || flyToNonce === 0) return;

    const target = pins.find((p) => p.restaurant.id === selectedRestaurantId);
    if (
      target &&
      typeof target.restaurant.latitude === 'number' &&
      typeof target.restaurant.longitude === 'number'
    ) {
      programmaticMoveRef.current = true;
      map.flyTo(
        [target.restaurant.latitude, target.restaurant.longitude],
        Math.max(map.getZoom(), 15),
        { duration: 0.45 }
      );
      const timer = setTimeout(() => {
        programmaticMoveRef.current = false;
        renderSmartPins();
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [flyToNonce, selectedRestaurantId, pins, renderSmartPins]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full bg-[#F3EFE9] relative z-0"
      aria-label="Interactive Cafe Map"
    />
  );
};
