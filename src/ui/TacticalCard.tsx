import { motion } from 'framer-motion';
import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { CardDefinition } from '../types';
import { getCardArtPath } from './assets';
import { CARD_UNIT_TAG_STYLES, CardDescription } from './CardDescription';
import { AmmoIcon, FuelIcon, StatusEffectIcon } from './icons/DieselIcons';
import { classifyCardSwipeGesture } from './useMobileLayout';

interface TacticalCardProps {
  def: CardDefinition;
  upgraded?: boolean;
  effectiveCpCost: number | null;
  effectiveAmmoCost: number;
  matchingUnits: string[];
  isSelected: boolean;
  isHovered: boolean;
  disabled: boolean;
  disabledReason?: string;
  fanIndex: number;
  fanTotal: number;
  compact?: boolean;
  draggable?: boolean;
  isDragging?: boolean;
  showConfirmCheckmark?: boolean;
  onSelect: () => void;
  onDisabledTap?: () => void;
  onConfirmActivate?: () => void;
  onDragStart?: (e: DragEvent<HTMLButtonElement>) => void;
  onDragEnd?: () => void;
  onTouchDragStart?: (clientX: number, clientY: number) => void;
  onTouchDragMove?: (clientX: number, clientY: number) => void;
  onTouchDragEnd?: (clientX: number, clientY: number) => void;
  onTouchDragCancel?: () => void;
  onHoverStart: () => void;
  onHoverEnd: () => void;
}

const STATUS_CARD_THEMES: Record<
  string,
  { border: string; badge: 'OVERHEAT' | 'GRIDLOCK' | 'EXHAUSTION' }
> = {
  card_overheat: {
    border: 'border-orange-500/90 shadow-[0_0_16px_rgba(249,115,22,0.45)]',
    badge: 'OVERHEAT',
  },
  card_gridlock: {
    border: 'border-purple-500/90 shadow-[0_0_16px_rgba(168,85,247,0.45)]',
    badge: 'GRIDLOCK',
  },
  card_exhaustion: {
    border: 'border-fuchsia-600/80 shadow-[0_0_14px_rgba(192,38,211,0.35)]',
    badge: 'EXHAUSTION',
  },
};

const AutoFitCardDescription = memo(function AutoFitCardDescription({
  text,
  compact = false,
}: {
  text: string;
  compact?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const lastFitKeyRef = useRef<string>('');

  useLayoutEffect(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) {
      return;
    }

    const fit = () => {
      const boxH = container.clientHeight;
      const boxW = container.clientWidth;
      if (boxH <= 0 || boxW <= 0) {
        return;
      }

      const fitKey = `${text}|${compact ? 'c' : 'd'}|${boxW}x${boxH}`;
      if (lastFitKeyRef.current === fitKey) {
        return;
      }
      lastFitKeyRef.current = fitKey;

      const baseMax = compact
        ? 10.5
        : Math.min(14, Math.max(11.5, boxW / 13.2));
      const minSize = compact ? 7.25 : 8.25;
      const startMax =
        text.length <= 36
          ? baseMax
          : text.length <= 75
            ? baseMax - 0.75
            : baseMax - 1.5;

      const applySize = (size: number) => {
        content.style.fontSize = `${size}px`;
        content.style.lineHeight =
          size <= 8.5 ? '1.12' : size <= 10 ? '1.15' : '1.24';
      };

      // Fast path: try ideal starting size first (1 layout read)
      applySize(startMax);
      if (content.scrollHeight <= boxH + 0.5) {
        return;
      }

      // Binary search between minSize and startMax (at most 4 layout reads instead of 20)
      let lo = minSize;
      let hi = startMax;
      let best = minSize;
      for (let i = 0; i < 4; i++) {
        const mid = (lo + hi) * 0.5;
        applySize(mid);
        if (content.scrollHeight <= boxH + 0.5) {
          best = mid;
          lo = mid;
        } else {
          hi = mid;
        }
      }
      applySize(Math.round(best * 4) / 4);
    };

    fit();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => fit());
      observer.observe(container);
      return () => observer.disconnect();
    }
    return undefined;
  }, [text, compact]);

  return (
    <div
      ref={containerRef}
      data-testid="card-description-fit-box"
      className={`flex flex-1 min-h-0 overflow-hidden ${
        compact ? 'items-start' : 'items-center'
      }`}
    >
      <div ref={contentRef} className="w-full text-stone-200">
        <CardDescription text={text} className="text-inherit leading-inherit" />
      </div>
    </div>
  );
});

