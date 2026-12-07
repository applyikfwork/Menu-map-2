import React from 'react';
import { Home, UtensilsCrossed, Flame, MapPin } from 'lucide-react';

interface MobileBottomNavProps {
  currentPath: string;
  navigate: (path: string) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ currentPath, navigate }) => {
  const normPath = (currentPath.split('?')[0].replace(/\/+$/, '') || '/').toLowerCase();
  const isHome = normPath === '/';
  const isMap = normPath === '/map' || normPath === '/ask-map';
  const isDishes = normPath === '/dishes' || normPath === '/dish-radar' || normPath === '/cravings' || normPath.startsWith('/dishes/') || normPath.startsWith('/food/') || normPath.startsWith('/dish/');
  const isOtherNonRest =
    isHome || isMap || isDishes || normPath === '/search' || normPath.startsWith('/guides') || normPath.startsWith('/food-guides') ||
    normPath === '/about' || normPath === '/contact' || normPath === '/terms' || normPath === '/privacy' || normPath === '/list-cafe' ||
    normPath === '/bookmarks' || normPath.startsWith('/owner') || normPath === '/claim-verify' || normPath === '/admin-secure-panel2010';
  const isRestaurants =
    normPath === '/restaurants' || normPath.startsWith('/restaurant/') || normPath === '/nearby' || !isOtherNonRest;

  const navItems = [
    {
      label: 'Home',
      icon: Home,
      path: '/',
      active: isHome,
    },
    {
      label: 'Cafes',
      icon: UtensilsCrossed,
      path: '/restaurants',
      active: isRestaurants,
    },
    {
      label: 'Cafe Map',
      icon: MapPin,
      path: '/map',
      active: isMap,
    },
    {
      label: 'Dishes',
      icon: Flame,
      path: '/dishes',
      active: isDishes,
    },
  ];

  return (
    <nav
      aria-label="Mobile Navigation Bar"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FAF8F5]/95 backdrop-blur-md border-t border-[#E7E2DA] flex items-center justify-around px-2 shadow-[0_-4px_24px_rgba(0,0,0,0.08)]"
      style={{
        paddingTop: '6px',
        paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
      }}
    >
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.label}
            onClick={() => navigate(item.path)}
            className={`flex-1 flex flex-col items-center justify-center gap-1 py-1 px-2 min-h-[48px] text-[11px] font-bold transition-all active:scale-95 relative cursor-pointer ${
              item.active
                ? 'text-[#D8350F]'
                : 'text-[#78716C] hover:text-[#1C1917]'
            }`}
          >
            <Icon className="w-5 h-5 stroke-[2.2]" />
            <span>{item.label}</span>
            {item.active && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#D8350F] -mt-0.5" />
            )}
          </button>
        );
      })}
    </nav>
  );
};
