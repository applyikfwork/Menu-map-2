import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  X,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  Download,
} from 'lucide-react';
import { Restaurant } from '../types/database';
import { GeneratedMenuPage } from '../lib/chalkboardMenuGenerator';

interface PhysicalMenuModalProps {
  isOpen: boolean;
  onClose: () => void;
  restaurant: Restaurant;
  generatedPages?: GeneratedMenuPage[];
  initialPageIndex?: number;
}

export const PhysicalMenuModal: React.FC<PhysicalMenuModalProps> = ({
  isOpen,
  onClose,
  restaurant,
  generatedPages = [],
  initialPageIndex = 0,
}) => {
  const [currentPage, setCurrentPage] = useState(initialPageIndex);
  const [zoomLevel, setZoomLevel] = useState(1);

  const menuPages = useMemo(() => {
    const combined: { url: string; label: string; isGenerated?: boolean }[] = [];

    // 1. Dynamically generated Chalkboard Cover + Menu Item Sheets
    generatedPages.forEach((gp) => {
      combined.push({
        url: gp.url,
        label: gp.label,
        isGenerated: true,
      });
    });

    // 2. Owner-uploaded physical rate card photos (if any)
    if (restaurant.menu_pages && restaurant.menu_pages.length > 0) {
      restaurant.menu_pages.forEach((url, idx) => {
        combined.push({
          url,
          label: `Counter Photo ${idx + 1}`,
          isGenerated: false,
        });
      });
    }

    // 3. Safe fallback if canvas hasn't finished yet and no photos exist
    if (combined.length === 0) {
      combined.push({
        url:
          restaurant.cover_image_url ||
          'https://images.unsplash.com/photo-1544025162-d76694265947?w=1200&auto=format&fit=crop&q=80',
        label: 'Cafe Preview',
        isGenerated: false,
      });
    }

    return combined;
  }, [generatedPages, restaurant.menu_pages, restaurant.cover_image_url]);

  // Sync initialPageIndex whenever lightbox opens
  useEffect(() => {
    if (isOpen) {
      const safeIndex = Math.max(
        0,
        Math.min(initialPageIndex, Math.max(0, menuPages.length - 1))
      );
      setCurrentPage(safeIndex);
      setZoomLevel(1);
    }
  }, [isOpen, initialPageIndex, menuPages.length]);

  const handleZoom = useCallback((delta: number) => {
    setZoomLevel((prev) =>
      Math.max(1, Math.min(2.5, +(prev + delta).toFixed(1)))
    );
  }, []);

  const handlePrev = useCallback(() => {
    setCurrentPage((prev) => (prev > 0 ? prev - 1 : menuPages.length - 1));
    setZoomLevel(1);
  }, [menuPages.length]);

  const handleNext = useCallback(() => {
    setCurrentPage((prev) => (prev < menuPages.length - 1 ? prev + 1 : 0));
    setZoomLevel(1);
  }, [menuPages.length]);

  // Keyboard shortcuts (Escape, Left/Right arrows, +/- zoom) + body scroll lock
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && menuPages.length > 1) {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'ArrowRight' && menuPages.length > 1) {
        e.preventDefault();
        handleNext();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoom(0.3);
      } else if (e.key === '-') {
        e.preventDefault();
        handleZoom(-0.3);
      }
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, menuPages.length, handlePrev, handleNext, handleZoom]);

  if (!isOpen) return null;

  const activeItem = menuPages[currentPage] || menuPages[0];

  const handleDownloadCurrent = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeItem?.url) return;
    const link = document.createElement('a');
    link.href = activeItem.url;
    link.download = `${restaurant.slug || 'menumaps'}-${(
      activeItem.label || `page-${currentPage + 1}`
    )
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}.png`;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${restaurant.name} menu gallery`}
      className="fixed inset-0 z-50 flex flex-col justify-between bg-black/90 backdrop-blur-xl text-white select-none animate-fade-in"
      onClick={onClose}
    >
      {/* Floating Top Bar */}
      <div className="pointer-events-none relative z-30 flex items-center justify-between gap-2 px-3 sm:px-6 pt-3 sm:pt-5">
        <div
          className="pointer-events-auto flex items-center gap-2.5 min-w-0 max-w-[60vw] sm:max-w-md px-2.5 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/10 shadow-lg"
          onClick={(e) => e.stopPropagation()}
        >
          <img
            src="/logo.webp"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/logo.jpg';
            }}
            alt="Menu Maps"
            className="w-6 h-6 rounded-full object-cover bg-white shrink-0"
          />
          <div className="min-w-0 leading-tight pr-1">
            <p className="text-xs sm:text-sm font-bold text-white truncate">
              {restaurant.name}
            </p>
            <p className="text-[10px] sm:text-[11px] font-medium text-stone-300 truncate">
              {activeItem?.label}
              {menuPages.length > 1
                ? ` · ${currentPage + 1}/${menuPages.length}`
                : ''}
            </p>
          </div>
        </div>

        {/* Floating Controls */}
        <div
          className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="hidden sm:flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/10 shadow-lg">
            <button
              type="button"
              onClick={() => handleZoom(-0.3)}
              disabled={zoomLevel <= 1}
              className="p-1.5 rounded-full hover:bg-white/10 disabled:opacity-35 transition-colors"
              aria-label="Zoom out"
              title="Zoom out (-)"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-bold w-10 text-center tabular-nums text-stone-200">
              {Math.round(zoomLevel * 100)}%
            </span>
            <button
              type="button"
              onClick={() => handleZoom(0.3)}
              disabled={zoomLevel >= 2.5}
              className="p-1.5 rounded-full hover:bg-white/10 disabled:opacity-35 transition-colors"
              aria-label="Zoom in"
              title="Zoom in (+)"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadCurrent}
            className="p-2.5 rounded-full bg-black/55 hover:bg-white/15 backdrop-blur-md border border-white/10 shadow-lg text-white transition-all active:scale-95"
            aria-label="Download menu image"
            title="Download menu image"
          >
            <Download className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-full bg-white/15 hover:bg-[#FF5A36] backdrop-blur-md border border-white/15 shadow-lg text-white transition-all active:scale-95"
            aria-label="Close menu viewer"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Centered Lightbox Image Stage */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center px-3 sm:px-16 py-2 overflow-auto">
        {menuPages.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handlePrev();
              }}
              className="fixed left-2.5 sm:left-6 top-1/2 -translate-y-1/2 z-30 p-2.5 sm:p-3 rounded-full bg-black/55 hover:bg-[#EA6A2A] backdrop-blur-md text-white border border-white/15 shadow-xl transition-all active:scale-95"
              aria-label="Previous menu page"
              title="Previous (Left Arrow)"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleNext();
              }}
              className="fixed right-2.5 sm:right-6 top-1/2 -translate-y-1/2 z-30 p-2.5 sm:p-3 rounded-full bg-black/55 hover:bg-[#EA6A2A] backdrop-blur-md text-white border border-white/15 shadow-xl transition-all active:scale-95"
              aria-label="Next menu page"
              title="Next (Right Arrow)"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        <div
          className="flex items-center justify-center transition-transform duration-300 ease-out"
          style={{
            transform: `scale(${zoomLevel})`,
            transformOrigin: 'center center',
          }}
          onClick={(e) => {
            e.stopPropagation();
            setZoomLevel((prev) => (prev > 1 ? 1 : 1.6));
          }}
        >
          <img
            key={activeItem?.url}
            src={activeItem?.url}
            alt={`${restaurant.name} — ${activeItem?.label}`}
            draggable={false}
            className="max-h-[calc(100vh-148px)] sm:max-h-[calc(100vh-165px)] w-auto max-w-[94vw] sm:max-w-[82vw] object-contain rounded-2xl shadow-[0_28px_90px_rgba(0,0,0,0.85)] ring-1 ring-white/10 transition-opacity duration-200"
            style={{ cursor: zoomLevel > 1 ? 'zoom-out' : 'zoom-in' }}
          />
        </div>
      </div>

      {/* Floating Bottom Page Switcher */}
      <div className="pointer-events-none relative z-30 flex items-center justify-center px-3 pb-3 sm:pb-5">
        {menuPages.length > 1 ? (
          <div
            className="pointer-events-auto flex items-center gap-1.5 p-1.5 rounded-2xl bg-black/60 backdrop-blur-md border border-white/10 shadow-xl overflow-x-auto max-w-[94vw] no-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            {menuPages.map((pg, idx) => {
              const isActive = idx === currentPage;
              return (
                <button
                  key={`${pg.label}-${idx}`}
                  type="button"
                  onClick={() => {
                    setCurrentPage(idx);
                    setZoomLevel(1);
                  }}
                  className={`group relative flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-all ${
                    isActive
                      ? 'bg-[#EA6A2A] text-white shadow-md'
                      : 'bg-white/5 hover:bg-white/15 text-stone-300'
                  }`}
                >
                  <img
                    src={pg.url}
                    alt={pg.label}
                    className="w-6 h-8 rounded-md object-cover bg-stone-900 border border-white/15 shrink-0"
                  />
                  <span className="whitespace-nowrap">{pg.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <span className="text-[11px] font-medium text-stone-400/90 tracking-wide">
            Tap image to zoom · Click outside to close
          </span>
        )}
      </div>
    </div>
  );
};
