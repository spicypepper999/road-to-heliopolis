import type { StatusEffectId, StatusEffectInstance } from '../../types';
import type { CombatEnemyState, CombatState, CombatUnitState } from './types';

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
  return {
    ...unit,
    shield: 0,
    temp_armor: 0,
    status_effects: decrementStatuses(unit.status_effects, ['FORTIFIED']),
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