export const TacticalCard = memo(function TacticalCard({
  def,
  upgraded = false,
  effectiveCpCost,
  effectiveAmmoCost,
  matchingUnits,
  isSelected,
  isHovered,
  disabled,
  disabledReason,
  fanIndex,
  fanTotal,
  compact = false,
  draggable = false,
  isDragging = false,
  showConfirmCheckmark = false,
  onSelect,
  onDisabledTap,
  onConfirmActivate,
  onDragStart,
  onDragEnd,
  onTouchDragStart,
  onTouchDragMove,
  onTouchDragEnd,
  onTouchDragCancel,
  onHoverStart,
  onHoverEnd,
}: TacticalCardProps) {
  const [artFailed, setArtFailed] = useState(false);
  const touchGestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    mode: 'pending' | 'drag' | 'scroll';
  } | null>(null);
  const suppressNextClickRef = useRef(false);

  const tagStyle = CARD_UNIT_TAG_STYLES[def.unit_tag];
  const artPath = getCardArtPath(def.id, def.unit_tag);
  const statusTheme = STATUS_CARD_THEMES[def.id];
  const isDeadWeight = def.id === 'card_dead_weight';

  // Subtle Slay-the-Spire style fan arc (flattened in compact mobile carousel for clean swiping)
  const mid = (fanTotal - 1) / 2;
  const offset = fanIndex - mid;
  const maxAngle = compact ? 0 : Math.min(3.5, 13 / Math.max(1, fanTotal));
  const rotateDeg = isSelected || isHovered ? 0 : offset * maxAngle;
  const arcDropY = compact
    ? isSelected
      ? -10
      : 0
    : isSelected
      ? -16
      : isHovered
        ? -10
        : Math.abs(offset) * Math.abs(offset) * 1.4;

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') {
      return;
    }
    if (disabled || !onTouchDragStart) {
      return;
    }
    touchGestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      mode: 'pending',
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const gesture = touchGestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) {
      return;
    }
    if (gesture.mode === 'scroll') {
      return;
    }
    if (gesture.mode === 'pending') {
      const nextMode = classifyCardSwipeGesture(
        e.clientX - gesture.startX,
        e.clientY - gesture.startY,
        14,
      );
      if (nextMode === 'pending') {
        return;
      }
      gesture.mode = nextMode;
      if (nextMode === 'drag') {
        suppressNextClickRef.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if capture is unsupported in synthetic tests
        }
        onTouchDragStart?.(e.clientX, e.clientY);
      }
      return;
    }
    e.preventDefault();
    onTouchDragMove?.(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const gesture = touchGestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) {
      return;
    }
    touchGestureRef.current = null;
    if (gesture.mode === 'drag') {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      onTouchDragEnd?.(e.clientX, e.clientY);
    }
  };

  const handlePointerCancel = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const gesture = touchGestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) {
      return;
    }
    touchGestureRef.current = null;
    if (gesture.mode === 'drag') {
      onTouchDragCancel?.();
    }
  };

  const borderClass = isSelected
    ? 'border-amber-300 ring-2 ring-amber-300/90 shadow-[0_0_26px_rgba(251,191,36,0.6)]'
    : statusTheme
      ? statusTheme.border
      : isDeadWeight
        ? 'border-stone-700 grayscale'
        : upgraded && !disabled
          ? 'border-emerald-400/90 hover:border-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.28)]'
          : !disabled
            ? 'border-[#8f7145] hover:border-amber-400'
            : 'border-stone-700/80';

  return (
    <motion.div
      initial={{ opacity: 0, y: 36, scale: 0.9 }}
      animate={{
        opacity: isDragging ? 0.55 : disabled && !isSelected ? 0.62 : 1,
        y: arcDropY,
        rotate: rotateDeg,
        scale: isSelected ? 1.06 : isHovered ? 1.03 : 1,
      }}
      exit={{ opacity: 0, y: -32, scale: 0.86 }}
      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      style={{
        zIndex: isSelected ? 40 : isHovered ? 35 : 10 + fanIndex,
      }}
      className="relative shrink-0"
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
    >
      {disabled && isHovered && disabledReason && (
        <div
          role="tooltip"
          data-testid={`card-disabled-reason-${def.id}`}
          className="pointer-events-none absolute -top-11 left-1/2 z-50 w-52 -translate-x-1/2 rounded border border-rose-500/80 bg-stone-950/95 px-2.5 py-1.5 text-center font-mono text-[10px] leading-snug text-rose-200 shadow-2xl"
        >
          {disabledReason}
        </div>
      )}
      {isSelected && showConfirmCheckmark && !disabled && onConfirmActivate && (
        <button
          type="button"
          data-testid="confirm-activate-card-btn"
          onClick={(e) => {
            e.stopPropagation();
            onConfirmActivate();
          }}
          title={`Activate ${def.name}${upgraded ? '+' : ''}`}
          aria-label={`Activate ${def.name}${upgraded ? '+' : ''}`}
          className={`absolute z-50 flex items-center justify-center rounded-full border-2 border-emerald-200 bg-gradient-to-b from-emerald-500 to-emerald-700 font-black text-stone-950 shadow-[0_0_18px_rgba(16,185,129,0.8)] transition hover:scale-110 hover:brightness-110 active:scale-95 cursor-pointer ${
            compact
              ? 'right-0.5 top-0.5 h-6 w-6 text-xs'
              : '-top-5 left-1/2 h-9 w-9 -translate-x-1/2 text-lg'
          }`}
        >
          ✓
        </button>
      )}
      <button
        type="button"
        data-testid={`hand-card-${def.id}`}
        aria-disabled={disabled}
        title={disabled && disabledReason ? disabledReason : undefined}
        draggable={draggable && !disabled && !compact}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onClick={() => {
          if (suppressNextClickRef.current) {
            suppressNextClickRef.current = false;
            return;
          }
          if (disabled) {
            onDisabledTap?.();
            return;
          }
          onSelect();
        }}
        className={`tactical-card-frame relative flex flex-col justify-between rounded-lg border-2 text-left transition-colors ${
          compact
            ? 'h-[92px] w-[118px] p-1'
            : 'h-[clamp(204px,28vh,292px)] w-[clamp(166px,21.5vh,228px)] p-2'
        } ${borderClass} ${
          disabled
            ? 'cursor-not-allowed'
            : draggable
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-pointer'
        }`}
      >
        {/* Top-left Protruding Brass CP Cost Dial */}
        <div
          data-testid={`card-cp-cost-${def.id}`}
          className={`absolute z-20 flex items-center justify-center rounded-full border-2 font-mono font-black shadow-lg transition-colors ${
            compact
              ? 'left-0.5 top-0.5 h-5 w-5 text-[10px]'
              : '-left-2.5 -top-2.5 h-8 w-8 text-sm'
          } ${
            effectiveCpCost === null
              ? 'border-stone-500 bg-stone-800 text-stone-400'
              : def.cp_cost !== null && effectiveCpCost > def.cp_cost
                ? 'border-rose-300 bg-gradient-to-b from-rose-600 to-rose-900 text-white'
                : def.cp_cost !== null && effectiveCpCost < def.cp_cost
                  ? 'border-emerald-300 bg-gradient-to-b from-emerald-600 to-emerald-900 text-white'
                  : isSelected
                    ? 'border-amber-200 bg-gradient-to-b from-amber-500 to-amber-800 text-stone-950'
                    : 'border-[#e6be70] bg-gradient-to-b from-[#6e5329] to-[#2e2212] text-amber-100'
          }`}
          title="Command Point Cost"
        >
          {effectiveCpCost === null ? '—' : effectiveCpCost}
        </div>

        {/* Resource Cost Chips (Top Right) */}
        {(effectiveAmmoCost > 0 || (def.resource_cost.fuel ?? 0) > 0) && (
          <div
            className={`absolute z-20 flex items-center gap-0.5 ${
              compact ? 'right-0.5 top-0.5' : '-right-1.5 -top-2 gap-1'
            }`}
          >
            {effectiveAmmoCost > 0 && (
              <span
                className="flex items-center gap-0.5 rounded-full border border-sky-400/80 bg-stone-950/95 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-200 shadow"
                title={`Costs ${effectiveAmmoCost} Ammo`}
              >
                <AmmoIcon className="h-3 w-3" />
                {effectiveAmmoCost}
              </span>
            )}
            {(def.resource_cost.fuel ?? 0) > 0 && (
              <span
                className="flex items-center gap-0.5 rounded-full border border-orange-400/80 bg-stone-950/95 px-1.5 py-0.5 font-mono text-[10px] font-bold text-orange-200 shadow"
                title={`Costs ${def.resource_cost.fuel} Fuel`}
              >
                <FuelIcon className="h-3 w-3" />
                {def.resource_cost.fuel}
              </span>
            )}
          </div>
        )}

        {/* Title Banner */}
        <div
          className={`mt-0.5 shrink-0 rounded border border-[#7c6340]/60 bg-gradient-to-r from-stone-900/95 via-[#352b20] to-stone-900/95 py-0.5 ${
            compact ? 'px-1.5 pl-4' : 'px-2 pl-5'
          }`}
        >
          <div
            className={`truncate font-bold tracking-tight ${
              compact ? 'text-[10px]' : 'text-[clamp(11px,1.45vh,14px)]'
            } ${upgraded ? 'text-emerald-300' : 'text-amber-100'}`}
          >
            {def.name}
            {upgraded ? '+' : ''}
          </div>
        </div>

        {/* Illustrated Card Art Window */}
        <div
          className={`relative w-full shrink-0 overflow-hidden rounded border border-[#755b39] bg-stone-900 ${
            compact ? 'my-0.5 h-[22px]' : 'my-1 h-[clamp(56px,8.4vh,94px)]'
          }`}
        >
          {artPath && !artFailed ? (
            <img
              src={artPath}
              alt=""
              draggable={false}
              decoding="async"
              onError={() => setArtFailed(true)}
              className="h-full w-full object-cover object-center select-none pointer-events-none"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-stone-800 via-[#382b1e] to-stone-950">
              {statusTheme ? (
                <StatusEffectIcon
                  statusId={statusTheme.badge}
                  className={compact ? 'h-5 w-5' : 'h-10 w-10'}
                />
              ) : (
                <span className={compact ? 'text-sm opacity-70' : 'text-2xl opacity-70'}>
                  {tagStyle.icon}
                </span>
              )}
            </div>
          )}

          {/* Unit Tag Ribbon */}
          <span
            className={`absolute bottom-0.5 left-0.5 rounded px-1 py-0.2 font-mono font-bold uppercase leading-tight shadow-sm ${
              compact ? 'text-[7.5px]' : 'px-1.5 text-[9px]'
            } ${tagStyle.badgeClass}`}
          >
            {tagStyle.label}
          </span>
          {statusTheme && (
            <span className="absolute right-1 top-1">
              <StatusEffectIcon statusId={statusTheme.badge} className="h-4 w-4" />
            </span>
          )}
        </div>

        {/* Auto-Fitting Description Box */}
        <div
          className={`flex min-h-0 flex-1 flex-col justify-between rounded border border-stone-800/90 bg-stone-950/92 ${
            compact ? 'gap-0.5 px-1.5 py-0.5' : 'gap-1 px-2 py-1.5'
          }`}
        >
          <AutoFitCardDescription text={def.description} compact={compact} />
          {!compact && (
            <div className="shrink-0 flex items-center justify-between gap-1 border-t border-stone-800/80 pt-0.5 font-mono text-[clamp(8.5px,1.1vh,10.5px)] text-amber-300/85">
              <span className="truncate">
                {matchingUnits.length > 0 ? matchingUnits.join(', ') : 'No unit'}
              </span>
            </div>
          )}
        </div>
      </button>
    </motion.div>
  );
});
