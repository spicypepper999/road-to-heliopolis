import {
  formatStatusDecay,
  STATUS_EFFECT_REGISTRY,
} from '../engine/combat';
import type { StatusEffectId, StatusEffectInstance } from '../types';
import { StatusEffectIcon } from './icons/DieselIcons';
import { PortalTooltip } from './PortalTooltip';

export interface StatusVisualStyle {
  badgeClass: string;
  textClass: string;
  shortCode: string;
}

/**
 * Single source of truth for status effect colors across unit badges,
 * inline card description triggers, and tooltip headings.
 */
export const STATUS_VISUAL_STYLES: Record<StatusEffectId, StatusVisualStyle> = {
  SHIELD: {
    badgeClass: 'bg-sky-950/90 text-sky-200 border border-sky-500/80 shadow-sm',
    textClass: 'text-sky-300',
    shortCode: 'SHD',
  },
  FORTIFIED: {
    badgeClass: 'bg-emerald-950/95 text-emerald-200 border border-emerald-500/80 shadow-sm',
    textClass: 'text-emerald-300',
    shortCode: 'FORT',
  },
  BARRICADE: {
    badgeClass: 'bg-emerald-950/95 text-emerald-200 border border-teal-400/80 shadow-sm',
    textClass: 'text-emerald-300',
    shortCode: 'BARR',
  },
  SMOKE: {
    badgeClass: 'bg-stone-800/95 text-stone-100 border border-stone-400/80 shadow-sm',
    textClass: 'text-stone-200',
    shortCode: 'SMK',
  },
  MARKED: {
    badgeClass: 'bg-amber-950/95 text-amber-200 border border-amber-400/85 shadow-sm',
    textClass: 'text-amber-300',
    shortCode: 'MRK',
  },
  SUPPRESSED: {
    badgeClass: 'bg-rose-950/95 text-rose-200 border border-rose-500/85 shadow-sm',
    textClass: 'text-rose-300',
    shortCode: 'SUPP',
  },
  STUNNED: {
    badgeClass: 'bg-rose-950/95 text-rose-100 border border-red-400/90 shadow-sm',
    textClass: 'text-rose-300',
    shortCode: 'STUN',
  },
  SHREDDED: {
    badgeClass: 'bg-orange-950/95 text-orange-200 border border-orange-500/85 shadow-sm',
    textClass: 'text-orange-300',
    shortCode: 'SHRD',
  },
  OVERHEAT: {
    badgeClass: 'bg-purple-950/95 text-purple-200 border border-orange-500/80 shadow-sm',
    textClass: 'text-purple-300',
    shortCode: 'HEAT',
  },
  GRIDLOCK: {
    badgeClass: 'bg-purple-950/95 text-purple-200 border border-purple-500/80 shadow-sm',
    textClass: 'text-purple-300',
    shortCode: 'LOCK',
  },
  EXHAUSTION: {
    badgeClass: 'bg-purple-950/95 text-purple-200 border border-purple-400/80 shadow-sm',
    textClass: 'text-purple-300',
    shortCode: 'EXH',
  },
};

interface StatusBadgeProps {
  statusId: StatusEffectId;
  value?: number;
  labelOverride?: string;
  compact?: boolean;
  size?: 'sm' | 'unit';
  className?: string;
  tooltipAlign?: 'left' | 'right';
}

export function StatusBadge({
  statusId,
  value,
  labelOverride,
  compact = false,
  size = 'sm',
  className,
}: StatusBadgeProps) {
  const def = STATUS_EFFECT_REGISTRY[statusId];
  const visual = STATUS_VISUAL_STYLES[statusId];
  const decayText = formatStatusDecay(def.decay);
  const titleText = `${def.name}: ${def.description} (${decayText})`;

  const isUnitSize = size === 'unit';
  const displayLabel =
    labelOverride ??
    (isUnitSize
      ? value !== undefined
        ? `${visual.shortCode} ${value}`
        : visual.shortCode
      : compact
        ? value !== undefined
          ? `${value}`
          : visual.shortCode
        : value !== undefined
          ? `${def.name} (${value})`
          : def.name);

  return (
    <PortalTooltip
      triggerTestId={`status-badge-${statusId}`}
      tooltipTestId={`status-tooltip-${statusId}`}
      title={titleText}
      triggerClassName={
        isUnitSize
          ? `relative inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px] sm:text-[11px] font-extrabold leading-none shadow-[0_2px_8px_rgba(0,0,0,0.85)] ring-1 ring-black/60 cursor-help ${className ?? visual.badgeClass}`
          : `relative inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none cursor-help ${className ?? visual.badgeClass}`
      }
      trigger={
        <>
          <StatusEffectIcon
            statusId={statusId}
            className={
              isUnitSize
                ? 'h-4 w-4 sm:h-5 sm:w-5 shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]'
                : 'h-3.5 w-3.5 shrink-0'
            }
          />
          <span>{displayLabel}</span>
        </>
      }
      content={
        <>
          <span className={`flex items-center gap-1.5 font-bold ${visual.textClass}`}>
            <StatusEffectIcon statusId={statusId} className="h-4 w-4 shrink-0" />
            <span>
              {def.name}
              {value !== undefined ? ` (${value})` : ''}
            </span>
          </span>
          <span className="mt-1 block text-stone-200">{def.description}</span>
          <span className="mt-1 block font-mono text-[10px] text-stone-400">
            {decayText}
          </span>
        </>
      }
    />
  );
}

