interface StickerArrowProps {
  direction: 'up' | 'down' | 'out';
  variant?: 'banner' | 'button' | 'white';
  className?: string;
}

/**
 * Animated TikTok-style die-cut sticker arrow with a crisp sticker edge,
 * soft drop shadow, continuous motion cue, and pulsing echo chevron.
 */
export function StickerArrow({
  direction,
  variant = 'banner',
  className = '',
}: StickerArrowProps) {
  const isUp = direction === 'up';
  const isDown = direction === 'down';
  const isWhite = variant === 'white';
  const isButton = variant === 'button';

  // Bold, chunky rounded arrow silhouettes (32x32 viewBox)
  const upPath =
    'M16 5.5 L26 16.5 H19.6 V25 C19.6 25.9 18.9 26.6 18 26.6 H14 C13.1 26.6 12.4 25.9 12.4 25 V16.5 H6 L16 5.5 Z';
  const downPath =
    'M16 26.5 L6 15.5 H12.4 V7 C12.4 6.1 13.1 5.4 14 5.4 H18 C18.9 5.4 19.6 6.1 19.6 7 V15.5 H26 L16 26.5 Z';
  const rightPath =
    'M26.5 16 L15.5 6 V12.4 H7 C6.1 12.4 5.4 13.1 5.4 14 V18 C5.4 18.9 6.1 19.6 7 19.6 H15.5 V26 L26.5 16 Z';

  // Echo chevron trail ahead of the sticker
  const upTrailPath = 'M10 10.5 L16 4.5 L22 10.5';
  const downTrailPath = 'M10 21.5 L16 27.5 L22 21.5';
  const rightTrailPath = 'M21.5 10 L27.5 16 L21.5 22';

  const d = isUp ? upPath : isDown ? downPath : rightPath;
  const trailD = isUp ? upTrailPath : isDown ? downTrailPath : rightTrailPath;

  const animClass = isUp
    ? 'animate-tiktok-up'
    : isDown
    ? 'animate-tiktok-down'
    : 'animate-tiktok-out';
  const trailAnimClass = isUp
    ? 'animate-tiktok-trail-up'
    : isDown
    ? 'animate-tiktok-trail-down'
    : 'animate-tiktok-trail-out';

  const outerStroke = isWhite ? 'rgba(9,9,11,0.55)' : '#ffffff';
  const outerFill = isWhite ? 'rgba(9,9,11,0.55)' : '#ffffff';
  const coreFill = isWhite ? '#ffffff' : '#f43f5e';
  const innerStroke = isWhite ? '#f4f4f5' : '#ffe4e6';
  const trailColor = isWhite || isButton ? '#ffffff' : '#fb7185';
  const shadowClass = isWhite
    ? 'drop-shadow-[0_3px_6px_rgba(0,0,0,0.65)]'
    : isButton
    ? 'drop-shadow-[0_2px_4px_rgba(9,9,11,0.55)]'
    : 'drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]';

  return (
    <span
      dir="ltr"
      className={`relative inline-flex items-center justify-center shrink-0 overflow-visible pointer-events-none select-none ${className}`}
    >
      {/* Animated pulsing echo chevron layer */}
      <svg
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className={`absolute inset-0 w-full h-full pointer-events-none select-none overflow-visible ${trailAnimClass}`}
      >
        <path
          d={trailD}
          stroke={trailColor}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {/* Main die-cut animated sticker arrow */}
      <svg
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className={`relative w-full h-full pointer-events-none select-none overflow-visible ${shadowClass} ${animClass}`}
      >
        {/* Outer die-cut sticker edge */}
        <path
          d={d}
          fill={outerFill}
          stroke={outerStroke}
          strokeWidth={isWhite ? '4.2' : '5'}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {/* Crisp sticker core */}
        <path
          d={d}
          fill={coreFill}
          stroke={innerStroke}
          strokeWidth="0.6"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
