import { ENEMY_BY_ID, UNIT_BY_ID } from '../../data';
import type {
  GridSide,
  LaneIndex,
  RelativeTileCoordinate,
  RowIndex,
  TargetingMode,
} from '../../types';
import { hasStatus } from './statusEffects';
import type {
  CombatEnemyState,
  CombatState,
  CombatUnitState,
  DirectTargetResolution,
} from './types';

export const ROW_FRONT: RowIndex = 0;
export const ROW_REAR: RowIndex = 1;

export function isInBounds(lane: number, row: number): boolean {
  return lane >= 0 && lane <= 2 && row >= 0 && row <= 1;
}

export function isOrthogonallyAdjacent(
  a: RelativeTileCoordinate,
  b: RelativeTileCoordinate,
): boolean {
  const dist = Math.abs(a.lane - b.lane) + Math.abs(a.row - b.row);
  return dist === 1;
}

export function isAdjacentIncludingDiagonal(
  a: RelativeTileCoordinate,
  b: RelativeTileCoordinate,
): boolean {
  const dLane = Math.abs(a.lane - b.lane);
  const dRow = Math.abs(a.row - b.row);
  return dLane <= 1 && dRow <= 1 && dLane + dRow > 0;
}

export function getAlivePlayerUnits(state: CombatState): CombatUnitState[] {
  return state.player_units.filter((u) => u.current_hull > 0);
}

export function getAliveEnemyUnits(state: CombatState): CombatEnemyState[] {
  return state.enemy_units.filter((e) => e.current_hull > 0);
}

export function getPlayerUnitAt(
  state: CombatState,
  lane: LaneIndex,
  row: RowIndex,
): CombatUnitState | null {
  return (
    state.player_units.find(
      (u) =>
        u.current_hull > 0 &&
        u.position.lane === lane &&
        u.position.row === row,
    ) ?? null
  );
}

export function getEnemyUnitAt(
  state: CombatState,
  lane: LaneIndex,
  row: RowIndex,
): CombatEnemyState | null {
  return (
    state.enemy_units.find((e) => {
      if (e.current_hull <= 0) {
        return false;
      }
      if (e.position.row !== row) {
        return false;
      }
      if (e.occupied_lanes && e.occupied_lanes.length > 0) {
        return e.occupied_lanes.includes(lane);
      }
      return e.position.lane === lane;
    }) ?? null
  );
}

export function hasSmokeOnTile(
  state: CombatState,
  side: GridSide,
  lane: LaneIndex,
  row: RowIndex,
): boolean {
  return state.tile_statuses.some(
    (tile) =>
      tile.side === side &&
      tile.lane === lane &&
      tile.row === row &&
      tile.status_id === 'SMOKE' &&
      tile.duration > 0,
  );
}

/**
 * Resolves Line of Sight for DIRECT fire down a specific lane on `targetSide`:
 * - Checks ROW_FRONT first. If occupied:
 *   - If ROW_FRONT has SMOKE, direct fire cannot target it (and cover still blocks ROW_REAR).
 *   - Otherwise returns ROW_FRONT tile.
 * - If ROW_FRONT is empty, automatically targets ROW_REAR (unless ROW_REAR is empty or has SMOKE).
 */
export function resolveDirectLaneTarget(
  state: CombatState,
  targetSide: GridSide,
  lane: LaneIndex,
): RelativeTileCoordinate | null {
  const frontUnit =
    targetSide === 'ENEMY'
      ? getEnemyUnitAt(state, lane, ROW_FRONT)
      : getPlayerUnitAt(state, lane, ROW_FRONT);

  if (frontUnit) {
    if (hasSmokeOnTile(state, targetSide, lane, ROW_FRONT)) {
      return null;
    }
    return { lane, row: ROW_FRONT };
  }

  const rearUnit =
    targetSide === 'ENEMY'
      ? getEnemyUnitAt(state, lane, ROW_REAR)
      : getPlayerUnitAt(state, lane, ROW_REAR);

  if (rearUnit) {
    if (hasSmokeOnTile(state, targetSide, lane, ROW_REAR)) {
      return null;
    }
    return { lane, row: ROW_REAR };
  }

  return null;
}