interface UnitStatusOverlayProps {
  side: 'PLAYER' | 'ENEMY';
  statuses: readonly StatusEffectInstance[];
  smoked?: boolean;
}

/**
 * Diegetic on-unit and on-tile status visual indicators so players can read
 * tactical conditions (SMOKE, MARKED, SUPPRESSED, STUNNED, SHREDDED, FORTIFIED, BARRICADE)
 * directly on the battlefield without needing to hover every badge.
 */
export function UnitStatusOverlay({
  side,
  statuses,
  smoked = false,
}: UnitStatusOverlayProps) {
  const has = (id: StatusEffectId) => statuses.some((s) => s.id === id);
  const isMarked = has('MARKED');
  const isSuppressed = has('SUPPRESSED');
  const isStunned = has('STUNNED');
  const isShredded = has('SHREDDED');
  const isFortified = has('FORTIFIED');
  const isBarricade = has('BARRICADE');

  if (
    !smoked &&
    !isMarked &&
    !isSuppressed &&
    !isStunned &&
    !isShredded &&
    !isFortified &&
    !isBarricade
  ) {
    return null;
  }

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-md"
      aria-hidden="true"
    >
      {/* Tile SMOKE billowing haze */}
      {smoked && (
        <div
          data-testid="tile-smoke-overlay"
          className="smoke-tile-cloud absolute inset-0 bg-[radial-gradient(circle_at_30%_60%,rgba(168,162,158,0.58),transparent_60%),radial-gradient(circle_at_70%_45%,rgba(120,113,108,0.54),transparent_64%)]"
        />
      )}

      {/* FORTIFIED / BARRICADE front-edge steel guard glow */}
      {(isFortified || isBarricade) && (
        <div
          data-testid="unit-fortified-overlay"
          className={`absolute top-2 bottom-2 w-1.5 rounded-full bg-gradient-to-b from-emerald-300 via-teal-400 to-emerald-600 shadow-[0_0_8px_rgba(16,185,129,0.75)] ${
            side === 'PLAYER' ? 'right-1' : 'left-1'
          }`}
        />
      )}

      {/* SUPPRESSED crimson pinned-fire top caution bar */}
      {isSuppressed && (
        <div
          data-testid="unit-suppressed-overlay"
          className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-rose-500 to-transparent shadow-[0_0_8px_rgba(244,63,94,0.8)]"
        />
      )}

      {/* MARKED pulsing amber-crimson laser crosshair over sprite center */}
      {isMarked && (
        <div
          data-testid="unit-marked-overlay"
          className="status-marked-reticle absolute inset-0 flex items-center justify-center"
        >
          <svg
            viewBox="0 0 64 64"
            className="h-14 w-14 opacity-90"
            fill="none"
          >
            <circle cx="32" cy="32" r="20" stroke="#fbbf24" strokeWidth="2.4" strokeDasharray="6 4" />
            <circle cx="32" cy="32" r="6" stroke="#ef4444" strokeWidth="2.2" />
            <path d="M32 6v10M32 48v10M6 32h10M48 32h10" stroke="#fde68a" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {/* STUNNED hazard sparks */}
      {isStunned && (
        <div
          data-testid="unit-stunned-overlay"
          className="absolute inset-0 flex items-center justify-center bg-rose-950/25"
        >
          <StatusEffectIcon
            statusId="STUNNED"
            className="h-9 w-9 animate-pulse"
          />
        </div>
      )}

      {/* SHREDDED cracked armor corner spark */}
      {isShredded && (
        <div
          data-testid="unit-shredded-overlay"
          className="absolute bottom-7 right-2 flex items-center justify-center"
        >
          <StatusEffectIcon
            statusId="SHREDDED"
            className="h-5 w-5"
          />
        </div>
      )}
    </div>
  );
}
