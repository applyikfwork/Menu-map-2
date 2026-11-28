import React from 'react';

interface DietaryMarkProps {
  variant: 'veg' | 'non_veg' | 'egg';
  size?: 'sm' | 'md';
  showLabel?: boolean;
  className?: string;
}

/**
 * Standard Indian FSSAI-style dietary classification mark (square border + inner dot/triangle).
 * Replaces inconsistent text emojis across cards, menus, and filter controls.
 */
export const DietaryMark: React.FC<DietaryMarkProps> = ({
  variant,
  size = 'sm',
  showLabel = false,
  className = '',
}) => {
  const boxSize = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const dotSize = size === 'sm' ? 'w-1.5 h-1.5' : 'w-2 h-2';

  const borderColor =
    variant === 'veg'
      ? 'border-[#15803D]'
      : variant === 'egg'
      ? 'border-[#D97706]'
      : 'border-[#B91C1C]';

  const fillColor =
    variant === 'veg'
      ? 'bg-[#15803D]'
      : variant === 'egg'
      ? 'bg-[#D97706]'
      : 'bg-[#B91C1C]';

  const label =
    variant === 'veg' ? 'Pure Veg' : variant === 'egg' ? 'Contains Egg' : 'Non-Veg';

  return (
    <span
      className={`inline-flex items-center gap-1.5 shrink-0 ${className}`}
      title={label}
      aria-label={label}
    >
      <span
        className={`${boxSize} rounded-[3px] border-[1.5px] ${borderColor} bg-white flex items-center justify-center shrink-0`}
      >
        {variant === 'non_veg' ? (
          <svg viewBox="0 0 10 10" className="w-2 h-2 fill-[#B91C1C]" aria-hidden="true">
            <polygon points="5,1.5 9,8.5 1,8.5" />
          </svg>
        ) : (
          <span className={`${dotSize} rounded-full ${fillColor}`} />
        )}
      </span>
      {showLabel && (
        <span className="text-[11px] font-semibold text-[#44403C]">{label}</span>
      )}
    </span>
  );
};