function laneHasSupplyUnit(
  state: CombatState,
  targetSide: GridSide,
  lane: LaneIndex,
): boolean {
  for (const row of [ROW_FRONT, ROW_REAR] as const) {
    if (targetSide === 'PLAYER') {
      const unit = getPlayerUnitAt(state, lane, row);
      if (unit && UNIT_BY_ID.get(unit.unit_id)?.tags.includes('SUPPLY')) {
        return true;
      }
    } else {
      const enemy = getEnemyUnitAt(state, lane, row);
      if (enemy && ENEMY_BY_ID.get(enemy.enemy_id)?.tags.includes('SUPPLY')) {
        return true;
      }
    }
  }
  return false;
}

function isLaneOccupied(
  state: CombatState,
  targetSide: GridSide,
  lane: LaneIndex,
): boolean {
  if (targetSide === 'PLAYER') {
    return (
      getPlayerUnitAt(state, lane, ROW_FRONT) !== null ||
      getPlayerUnitAt(state, lane, ROW_REAR) !== null
    );
  }
  return (
    getEnemyUnitAt(state, lane, ROW_FRONT) !== null ||
    getEnemyUnitAt(state, lane, ROW_REAR) !== null
  );
}

/**
 * Resolves DIRECT_SAME_LANE targeting with the Enfilade (Flank) Shot rule:
 * 1. If the opposing `lane` has any living unit, targets ROW_FRONT (or ROW_REAR if ROW_FRONT is empty),
 *    respecting SMOKE, with `isFlanking: false`.
 * 2. If BOTH ROW_FRONT and ROW_REAR in the opposing `lane` are empty, redirects as an Enfilade (Flank) Shot:
 *    - Nearest occupied opposing lane (distance 1 before distance 2).
 *    - Equidistant tie-breaker (Center empty, Left & Right occupied): prefer lane with a SUPPLY unit,
 *      otherwise prefer lower lane index (0).
 *    - Bypasses ROW_FRONT cover to target ROW_REAR directly; if ROW_REAR is empty or has SMOKE,
 *      falls back to ROW_FRONT (or null if ROW_FRONT is also empty/smoked).
 */
export function resolveDirectSameLaneTarget(
  state: CombatState,
  targetSide: GridSide,
  lane: LaneIndex,
): DirectTargetResolution {
  if (isLaneOccupied(state, targetSide, lane)) {
    return {
      targetCoord: resolveDirectLaneTarget(state, targetSide, lane),
      isFlanking: false,
    };
  }

  // Both tiles in opposing `lane` are empty -> Enfilade (Flank) Shot
  const occupiedLanes = ([0, 1, 2] as const).filter(
    (candidate) => candidate !== lane && isLaneOccupied(state, targetSide, candidate),
  );

  if (occupiedLanes.length === 0) {
    return { targetCoord: null, isFlanking: false };
  }

  const sortedLanes = [...occupiedLanes].sort((a, b) => {
    const distDiff = Math.abs(a - lane) - Math.abs(b - lane);
    if (distDiff !== 0) {
      return distDiff;
    }
    const aHasSupply = laneHasSupplyUnit(state, targetSide, a) ? 1 : 0;
    const bHasSupply = laneHasSupplyUnit(state, targetSide, b) ? 1 : 0;
    if (aHasSupply !== bHasSupply) {
      return bHasSupply - aHasSupply;
    }
    return a - b;
  });

  const targetLane = sortedLanes[0]!;
  const rearUnit =
    targetSide === 'ENEMY'
      ? getEnemyUnitAt(state, targetLane, ROW_REAR)
      : getPlayerUnitAt(state, targetLane, ROW_REAR);

  if (rearUnit && !hasSmokeOnTile(state, targetSide, targetLane, ROW_REAR)) {
    return {
      targetCoord: { lane: targetLane, row: ROW_REAR },
      isFlanking: true,
    };
  }

  const frontUnit =
    targetSide === 'ENEMY'
      ? getEnemyUnitAt(state, targetLane, ROW_FRONT)
      : getPlayerUnitAt(state, targetLane, ROW_FRONT);

  if (frontUnit && !hasSmokeOnTile(state, targetSide, targetLane, ROW_FRONT)) {
    return {
      targetCoord: { lane: targetLane, row: ROW_FRONT },
      isFlanking: true,
    };
  }

  return { targetCoord: null, isFlanking: true };
}

