import { memo, useEffect, useState } from 'react';
import { getSpriteAsset, type SilhouetteArchetype } from './assets';

interface UnitSpriteProps {
  id: string;
  side: 'PLAYER' | 'ENEMY';
  size?: 'sm' | 'battle';
  compact?: boolean;
  isVehicle?: boolean;
  className?: string;
}

function SilhouetteSvg({
  archetype,
  side,
  size,
  compact = false,
}: {
  archetype: SilhouetteArchetype;
  side: 'PLAYER' | 'ENEMY';
  size: 'sm' | 'battle';
  compact?: boolean;
}) {
  const fill = side === 'PLAYER' ? '#70784e' : '#8c3b2f';
  const stroke = side === 'PLAYER' ? '#e7c288' : '#fda4af';
  const dims =
    size === 'battle'
      ? compact
        ? 'h-9 w-16 sm:h-12 sm:w-20 shrink-0 sprite-grounded'
        : 'h-16 w-28 sm:h-20 sm:w-32 lg:h-24 lg:w-36 shrink-0 sprite-grounded'
      : 'h-7 w-14 shrink-0';

  switch (archetype) {
    case 'halftrack':
      return (
        <svg viewBox="0 0 64 32" className={dims} aria-hidden="true">
          <path d="M8 22 L12 12 L42 12 L52 18 L52 24 L8 24 Z" fill={fill} stroke={stroke} strokeWidth="1.5" />
          <rect x="26" y="7" width="12" height="5" fill={fill} stroke={stroke} strokeWidth="1.2" />
          <line x1="38" y1="9" x2="56" y2="9" stroke={stroke} strokeWidth="2.2" />
          <rect x="10" y="23" width="22" height="6" rx="3" fill="#292524" stroke={stroke} strokeWidth="1.2" />
          <circle cx="46" cy="26" r="4" fill="#292524" stroke={stroke} strokeWidth="1.2" />
        </svg>
      );
    case 'landship':
    case 'dreadnought':
      return (
        <svg viewBox="0 0 64 32" className={dims} aria-hidden="true">
          <polygon points="6,24 10,12 52,12 58,24" fill={fill} stroke={stroke} strokeWidth="1.5" />
          <rect x="20" y="6" width="22" height="7" fill={fill} stroke={stroke} strokeWidth="1.3" />
          <line x1="42" y1="9" x2="60" y2="7" stroke={stroke} strokeWidth="2.5" />
          <rect x="8" y="23" width="48" height="6" rx="3" fill="#292524" stroke={stroke} strokeWidth="1.2" />
        </svg>
      );
    case 'howitzer':
    case 'mortar':
      return (
        <svg viewBox="0 0 64 32" className={dims} aria-hidden="true">
          <path d="M12 24 L26 24 L32 16 L18 16 Z" fill={fill} stroke={stroke} strokeWidth="1.4" />
          <line x1="26" y1="18" x2="48" y2="5" stroke={stroke} strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="20" cy="25" r="4.5" fill="#292524" stroke={stroke} strokeWidth="1.3" />
          <line x1="8" y1="27" x2="40" y2="27" stroke={stroke} strokeWidth="1.5" />
        </svg>
      );
    case 'hauler':
      return (
        <svg viewBox="0 0 64 32" className={dims} aria-hidden="true">
          <rect x="6" y="10" width="32" height="14" rx="1.5" fill={fill} stroke={stroke} strokeWidth="1.5" />
          <path d="M38 14 L50 14 L55 20 L55 24 L38 24 Z" fill={fill} stroke={stroke} strokeWidth="1.4" />
          <line x1="14" y1="10" x2="14" y2="24" stroke={stroke} strokeWidth="1" />
          <line x1="26" y1="10" x2="26" y2="24" stroke={stroke} strokeWidth="1" />
          <circle cx="14" cy="26" r="3.8" fill="#292524" stroke={stroke} strokeWidth="1.2" />
          <circle cx="30" cy="26" r="3.8" fill="#292524" stroke={stroke} strokeWidth="1.2" />
          <circle cx="48" cy="26" r="3.8" fill="#292524" stroke={stroke} strokeWidth="1.2" />
        </svg>
      );
    case 'infantry':
    case 'sniper':
      return (
        <svg viewBox="0 0 64 32" className={dims} aria-hidden="true">
          <circle cx="20" cy="9" r="3.5" fill={fill} stroke={stroke} strokeWidth="1.2" />
          <path d="M14 27 L16 14 L24 14 L26 27 Z" fill={fill} stroke={stroke} strokeWidth="1.2" />
          <line x1="22" y1="16" x2="36" y2="14" stroke={stroke} strokeWidth="2" />
          <circle cx="42" cy="11" r="3.2" fill={fill} stroke={stroke} strokeWidth="1.2" />
          <path d="M37 27 L39 16 L45 16 L47 27 Z" fill={fill} stroke={stroke} strokeWidth="1.2" />
          <line x1="44" y1="18" x2="58" y2="16" stroke={stroke} strokeWidth="2" />
        </svg>
      );
    case 'turret':
      return (
        <svg viewBox="0 0 64 32" className={dims} aria-hidden="true">
          <polygon points="14,28 20,16 44,16 50,28" fill={fill} stroke={stroke} strokeWidth="1.5" />
          <rect x="22" y="9" width="20" height="8" rx="2" fill={fill} stroke={stroke} strokeWidth="1.4" />
          <line x1="42" y1="12" x2="58" y2="12" stroke={stroke} strokeWidth="2.5" />
        </svg>
      );
    case 'flak':
    case 'flamer':
    case 'rammer':
    case 'technical':
    case 'command':
    default:
      return (
        <svg viewBox="0 0 64 32" className={dims} aria-hidden="true">
          <path d="M10 23 L14 14 L38 14 L46 18 L54 19 L54 24 L10 24 Z" fill={fill} stroke={stroke} strokeWidth="1.4" />
          <line x1="24" y1="14" x2="40" y2="6" stroke={stroke} strokeWidth="2" />
          <circle cx="18" cy="26" r="4" fill="#292524" stroke={stroke} strokeWidth="1.2" />
          <circle cx="46" cy="26" r="4" fill="#292524" stroke={stroke} strokeWidth="1.2" />
        </svg>
      );
  }
}

