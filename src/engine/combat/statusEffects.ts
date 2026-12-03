import type {
  StatusDecayRule,
  StatusEffectDefinition,
  StatusEffectId,
  StatusEffectInstance,
} from '../../types';
import type { CombatEnemyState, CombatState, CombatUnitState } from './types';

export const STATUS_EFFECT_REGISTRY: Record<
  StatusEffectId,
  StatusEffectDefinition
> = {
  SHIELD: {
    id: 'SHIELD',
    name: 'Shield',
    target: 'UNIT',
    stacking: 'ADDITIVE',
    decay: 'OWNER_TURN_START_CLEAR',
    description: 'Absorbs incoming damage after Armor, before Hull.',
  },
  SUPPRESSED: {
    id: 'SUPPRESSED',
    name: 'Suppressed',
    target: 'UNIT',
    stacking: 'DURATION',
    decay: 'OWNER_TURN_END_DECREMENT',
    description: 'Outgoing attack damage reduced by 50% (rounded down).',
  },
  MARKED: {
    id: 'MARKED',
    name: 'Marked',
    target: 'UNIT',
    stacking: 'DURATION',
    decay: 'OWNER_TURN_END_DECREMENT',
    description: 'Incoming damage increased by 50% (rounded down).',
  },
  STUNNED: {
    id: 'STUNNED',
    name: 'Stunned',
    target: 'UNIT',
    stacking: 'DURATION',
    decay: 'OWNER_TURN_END_DECREMENT',
    description: 'Skips next intent / cannot be activated by cards.',
  },
  SHREDDED: {
    id: 'SHREDDED',
    name: 'Shredded',
    target: 'UNIT',
    stacking: 'ADDITIVE',
    decay: 'PERSISTS_COMBAT',
    description: 'Reduces effective Armor by stack count (minimum 0).',
  },
  SMOKE: {
    id: 'SMOKE',
    name: 'Smoke',
    target: 'TILE',
    stacking: 'DURATION',
    decay: 'ROUND_END_DECREMENT',
    description:
      'Unit on this tile cannot be targeted by DIRECT fire and cannot fire DIRECT attacks.',
  },
  FORTIFIED: {
    id: 'FORTIFIED',
    name: 'Fortified',
    target: 'UNIT',
    stacking: 'DURATION',
    decay: 'OWNER_TURN_START_DECREMENT',
    description: 'Unit directly behind in ROW_REAR takes 0 AoE damage.',
  },
  BARRICADE: {
    id: 'BARRICADE',
    name: 'Barricade',
    target: 'UNIT',
    stacking: 'ADDITIVE',
    decay: 'OWNER_TURN_START_CLEAR',
    description:
      'When an enemy in the same or adjacent lane fires upon any unit in this lane, deal stack count retaliation damage back to that attacker.',
  },
  OVERHEAT: {
    id: 'OVERHEAT',
    name: 'Overheat',
    target: 'CARD',
    stacking: 'NONE',
    decay: 'EXHAUSTED_WHEN_PLAYED',
    description:
      'Status card. 1 CP: Exhaust. If unplayed in hand at turn end, deals 2 Hull damage to a random friendly VEHICLE.',
  },
  GRIDLOCK: {
    id: 'GRIDLOCK',
    name: 'Gridlock',
    target: 'CARD',
    stacking: 'NONE',
    decay: 'EXHAUSTED_WHEN_PLAYED',
    description:
      'Status card. 1 CP: Exhaust. Prevents playing movement cards while in hand.',
  },
  EXHAUSTION: {
    id: 'EXHAUSTION',
    name: 'Exhaustion',
    target: 'CARD',
    stacking: 'NONE',
    decay: 'PERSISTS_COMBAT',
    description: 'Unplayable dead draw added when Supplies reach 0.',
  },
};

