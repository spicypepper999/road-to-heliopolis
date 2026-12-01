import {
  formatStatusDecay,
  STATUS_EFFECT_REGISTRY,
} from '../engine/combat';
import type { StatusEffectId } from '../types';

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
  const decayText = formatStatusDecay(def.decay);
  const titleText = `${def.name}: ${def.description} (${decayText})`;

  const defaultStyle =
    statusId === 'SHIELD'
      ? 'bg-sky-900/70 text-sky-200 border border-sky-700/60'
      : statusId === 'SMOKE'
        ? 'bg-stone-700 text-stone-100 border border-stone-500/60'
        : statusId === 'FORTIFIED'
          ? 'bg-emerald-950/90 text-emerald-200 border border-emerald-700/60'
          : statusId === 'MARKED'
            ? 'bg-amber-950/90 text-amber-200 border border-amber-700/60'
            : statusId === 'SUPPRESSED' || statusId === 'STUNNED'
              ? 'bg-rose-950/90 text-rose-200 border border-rose-700/60'
              : 'bg-purple-950 text-purple-200 border border-purple-700/60';

  const displayLabel =
    labelOverride ??
    (value !== undefined ? `${statusId} (${value})` : statusId);

  return (
    <span
      data-testid={`status-badge-${statusId}`}
      title={titleText}
      className={`group relative inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] cursor-help ${className ?? defaultStyle}`}
    >
      <span>{displayLabel}</span>
      <span
        role="tooltip"
        data-testid={`status-tooltip-${statusId}`}
        className={`pointer-events-none invisible absolute bottom-full z-50 mb-1.5 w-56 rounded-md border border-amber-700/70 bg-stone-950 p-2 text-left font-sans text-[11px] leading-snug text-stone-200 opacity-0 shadow-2xl transition-opacity group-hover:visible group-hover:opacity-100 ${
          tooltipAlign === 'right' ? 'right-0' : 'left-0'
        }`}
      >
        <span className="block font-bold text-amber-300">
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
