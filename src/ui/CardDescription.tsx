import { MODS, UNIT_BY_ID } from '../data';
import { formatStatusDecay, STATUS_EFFECT_REGISTRY } from '../engine/combat';
import type { CardTag, UnitInstance } from '../types';
import { STATUS_VISUAL_STYLES } from './StatusBadge';

export interface CardUnitTagStyle {
  label: string;
  icon: string;
  badgeClass: string;
  accentBorderClass: string;
}

export const CARD_UNIT_TAG_STYLES: Record<CardTag, CardUnitTagStyle> = {
  ARMORED: {
    label: 'ARMORED',
    icon: '🛡',
    badgeClass: 'border border-amber-600/70 bg-amber-950/70 text-amber-200',
    accentBorderClass: 'border-l-4 border-l-amber-500',
  },
  INFANTRY: {
    label: 'INFANTRY',
    icon: '⚑',
    badgeClass: 'border border-emerald-600/70 bg-emerald-950/70 text-emerald-200',
    accentBorderClass: 'border-l-4 border-l-emerald-500',
  },
  ARTILLERY: {
    label: 'ARTILLERY',
    icon: '◎',
    badgeClass: 'border border-orange-600/70 bg-orange-950/70 text-orange-200',
    accentBorderClass: 'border-l-4 border-l-orange-500',
  },
  SUPPLY: {
    label: 'SUPPLY',
    icon: '▣',
    badgeClass: 'border border-yellow-600/70 bg-yellow-950/70 text-yellow-200',
    accentBorderClass: 'border-l-4 border-l-yellow-500',
  },
  VEHICLE: {
    label: 'VEHICLE',
    icon: '⚙',
    badgeClass: 'border border-sky-600/70 bg-sky-950/70 text-sky-200',
    accentBorderClass: 'border-l-4 border-l-sky-500',
  },
  CREW: {
    label: 'CREW',
    icon: '⚑',
    badgeClass: 'border border-teal-600/70 bg-teal-950/70 text-teal-200',
    accentBorderClass: 'border-l-4 border-l-teal-500',
  },
  SUPPORT: {
    label: 'SUPPORT',
    icon: '✦',
    badgeClass: 'border border-indigo-600/70 bg-indigo-950/70 text-indigo-200',
    accentBorderClass: 'border-l-4 border-l-indigo-500',
  },
  UNIVERSAL: {
    label: 'UNIVERSAL',
    icon: '✦',
    badgeClass: 'border border-stone-500/70 bg-stone-800 text-stone-100',
    accentBorderClass: 'border-l-4 border-l-stone-400',
  },
  STATUS: {
    label: 'STATUS',
    icon: '⚠',
    badgeClass: 'border border-rose-600/70 bg-rose-950/70 text-rose-200',
    accentBorderClass: 'border-l-4 border-l-rose-500',
  },
};

export function getMatchingUnitNames(
  unitTag: CardTag,
  roster: readonly Pick<UnitInstance, 'unit_id' | 'current_hull'>[],
  unitId?: string,
): string[] {
  if (unitId) {
    const uniqueDef = UNIT_BY_ID.get(unitId);
    const hasAlive = roster.some(
      (u) => u.current_hull > 0 && u.unit_id === unitId,
    );
    if (hasAlive && uniqueDef) {
      return [uniqueDef.name];
    }
    return uniqueDef ? [`${uniqueDef.name} (Unique)`] : [];
  }
  if (unitTag === 'UNIVERSAL') {
    return ['Any Unit'];
  }
  if (unitTag === 'STATUS') {
    return ['Status Card'];
  }
  const names: string[] = [];
  for (const unit of roster) {
    if (unit.current_hull <= 0) {
      continue;
    }
    const def = UNIT_BY_ID.get(unit.unit_id);
    if (def && def.tags.includes(unitTag)) {
      if (!names.includes(def.name)) {
        names.push(def.name);
      }
    }
  }
  return names;
}

interface TooltipEntry {
  displayLabel: string;
  title: string;
  description: string;
  textClass: string;
  footer?: string;
}

