import {
  formatStatusDecay,
  STATUS_EFFECT_REGISTRY,
} from '../engine/combat';
import type { StatusEffectId } from '../types';

export interface StatusVisualStyle {
  badgeClass: string;
  textClass: string;
}

/**
 * Single source of truth for status effect colors across unit badges,
 * inline card description triggers, and tooltip headings.
 */
export const STATUS_VISUAL_STYLES: Record<StatusEffectId, StatusVisualStyle> = {
  SHIELD: {
    badgeClass: 'bg-sky-900/70 text-sky-200 border border-sky-700/60',
    textClass: 'text-sky-300',
  },
  FORTIFIED: {
    badgeClass: 'bg-emerald-950/90 text-emerald-200 border border-emerald-700/60',
    textClass: 'text-emerald-300',
  },
  BARRICADE: {
    badgeClass: 'bg-emerald-950/90 text-emerald-200 border border-emerald-700/60',
    textClass: 'text-emerald-300',
  },
  SMOKE: {
    badgeClass: 'bg-stone-700 text-stone-100 border border-stone-500/60',
    textClass: 'text-stone-200',
  },
  MARKED: {
    badgeClass: 'bg-amber-950/90 text-amber-200 border border-amber-700/60',
    textClass: 'text-amber-300',
  },
  SUPPRESSED: {
    badgeClass: 'bg-rose-950/90 text-rose-200 border border-rose-700/60',
    textClass: 'text-rose-300',
  },
  STUNNED: {
    badgeClass: 'bg-rose-950/90 text-rose-200 border border-rose-700/60',
    textClass: 'text-rose-300',
  },
  SHREDDED: {
    badgeClass: 'bg-orange-950/90 text-orange-200 border border-orange-700/60',
    textClass: 'text-orange-300',
  },
  OVERHEAT: {
    badgeClass: 'bg-purple-950 text-purple-200 border border-purple-700/60',
    textClass: 'text-purple-300',
  },
  GRIDLOCK: {
    badgeClass: 'bg-purple-950 text-purple-200 border border-purple-700/60',
    textClass: 'text-purple-300',
  },
  EXHAUSTION: {
    badgeClass: 'bg-purple-950 text-purple-200 border border-purple-700/60',
    textClass: 'text-purple-300',
  },
};

interface StatusBadgeProps {
  statusId: StatusEffectId;
  value?: number;
  labelOverride?: string;
  className?: string;
  tooltipAlign?: 'left' | 'right';
}

export function StatusBadge({
  statusId,
  value,
  labelOverride,
  className,
  tooltipAlign = 'left',
}: StatusBadgeProps) {
  const def = STATUS_EFFECT_REGISTRY[statusId];
  const visual = STATUS_VISUAL_STYLES[statusId];
  const decayText = formatStatusDecay(def.decay);
  const titleText = `${def.name}: ${def.description} (${decayText})`;

  const displayLabel =
    labelOverride ??
    (value !== undefined ? `${def.name} (${value})` : def.name);

  return (
    <span
      data-testid={`status-badge-${statusId}`}
      title={titleText}
      className={`group relative inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] cursor-help ${className ?? visual.badgeClass}`}
    >
      <span>{displayLabel}</span>
      <span
        role="tooltip"
        data-testid={`status-tooltip-${statusId}`}
        className={`pointer-events-none invisible absolute bottom-full z-50 mb-1.5 w-56 rounded-md border border-amber-700/70 bg-stone-950 p-2 text-left font-sans text-[11px] leading-snug text-stone-200 opacity-0 shadow-2xl transition-opacity group-hover:visible group-hover:opacity-100 ${
          tooltipAlign === 'right' ? 'right-0' : 'left-0'
        }`}
      >
        <span className={`block font-bold ${visual.textClass}`}>
          {def.name}
          {value !== undefined ? ` (${value})` : ''}
        </span>
        <span className="mt-0.5 block text-stone-200">{def.description}</span>
        <span className="mt-1 block font-mono text-[10px] text-stone-400">
          {decayText}
        </span>
      </span>
    </span>
  );
}