export function getCrossTiles(
  center: RelativeTileCoordinate,
): RelativeTileCoordinate[] {
  const candidates: Array<[number, number]> = [
    [center.lane, center.row],
    [center.lane - 1, center.row],
    [center.lane + 1, center.row],
    [center.lane, center.row - 1],
    [center.lane, center.row + 1],
  ];
  return candidates
    .filter(([lane, row]) => isInBounds(lane, row))
    .map(([lane, row]) => ({
      lane: lane as LaneIndex,
      row: row as RowIndex,
    }));
}

export function getAdjacentLanes(lane: LaneIndex): LaneIndex[] {
  const lanes: LaneIndex[] = [];
  for (let delta = -1; delta <= 1; delta += 1) {
    const candidate = lane + delta;
    if (candidate >= 0 && candidate <= 2) {
      lanes.push(candidate as LaneIndex);
    }
  }
  return lanes;
}

/**
 * Returns valid enemy target tiles for a player attack with the given targeting mode.
 */
export function getValidEnemyTargets(
  state: CombatState,
  targeting: TargetingMode,
  sourceLane: LaneIndex,
): RelativeTileCoordinate[] {
  switch (targeting) {
    case 'DIRECT_SAME_LANE': {
      const resolved = resolveDirectSameLaneTarget(state, 'ENEMY', sourceLane);
      return resolved.targetCoord ? [resolved.targetCoord] : [];
    }
    case 'DIRECT_ADJACENT_LANE': {
      const targets: RelativeTileCoordinate[] = [];
      for (const lane of getAdjacentLanes(sourceLane)) {
        const resolved = resolveDirectLaneTarget(state, 'ENEMY', lane);
        if (resolved) {
          targets.push(resolved);
        }
      }
      return targets;
    }
    case 'INDIRECT_ANY':
    case 'ENEMY_ANY': {
      const targets: RelativeTileCoordinate[] = [];
      for (const row of [ROW_FRONT, ROW_REAR] as const) {
        for (const lane of [0, 1, 2] as const) {
          if (getEnemyUnitAt(state, lane, row)) {
            targets.push({ lane, row });
          }
        }
      }
      return targets;
    }
    case 'INDIRECT_AOE_CROSS': {
      // Any of the 6 enemy tiles can be targeted as the cross center.
      const tiles: RelativeTileCoordinate[] = [];
      for (const row of [ROW_FRONT, ROW_REAR] as const) {
        for (const lane of [0, 1, 2] as const) {
          tiles.push({ lane, row });
        }
      }
      return tiles;
    }
    default:
      return [];
  }
}

export function canUnitMove(
  state: CombatState,
  unit: CombatUnitState,
): { allowed: boolean; reason?: string } {
  if (unit.current_hull <= 0) {
    return { allowed: false, reason: 'Unit is destroyed.' };
  }
  if (hasStatus(unit, 'STUNNED')) {
    return { allowed: false, reason: 'Unit is STUNNED.' };
  }
  const def = UNIT_BY_ID.get(unit.unit_id);
  if (!def) {
    return { allowed: false, reason: 'Unknown unit definition.' };
  }
  if (unit.unit_id === 'unit_lg_landship') {
    return { allowed: false, reason: 'Ironclad Landship cannot move during combat.' };
  }
  if (
    def.tags.includes('ARTILLERY') &&
    state.active_powers.includes('card_lg_siege_protocol')
  ) {
    return { allowed: false, reason: 'Siege Protocol prevents ARTILLERY movement.' };
  }
  if (def.tags.includes('VEHICLE') && state.resources.fuel <= 0) {
    return { allowed: false, reason: 'Zero Fuel Lock prevents VEHICLE movement.' };
  }
  return { allowed: true };
}

