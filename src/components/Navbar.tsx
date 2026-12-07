import React, { useState, useEffect } from 'react';
import { 
  ChevronDown,
  Search
} from 'lucide-react';
import { MenuMapLogo } from './Logo';
import { LocationPickerModal } from './LocationPickerModal';
import { useLocationContext } from '../context/LocationContext';

interface NavbarProps {
  currentPath: string;
  navigate: (path: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ currentPath, navigate }) => {
  const { currentLocation, openLocationModal } = useLocationContext();
  const [scrolled, setScrolled] = useState(false);

  const isHome = currentPath === '/' || currentPath === '';

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const navLinks: { label: string; path: string; badge?: string }[] = [
    { label: 'Restaurants', path: '/restaurants' },
    { label: 'Dishes', path: '/dishes' },
    { label: 'Cafe Map', path: '/map', badge: 'New' },
    { label: 'Search', path: '/search' },
    { label: 'Food Guide', path: '/guides' },
  ];

  const handleLinkClick = (path: string) => {
    if (path.startsWith('#')) {
      if (!isHome) {
        navigate('/' + path);
      } else {
        const el = document.querySelector(path);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }
    } else {
      navigate(path);
    }
  };

  const displayLocation = currentLocation.shortName || currentLocation.name || 'All Delhi';

  return (
    <>
      <header
        className={`sticky top-0 z-50 transition-all duration-300 bg-[#FAF8F5]/95 backdrop-blur-md text-[#1C1917] border-b border-[#EAE5DD] ${
          scrolled ? 'shadow-[0_2px_12px_rgba(28,25,23,0.05)]' : ''
        }`}
      >
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-2 sm:gap-4">
          {/* Logo */}
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-left group transition-transform active:scale-95 cursor-pointer shrink-0"
            aria-label="Menu Maps Home"
          >
            <MenuMapLogo size={32} className="shrink-0 sm:w-[36px] sm:h-[36px] group-hover:scale-105 transition-transform" />
            <span className="hd text-xl sm:text-[22px] font-bold tracking-tight text-[#1C1917]">
              Menu<span className="text-[#D8350F]">Maps</span>
            </span>
          </button>

          {/* Desktop Nav Links */}
          <nav aria-label="Main" className="hidden md:flex items-center gap-2 lg:gap-3">
            {navLinks.map((link) => {
              const normPath = (currentPath.split('?')[0].replace(/\/+$/, '') || '/').toLowerCase();
              const isNonRestaurant =
                normPath === '/' ||
                normPath === '/dishes' ||
                normPath.startsWith('/dishes/') ||
                normPath === '/dish-radar' ||
                normPath === '/cravings' ||
                normPath.startsWith('/food/') ||
                normPath.startsWith('/dish/') ||
                normPath === '/map' ||
                normPath === '/ask-map' ||
                normPath === '/search' ||
                normPath === '/guides' ||
                normPath.startsWith('/guides/') ||
                normPath === '/food-guides' ||
                normPath.startsWith('/food-guides/') ||
                normPath === '/about' ||
                normPath === '/contact' ||
                normPath === '/terms' ||
                normPath === '/privacy' ||
                normPath === '/list-cafe' ||
                normPath === '/bookmarks' ||
                normPath.startsWith('/owner') ||
                normPath === '/claim-verify' ||
                normPath === '/admin-secure-panel2010';
              const isActive =
                (link.path === '/restaurants' && (normPath === '/restaurants' || normPath === '/nearby' || normPath.startsWith('/restaurant/') || !isNonRestaurant)) ||
                (link.path === '/dishes' && (normPath === '/dishes' || normPath === '/dish-radar' || normPath === '/cravings' || normPath.startsWith('/food/') || normPath.startsWith('/dish/'))) ||
                (link.path === '/map' && (normPath === '/map' || normPath === '/ask-map')) ||
                (link.path === '/search' && normPath === '/search') ||
                (link.path === '/guides' && (normPath === '/guides' || normPath.startsWith('/guides/') || normPath === '/food-guides' || normPath.startsWith('/food-guides/')));

              return (
                <a
                  key={link.label}
                  href={link.path}
                  onClick={(e) => {
                    e.preventDefault();
                    handleLinkClick(link.path);
                  }}
                  className={`font-semibold text-[14px] px-3.5 py-2 rounded-full transition-all relative cursor-pointer ${
                    isActive
                      ? 'bg-[#FFF1ED] text-[#D8350F]'
                      : 'text-[#44403C] hover:text-[#1C1917] hover:bg-stone-100/80'
                  }`}
                >
                  {link.label}
                  {link.badge && (
                    <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[11px] font-bold bg-[#FF5A36] text-white">
                      {link.badge}
                    </span>
                  )}
                </a>
              );
            })}
          </nav>

          {/* Desktop Right Action: Location Detector + Search Icon */}
          <div className="hidden md:flex items-center gap-2.5">
            <button
              type="button"
              onClick={openLocationModal}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full text-sm font-semibold border border-[#E7E2DA] text-[#1C1917] bg-white hover:bg-stone-50 transition-all hover:scale-102 active:scale-95 cursor-pointer shadow-xs"
              title="Click to select Delhi neighborhood or detect live location"
            >
              <span className={`w-2 h-2 rounded-full ${currentLocation.isLiveGps ? 'bg-emerald-500 animate-pulse' : 'bg-[#FF5A36]'}`}></span>
              <span className="truncate max-w-[150px] font-bold">{displayLocation}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-60 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/search')}
              className="w-11 h-11 rounded-full flex items-center justify-center transition-all hover:scale-105 active:scale-95 text-[#1C1917] hover:bg-stone-100 bg-white border border-[#E7E2DA] shadow-xs cursor-pointer"
              title="Search nearby cafes, dishes and cravings"
              aria-label="Search dishes and cafes"
            >
              <Search className="w-4 h-4 text-[#1C1917]" />
            </button>
          </div>

          {/* Mobile Right Cluster (Clean Location Pill + Direct Search) */}
          <div className="flex md:hidden items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={openLocationModal}
              className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 sm:px-3 min-h-[40px] rounded-full border border-[#E7E2DA] text-[#1C1917] bg-white hover:bg-stone-50 transition-all active:scale-95 cursor-pointer shadow-xs"
              title="Change neighborhood or detect live location"
              aria-label={`Current location: ${displayLocation}. Tap to change`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${currentLocation.isLiveGps ? 'bg-emerald-500 animate-pulse' : 'bg-[#FF5A36]'}`}></span>
              <span className="truncate max-w-[95px] xs:max-w-[125px] sm:max-w-[140px]">{displayLocation}</span>
              <ChevronDown className="w-3 h-3 opacity-60 shrink-0" />
            </button>

            <button
              onClick={() => navigate('/search')}
              className="w-10 h-10 rounded-full flex items-center justify-center transition-colors active:scale-95 text-[#1C1917] hover:bg-stone-100 bg-white border border-[#E7E2DA] shadow-xs cursor-pointer"
              aria-label="Search dishes and cafes"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <LocationPickerModal />
    </>
  );
};
