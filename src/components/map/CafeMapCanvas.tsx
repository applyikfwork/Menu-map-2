import React, { useEffect, useRef } from 'react';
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
  fitNonce,
  flyToNonce,
  hasCravingQuery,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinsLayerRef = useRef<L.LayerGroup | null>(null);
  const anchorLayerRef = useRef<L.LayerGroup | null>(null);
  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const onSelectRef = useRef(onSelectRestaurant);
  onSelectRef.current = onSelectRestaurant;

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [anchorCoords.latitude, anchorCoords.longitude],
      zoom: 13,
      zoomControl: false,
      attributionControl: true,
    });

    // Key-free Esri World Street Map with automatic OpenStreetMap fallback (zero API keys)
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

    // Ensure proper tile sizing on responsive container shifts
    const resizeObs = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObs.observe(containerRef.current);

    return () => {
      resizeObs.disconnect();
      map.remove();
      mapRef.current = null;
      pinsLayerRef.current = null;
      anchorLayerRef.current = null;
      markersByIdRef.current.clear();
    };
  }, []);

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

  // Render Restaurant Pill Pins
  useEffect(() => {
    const layer = pinsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    markersByIdRef.current.clear();

    pins.forEach((match, idx) => {
      const r = match.restaurant;
      if (typeof r.latitude !== 'number' || typeof r.longitude !== 'number') return;

      const isSelected = r.id === selectedRestaurantId;
      const isTopThree = idx < 3;
      const rating = (r.rating_avg || r.rating || 4.4).toFixed(1);
      const isPureVeg = (r.dietary_options || []).some((d) =>
        d.toLowerCase().includes('pure veg')
      );

      const chipSecondary =
        hasCravingQuery && match.matchedDishes[0]
          ? `₹${match.matchedDishes[0].price}`
          : truncateLabel(r.name, 13);

      const bg = isSelected ? '#EA580C' : isTopThree ? '#1C1917' : '#FFFFFF';
      const fg = isSelected || isTopThree ? '#FFFFFF' : '#1C1917';
      const border = isSelected
        ? '#FFFFFF'
        : isTopThree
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
              ? '0 8px 24px rgba(234,88,12,0.45)'
              : '0 4px 12px rgba(28,25,23,0.16)'
          };
          font-family:'Plus Jakarta Sans',system-ui,sans-serif;
          font-size:11px;
          font-weight:800;
          white-space:nowrap;
          transform:translate(-50%,-100%) ${isSelected ? 'scale(1.12)' : 'scale(1)'};
          transition:transform 0.2s ease, box-shadow 0.2s ease;
          cursor:pointer;
        ">
          ${
            isPureVeg
              ? '<span style="width:7px;height:7px;border-radius:9999px;background:#16A34A;flex-shrink:0;"></span>'
              : ''
          }
          <span style="color:${isSelected ? '#FEF3C7' : '#EA580C'};">★ ${rating}</span>
          <span style="opacity:0.45;">·</span>
          <span>${escapeHtml(chipSecondary)}</span>
        </div>
      `;

      const icon = L.divIcon({
        className: 'mm-cafe-pin',
        html: pinHtml,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([r.latitude, r.longitude], {
        icon,
        zIndexOffset: isSelected ? 1000 : isTopThree ? 500 - idx : 100 - idx,
      });

      marker.on('click', () => {
        onSelectRef.current(match);
      });

      marker.addTo(layer);
      markersByIdRef.current.set(r.id, marker);
    });
  }, [pins, selectedRestaurantId, hasCravingQuery]);

  // Fit bounds when a new search / prompt runs
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const validPins = pins
      .slice(0, 18)
      .filter(
        (p) =>
          typeof p.restaurant.latitude === 'number' &&
          typeof p.restaurant.longitude === 'number'
      );

    if (validPins.length === 0) {
      map.flyTo([anchorCoords.latitude, anchorCoords.longitude], 13, {
        duration: 0.55,
      });
      return;
    }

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
      map.flyTo(
        [target.restaurant.latitude, target.restaurant.longitude],
        Math.max(map.getZoom(), 15),
        { duration: 0.5 }
      );
    }
  }, [flyToNonce, selectedRestaurantId, pins]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full bg-[#F3EFE9] relative z-0"
      aria-label="Interactive Cafe Map"
    />
  );
};