export function movePlayerUnit(
  state: CombatState,
  unitInstanceId: string,
  destination: RelativeTileCoordinate,
): { state: CombatState; moved: boolean; reason?: string } {
  const unit = state.player_units.find((u) => u.instance_id === unitInstanceId);
  if (!unit) {
    return { state, moved: false, reason: 'Unit not found.' };
  }

  const moveCheck = canUnitMove(state, unit);
  if (!moveCheck.allowed) {
    return { state, moved: false, reason: moveCheck.reason };
  }

  if (!isInBounds(destination.lane, destination.row)) {
    return { state, moved: false, reason: 'Destination out of bounds.' };
  }

  if (!isOrthogonallyAdjacent(unit.position, destination)) {
    return { state, moved: false, reason: 'Destination must be orthogonally adjacent.' };
  }

  if (getPlayerUnitAt(state, destination.lane, destination.row)) {
    return { state, moved: false, reason: 'Destination tile is occupied.' };
  }

  const fromPos = { lane: unit.position.lane, row: unit.position.row };
  const updatedUnits = state.player_units.map((u) =>
    u.instance_id === unitInstanceId
      ? {
          ...u,
          position: {
            side: 'PLAYER' as const,
            lane: destination.lane,
            row: destination.row,
          },
        }
      : u,
  );

  return {
    state: {
      ...state,
      player_units: updatedUnits,
      last_events: [
        ...state.last_events,
        {
          type: 'UNIT_MOVED',
          side: 'PLAYER',
          unitInstanceId: unit.instance_id,
          unitId: unit.unit_id,
          from: fromPos,
          to: { lane: destination.lane, row: destination.row },
        },
      ],
      log: [
        ...state.log,
        `Moved ${unit.unit_id} to (${destination.lane},${destination.row}).`,
      ],
    },
    moved: true,
  };
}

export function swapPlayerUnits(
  state: CombatState,
  unitAId: string,
  unitBId: string,
): { state: CombatState; swapped: boolean; reason?: string } {
  if (unitAId === unitBId) {
    return { state, swapped: false, reason: 'Cannot swap a unit with itself.' };
  }
  const unitA = state.player_units.find((u) => u.instance_id === unitAId);
  const unitB = state.player_units.find((u) => u.instance_id === unitBId);
  if (!unitA || !unitB) {
    return { state, swapped: false, reason: 'Unit not found.' };
  }

  const checkA = canUnitMove(state, unitA);
  if (!checkA.allowed) {
    return { state, swapped: false, reason: checkA.reason };
  }
  const checkB = canUnitMove(state, unitB);
  if (!checkB.allowed) {
    return { state, swapped: false, reason: checkB.reason };
  }

  if (!isAdjacentIncludingDiagonal(unitA.position, unitB.position)) {
    return {
      state,
      swapped: false,
      reason: 'Units must be adjacent (orthogonally or diagonally) to swap.',
    };
  }

  const posA = { ...unitA.position };
  const posB = { ...unitB.position };

  const updatedUnits = state.player_units.map((u) => {
    if (u.instance_id === unitAId) {
      return { ...u, position: posB };
    }
    if (u.instance_id === unitBId) {
      return { ...u, position: posA };
    }
    return u;
  });

  return {
    state: {
      ...state,
      player_units: updatedUnits,
      last_events: [
        ...state.last_events,
        {
          type: 'UNITS_SWAPPED',
          side: 'PLAYER',
          unitAId: unitA.instance_id,
          unitBId: unitB.instance_id,
          posA: { lane: posA.lane, row: posA.row },
          posB: { lane: posB.lane, row: posB.row },
        },
      ],
      log: [
        ...state.log,
        `Swapped ${unitA.unit_id} and ${unitB.unit_id}.`,
      ],
    },
    swapped: true,
  };
}