// Keep vehicle idle-rumble logic available, disabled for now so sprites stay static.
const ENABLE_VEHICLE_IDLE_RUMBLE = false;

export const UnitSprite = memo(function UnitSprite({
  id,
  side,
  size = 'sm',
  compact = false,
  isVehicle = false,
  className,
}: UnitSpriteProps) {
  const asset = getSpriteAsset(id, side);
  // 0 = primary sprite, 1 = archetype fallback sprite, 2 = SVG silhouette
  const [stage, setStage] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    setStage(0);
  }, [id, side]);
  const facingClass = side === 'ENEMY' ? '-scale-x-100' : '';
  const motionClass =
    ENABLE_VEHICLE_IDLE_RUMBLE && isVehicle ? 'unit-idle-rumble' : '';

  const defaultImgClass =
    size === 'battle'
      ? compact
        ? 'relative z-10 h-full max-h-[clamp(30px,9.5vh,68px)] w-auto max-w-[92%] object-contain select-none pointer-events-none'
        : 'relative z-10 h-full max-h-[clamp(54px,10.5vh,116px)] w-auto max-w-[92%] object-contain select-none pointer-events-none'
      : 'h-7 w-14 object-contain select-none pointer-events-none';

  const activeSrc =
    stage === 0
      ? asset.spritePath
      : stage === 1 && asset.fallbackSpritePath
        ? asset.fallbackSpritePath
        : null;

  if (activeSrc) {
    return (
      <div className={`relative inline-flex h-full max-h-full items-end justify-center ${motionClass}`}>
        {size === 'battle' && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-1 left-1/2 h-3 w-[82%] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(24,14,6,0.58)_0%,rgba(24,14,6,0.22)_52%,transparent_76%)]"
          />
        )}
        <img
          src={activeSrc}
          alt={id}
          draggable={false}
          decoding="async"
          onError={() => {
            if (stage === 0 && asset.fallbackSpritePath) {
              setStage(1);
            } else {
              setStage(2);
            }
          }}
          className={`${className ?? defaultImgClass} ${facingClass}`}
        />
      </div>
    );
  }

  return (
    <span className={`relative inline-flex shrink-0 ${motionClass} ${facingClass}`}>
      {size === 'battle' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-1 left-1/2 h-3 w-[82%] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(24,14,6,0.52)_0%,transparent_75%)]"
        />
      )}
      <SilhouetteSvg
        archetype={asset.archetype}
        side={side}
        size={size}
        compact={compact}
      />
    </span>
  );
});
