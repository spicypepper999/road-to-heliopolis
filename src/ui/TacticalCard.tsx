import { motion } from 'framer-motion';
import { useState } from 'react';
import type { CardDefinition } from '../types';
import { getCardArtPath } from './assets';
import { CARD_UNIT_TAG_STYLES, CardDescription } from './CardDescription';
import { AmmoIcon, FuelIcon, StatusEffectIcon } from './icons/DieselIcons';

interface TacticalCardProps {
  def: CardDefinition;
  effectiveCpCost: number | null;
  effectiveAmmoCost: number;
  matchingUnits: string[];
  isSelected: boolean;
  isHovered: boolean;
  disabled: boolean;
  fanIndex: number;
  fanTotal: number;
  onSelect: () => void;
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

export function TacticalCard({
  def,
  effectiveCpCost,
  effectiveAmmoCost,
  matchingUnits,
  isSelected,
  isHovered,
  disabled,
  fanIndex,
  fanTotal,
  onSelect,
  onHoverStart,
  onHoverEnd,
}: TacticalCardProps) {
  const [artFailed, setArtFailed] = useState(false);
  const tagStyle = CARD_UNIT_TAG_STYLES[def.unit_tag];
  const artPath = getCardArtPath(def.id, def.unit_tag);
  const statusTheme = STATUS_CARD_THEMES[def.id];
  const isDeadWeight = def.id === 'card_dead_weight';

  // Subtle Slay-the-Spire style fan arc that scales nicely for 1..8+ cards
  const mid = (fanTotal - 1) / 2;
  const offset = fanIndex - mid;
  const maxAngle = Math.min(4.2, 16 / Math.max(1, fanTotal));
  const rotateDeg = isSelected || isHovered ? 0 : offset * maxAngle;
  const arcDropY = isSelected ? -18 : isHovered ? -12 : Math.abs(offset) * Math.abs(offset) * 1.8;

  const borderClass = isSelected
    ? 'border-amber-300 ring-2 ring-amber-300/90 shadow-[0_0_26px_rgba(251,191,36,0.6)]'
    : statusTheme
      ? statusTheme.border
      : isDeadWeight
        ? 'border-stone-700 grayscale'
        : !disabled
          ? 'border-[#8f7145] hover:border-amber-400'
          : 'border-stone-700/80';

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 36, scale: 0.9 }}
      animate={{
        opacity: disabled && !isSelected ? 0.62 : 1,
        y: arcDropY,
        rotate: rotateDeg,
        scale: isSelected ? 1.07 : isHovered ? 1.04 : 1,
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
      <button
        type="button"
        data-testid={`hand-card-${def.id}`}
        disabled={disabled}
        onClick={onSelect}
        className={`tactical-card-frame relative flex h-[clamp(146px,21vh,198px)] w-[clamp(118px,15.5vh,152px)] flex-col justify-between rounded-lg border-2 p-1.5 text-left transition-colors ${borderClass} ${
          disabled ? 'cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        {/* Top-left Protruding Brass CP Cost Dial */}
        <div
          data-testid={`card-cp-cost-${def.id}`}
          className={`absolute -left-2.5 -top-2.5 z-20 flex h-7 w-7 items-center justify-center rounded-full border-2 font-mono text-sm font-black shadow-lg transition-colors ${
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
          <div className="absolute -right-1.5 -top-2 z-20 flex items-center gap-1">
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
        <div className="mt-0.5 rounded bg-gradient-to-r from-stone-900/95 via-[#352b20] to-stone-900/95 px-2 py-0.5 pl-4 border border-[#7c6340]/60">
          <div className="truncate text-[11px] font-bold tracking-tight text-amber-100">
            {def.name}
          </div>
        </div>

        {/* Illustrated Card Art Window */}
        <div className="relative my-0.5 h-[clamp(44px,7.2vh,68px)] w-full shrink-0 overflow-hidden rounded border border-[#755b39] bg-stone-900">
          {artPath && !artFailed ? (
            <img
              src={artPath}
              alt=""
              draggable={false}
              onError={() => setArtFailed(true)}
              className="h-full w-full object-cover object-center select-none pointer-events-none"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-stone-800 via-[#382b1e] to-stone-950">
              {statusTheme ? (
                <StatusEffectIcon statusId={statusTheme.badge} className="h-9 w-9" />
              ) : (
                <span className="text-xl opacity-70">{tagStyle.icon}</span>
              )}
            </div>
          )}

          {/* Unit Tag Ribbon */}
          <span
            className={`absolute bottom-0.5 left-0.5 rounded px-1 py-0.2 font-mono text-[8px] font-bold uppercase leading-tight backdrop-blur-sm ${tagStyle.badgeClass}`}
          >
            {tagStyle.label}
          </span>
          {statusTheme && (
            <span className="absolute right-1 top-1">
              <StatusEffectIcon statusId={statusTheme.badge} className="h-4 w-4 drop-shadow" />
            </span>
          )}
        </div>

        {/* Description Box */}
        <div className="flex flex-1 flex-col justify-between rounded border border-stone-800/90 bg-stone-950/90 px-1.5 py-1">
          <CardDescription
            text={def.description}
            className="line-clamp-3 text-[10px] leading-snug text-stone-200"
          />
          <div className="mt-0.5 flex items-center justify-between gap-1 border-t border-stone-800/80 pt-0.5 font-mono text-[8.5px] text-amber-300/80">
            <span className="truncate">
              {matchingUnits.length > 0 ? matchingUnits.join(', ') : 'No unit'}
            </span>
          </div>
        </div>
      </button>
    </motion.div>
  );
}
