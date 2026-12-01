import { MOD_BY_ID, UNIT_BY_ID } from '../../data';
import type { CardDefinition, LaneIndex } from '../../types';
import { getAlivePlayerUnits, isOrthogonallyAdjacent } from './grid';
import type { CombatState, CombatUnitState } from './types';

/**
 * PASSIVE_MASSED_FIRE:
 * Whenever a friendly unit fires down a lane, increment lane_fire_count[lane].
 * Quad-Flak Truck counts as 2 shots.
 * If lane_fire_count[lane] >= 2 in the same turn, that attack and all subsequent
 * attacks down that lane gain +2 Damage per shot beyond the 1st:
 *   1st shot => +0, 2nd shot => +2, 3rd shot => +4, etc.
 */
export function recordLeagueLaneFire(
  state: CombatState,
  lane: LaneIndex,
  sourceUnit: CombatUnitState,
): { state: CombatState; massedFireBonus: number } {
  if (state.faction_id !== 'faction_league') {
    return { state, massedFireBonus: 0 };
  }

  const shotIncrement = sourceUnit.unit_id === 'unit_lg_flaktruck' ? 2 : 1;
  const nextCounts: [number, number, number] = [
    state.lane_fire_count[0],
    state.lane_fire_count[1],
    state.lane_fire_count[2],
  ];
  nextCounts[lane] = nextCounts[lane] + shotIncrement;

  const currentCount = nextCounts[lane];
  const bonus = currentCount >= 2 ? (currentCount - 1) * 2 : 0;

  return {
    state: {
      ...state,
      lane_fire_count: nextCounts,
    },
    massedFireBonus: bonus,
  };
}

export function isMovementCard(card: CardDefinition): boolean {
  return card.effects.some((e) => e.type === 'MOVE' || e.type === 'SWAP');
}

/**
 * PASSIVE_RIGID_DOCTRINE (Part 1):
 * Moving a unit with tag ARMORED or ARTILLERY costs +1 CP unless:
 * - Card has IGNORE_RIGID_DOCTRINE keyword, OR
 * - Unit has mod_gyro_stabilizer, OR
 * - Unit is orthogonally adjacent to an alive Command Car (unit_lg_command).
 */
export function getRigidDoctrineMovePenalty(
  state: CombatState,
  card: CardDefinition,
  movingUnits: readonly CombatUnitState[],
): number {
  if (state.faction_id !== 'faction_league') {
    return 0;
  }
  if (!isMovementCard(card)) {
    return 0;
  }
  if (card.keywords.includes('IGNORE_RIGID_DOCTRINE')) {
    return 0;
  }

  const aliveCommands = getAlivePlayerUnits(state).filter(
    (u) => u.unit_id === 'unit_lg_command',
  );

  for (const unit of movingUnits) {
    const def = UNIT_BY_ID.get(unit.unit_id);
    if (!def) {
      continue;
    }
    const isHeavy =
      def.tags.includes('ARMORED') || def.tags.includes('ARTILLERY');
    if (!isHeavy) {
      continue;
    }

    const mod = unit.mod_id ? MOD_BY_ID.get(unit.mod_id) : undefined;
    if (mod?.ignores_rigid_doctrine) {
      continue;
    }

    const adjacentToCommand = aliveCommands.some((cmd) =>
      isOrthogonallyAdjacent(cmd.position, unit.position),
    );
    if (adjacentToCommand) {
      continue;
    }

    return 1;
  }

  return 0;
}

export const RIGID_DOCTRINE_FLANK_BONUS = 3;

/**
 * PASSIVE_RIGID_DOCTRINE (Part 2 — Rigid Frontline):
 * Because League doctrine relies on unbroken front-to-back formations,
 * enemy Enfilade Flank Shots (firing through an empty lane into ROW_REAR)
 * deal +3 bonus damage.
 */
export function getRigidDoctrineFlankDamageBonus(
  state: Pick<CombatState, 'faction_id'>,
): number {
  if (state.faction_id !== 'faction_league') {
    return 0;
  }
  return RIGID_DOCTRINE_FLANK_BONUS;
}