export function formatStatusDecay(decay: StatusDecayRule): string {
  switch (decay) {
    case 'OWNER_TURN_START_CLEAR':
      return "Clears at owner's turn start";
    case 'OWNER_TURN_START_DECREMENT':
      return "-1 at owner's turn start";
    case 'OWNER_TURN_END_DECREMENT':
      return "-1 at owner's turn end";
    case 'ROUND_END_DECREMENT':
      return '-1 at round end';
    case 'PERSISTS_COMBAT':
      return 'Persists for combat';
    case 'EXHAUSTED_WHEN_PLAYED':
      return 'Exhausted when played';
  }
}

export type StatusHolder = Pick<CombatUnitState, 'status_effects'> & {
  unit_id?: string;
};

export function getStatusStacks(
  holder: StatusHolder,
  statusId: StatusEffectId,
): number {
  const entry = holder.status_effects.find((s) => s.id === statusId);
  return entry ? entry.stacks : 0;
}

export function hasStatus(
  holder: StatusHolder,
  statusId: StatusEffectId,
): boolean {
  return getStatusStacks(holder, statusId) > 0;
}

export function applyStatusEffect(
  holder: StatusHolder,
  statusId: StatusEffectId,
  amount: number,
): StatusEffectInstance[] {
  if (amount <= 0) {
    return holder.status_effects;
  }
  // Ironclad Landship is immune to SUPPRESSED.
  if (statusId === 'SUPPRESSED' && holder.unit_id === 'unit_lg_landship') {
    return holder.status_effects;
  }

  const existing = holder.status_effects.find((s) => s.id === statusId);
  if (existing) {
    return holder.status_effects.map((s) =>
      s.id === statusId ? { ...s, stacks: s.stacks + amount } : s,
    );
  }
  return [...holder.status_effects, { id: statusId, stacks: amount }];
}

function decrementStatuses(
  effects: readonly StatusEffectInstance[],
  idsToDecrement: readonly StatusEffectId[],
): StatusEffectInstance[] {
  const result: StatusEffectInstance[] = [];
  for (const effect of effects) {
    if (idsToDecrement.includes(effect.id)) {
      const nextStacks = effect.stacks - 1;
      if (nextStacks > 0) {
        result.push({ ...effect, stacks: nextStacks });
      }
    } else {
      result.push(effect);
    }
  }
  return result;
}

/**
 * Owner Turn Start decay:
 * - Clears SHIELD to 0
 * - Decrements FORTIFIED by 1
 * - Clears temp_armor (for player units)
 */
export function decayPlayerTurnStartStatuses(
  unit: CombatUnitState,
): CombatUnitState {
  const withoutCleared = unit.status_effects.filter(
    (s) => s.id !== 'BARRICADE',
  );
  return {
    ...unit,
    shield: 0,
    temp_armor: 0,
    status_effects: decrementStatuses(withoutCleared, ['FORTIFIED']),
  };
}

/**
 * Owner Turn End decay:
 * - Decrements SUPPRESSED, MARKED, STUNNED by 1
 * - SHREDDED persists for the duration of combat
 */
export function decayUnitTurnEndStatuses<
  T extends CombatUnitState | CombatEnemyState,
>(unit: T): T {
  return {
    ...unit,
    status_effects: decrementStatuses(unit.status_effects, [
      'SUPPRESSED',
      'MARKED',
      'STUNNED',
    ]),
  };
}

/**
 * Enemy Turn Start decay:
 * - Clears SHIELD to 0
 * - Decrements FORTIFIED by 1
 */
export function decayEnemyTurnStartStatuses(
  enemy: CombatEnemyState,
): CombatEnemyState {
  return {
    ...enemy,
    shield: 0,
    status_effects: decrementStatuses(enemy.status_effects, ['FORTIFIED']),
  };
}

/**
 * Round End decay for tile statuses:
 * - Decrements SMOKE by 1 and removes expired tiles
 */
export function decayRoundEndTileStatuses(
  tileStatuses: CombatState['tile_statuses'],
): CombatState['tile_statuses'] {
  return tileStatuses
    .map((tile) => ({ ...tile, duration: tile.duration - 1 }))
    .filter((tile) => tile.duration > 0);
}