const KEYWORD_TOOLTIPS: Record<string, Omit<TooltipEntry, 'textClass'>> = {
  EXHAUST: {
    displayLabel: 'Exhaust',
    title: 'Exhaust',
    description: 'Removed from your deck for the remainder of this combat after being played.',
  },
  RETAIN: {
    displayLabel: 'Retain',
    title: 'Retain',
    description: 'Stays in your hand at the end of your turn instead of being discarded.',
  },
  POWER: {
    displayLabel: 'Power',
    title: 'Power',
    description: 'Grants a persistent buff for the rest of combat, then exhausts.',
  },
  'Massed Fire': {
    displayLabel: 'Massed Fire',
    title: 'Massed Fire',
    description:
      '2nd shot down the same lane this turn deals +2 damage, 3rd shot +4, stacking per additional shot.',
  },
  'Rigid Doctrine': {
    displayLabel: 'Rigid Doctrine',
    title: 'Rigid Doctrine',
    description:
      'Moving ARMORED or ARTILLERY units costs +1 CP unless ignored by a card, Gyro Stabilizer, or adjacent Command Car. Enemy Enfilade Flank Shots deal +3 bonus damage.',
  },
  armor_pierce: {
    displayLabel: 'Armor Pierce',
    title: 'Armor Pierce',
    description: 'Ignores this amount of target Armor when calculating damage.',
  },
  INCENDIARY: {
    displayLabel: 'Incendiary',
    title: 'Incendiary Damage',
    description:
      'Enemies killed by Incendiary damage burn their tanks and drop 0 Fuel salvage.',
  },
};

function buildTooltipMap(): Map<string, TooltipEntry> {
  const map = new Map<string, TooltipEntry>();

  for (const status of Object.values(STATUS_EFFECT_REGISTRY)) {
    const visual = STATUS_VISUAL_STYLES[status.id];
    const entry: TooltipEntry = {
      displayLabel: status.name,
      title: status.name,
      description: status.description,
      textClass: visual.textClass,
      footer: formatStatusDecay(status.decay),
    };
    map.set(status.id, entry);
    map.set(status.name, entry);
  }

  // Alias status card IDs in card descriptions
  const overheat = map.get('OVERHEAT');
  if (overheat) map.set('card_overheat', overheat);
  const gridlock = map.get('GRIDLOCK');
  if (gridlock) map.set('card_gridlock', gridlock);
  const exhaustion = map.get('EXHAUSTION');
  if (exhaustion) map.set('card_exhaustion', exhaustion);

  for (const mod of MODS) {
    const entry: TooltipEntry = {
      displayLabel: mod.name,
      title: `Mod: ${mod.name}`,
      description: mod.description,
      textClass: 'text-emerald-300',
      footer: `Allowed: ${mod.allowed_tags.join(', ')}`,
    };
    map.set(mod.id, entry);
    map.set(mod.name, entry);
  }

  for (const [key, entry] of Object.entries(KEYWORD_TOOLTIPS)) {
    map.set(key, { ...entry, textClass: 'text-cyan-300' });
  }

  return map;
}

const TOOLTIP_MAP = buildTooltipMap();

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Sort longest keys first so multi-word phrases ("Massed Fire", "Rigid Doctrine", "Reactive Plate") match before shorter tokens
const TOKEN_PATTERN = new RegExp(
  `\\b(${[...TOOLTIP_MAP.keys()]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegex)
    .join('|')})\\b`,
  'g',
);

interface CardDescriptionProps {
  text: string;
  className?: string;
}

/**
 * Renders card or mod description text with consistent Title Case labels and
 * semantic colors matching StatusBadge across all status effects, mods, and keywords.
 */
export function CardDescription({ text, className }: CardDescriptionProps) {
  const parts = text.split(TOKEN_PATTERN);

  return (
    <p className={className ?? 'text-[11px] leading-snug text-stone-300'}>
      {parts.map((part, idx) => {
        const entry = TOOLTIP_MAP.get(part);
        if (!entry) {
          return <span key={idx}>{part}</span>;
        }
        return (
          <span
            key={idx}
            data-testid={`card-tooltip-trigger-${entry.displayLabel}`}
            title={`${entry.title}: ${entry.description}${entry.footer ? ` (${entry.footer})` : ''}`}
            className={`group/tip relative inline-block cursor-help font-semibold underline decoration-dotted underline-offset-2 ${entry.textClass}`}
          >
            {entry.displayLabel}
            <span
              role="tooltip"
              data-testid={`card-tooltip-body-${entry.displayLabel}`}
              className="pointer-events-none invisible absolute bottom-full left-0 z-50 mb-1.5 w-52 rounded-md border border-amber-700/80 bg-stone-950 p-2 text-left font-sans text-[11px] font-normal leading-snug text-stone-200 opacity-0 shadow-2xl transition-opacity group-hover/tip:visible group-hover/tip:opacity-100"
            >
              <span className={`block font-bold ${entry.textClass}`}>
                {entry.title}
              </span>
              <span className="mt-0.5 block text-stone-200">
                {entry.description}
              </span>
              {entry.footer && (
                <span className="mt-1 block font-mono text-[10px] text-stone-400">
                  {entry.footer}
                </span>
              )}
            </span>
          </span>
        );
      })}
    </p>
  );
}
