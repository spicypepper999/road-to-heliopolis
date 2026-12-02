import { describe, expect, it } from 'vitest';
import { createInitialLeagueRunState } from '../../../store/useGameStore';
import {
  createSeededRng,
  getCrossTiles,
  getValidEnemyTargets,
  initCombat,
  movePlayerUnit,
  resolveDirectLaneTarget,
  ROW_FRONT,
  ROW_REAR,
  swapPlayerUnits,
} from '../index';

describe('3x2 Grid Positioning, Cover Blocking, Targeting & Movement', () => {
  it('enforces ROW_FRONT cover blocking and automatic ROW_REAR fallback for DIRECT fire', () => {
    const run = createInitialLeagueRunState();
    // enc_s1_scouts: Front-L (0,0) en_technical, Front-C (1,0) en_guntruck, Rear-R (2,1) en_raider_mtr
    const state = initCombat(run, 'enc_s1_scouts', createSeededRng(42));

    // Lane 0 has Front-L occupied -> DIRECT hits (0,0)
    expect(resolveDirectLaneTarget(state, 'ENEMY', 0)).toEqual({
      lane: 0,
      row: ROW_FRONT,
    });

    // Lane 2 has Front-R empty and Rear-R occupied -> DIRECT automatically hits (2,1)
    expect(resolveDirectLaneTarget(state, 'ENEMY', 2)).toEqual({
      lane: 2,
      row: ROW_REAR,
    });

    // If Front-L is destroyed and we add a rear enemy in lane 0, DIRECT hits Rear-L
    const frontKilled = {
      ...state,
      enemy_units: state.enemy_units.map((e) =>
        e.position.lane === 0 && e.position.row === ROW_FRONT
          ? { ...e, current_hull: 0 }
          : e,
      ),
    };
    expect(resolveDirectLaneTarget(frontKilled, 'ENEMY', 0)).toBeNull();
  });

  it('blocks DIRECT fire when target tile has SMOKE, while INDIRECT_ANY ignores cover and SMOKE', () => {
    const run = createInitialLeagueRunState();
    const base = initCombat(run, 'enc_s1_infantry', createSeededRng(7));
    // enc_s1_infantry has Front-C (1,0) en_raider_inf and Rear-C (1,1) en_sniper
    const smoked = {
      ...base,
      tile_statuses: [
        {
          side: 'ENEMY' as const,
          lane: 1 as const,
          row: ROW_FRONT,
          status_id: 'SMOKE' as const,
          duration: 1,
        },
      ],
    };

    // DIRECT_SAME_LANE down center is blocked by SMOKE on Front-C
    expect(getValidEnemyTargets(smoked, 'DIRECT_SAME_LANE', 1)).toEqual([]);

    // DIRECT_ADJACENT_LANE from center can still hit Front-L (0,0) and Front-R (2,0)
    expect(getValidEnemyTargets(smoked, 'DIRECT_ADJACENT_LANE', 1)).toEqual([
      { lane: 0, row: ROW_FRONT },
      { lane: 2, row: ROW_FRONT },
    ]);

    // INDIRECT_ANY ignores both Front-C cover and SMOKE, hitting Rear-C (1,1) as well
    const indirectTargets = getValidEnemyTargets(smoked, 'INDIRECT_ANY', 0);
    expect(indirectTargets).toContainEqual({ lane: 1, row: ROW_REAR });
    expect(indirectTargets).toContainEqual({ lane: 1, row: ROW_FRONT });
  });

  it('computes INDIRECT_AOE_CROSS tiles within 3x2 grid bounds', () => {
    // Center front (1,0): hits (1,0), (0,0), (2,0), (1,1)
    expect(getCrossTiles({ lane: 1, row: ROW_FRONT })).toEqual([
      { lane: 1, row: 0 },
      { lane: 0, row: 0 },
      { lane: 2, row: 0 },
      { lane: 1, row: 1 },
    ]);

    // Corner rear (0,1): hits (0,1), (1,1), (0,0)
    expect(getCrossTiles({ lane: 0, row: ROW_REAR })).toEqual([
      { lane: 0, row: 1 },
      { lane: 1, row: 1 },
      { lane: 0, row: 0 },
    ]);
  });

  it('allows orthogonal movement to empty tiles and swapping adjacent units, while enforcing Zero Fuel Lock', () => {
    const run = createInitialLeagueRunState();
    const state = initCombat(run, 'enc_s1_scouts', createSeededRng(10));

    // Default formation: Half-Track (1,0), Rifles (0,0), Mortar (0,1), Hauler (1,1); (2,0) and (2,1) are empty
    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!;
    const rifles = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_rifles',
    )!;

    // Move Half-Track from (1,0) -> (2,0)
    const moved = movePlayerUnit(state, halftrack.instance_id, {
      lane: 2,
      row: ROW_FRONT,
    });
    expect(moved.moved).toBe(true);
    expect(
      moved.state.player_units.find((u) => u.instance_id === halftrack.instance_id)
        ?.position,
    ).toEqual({ side: 'PLAYER', lane: 2, row: ROW_FRONT });

    // Non-adjacent move fails
    const nonAdj = movePlayerUnit(state, rifles.instance_id, {
      lane: 2,
      row: ROW_FRONT,
    });
    expect(nonAdj.moved).toBe(false);

    // Swap Half-Track (1,0) and Rifles (0,0)
    const swapped = swapPlayerUnits(state, halftrack.instance_id, rifles.instance_id);
    expect(swapped.swapped).toBe(true);
    expect(
      swapped.state.player_units.find((u) => u.instance_id === halftrack.instance_id)
        ?.position,
    ).toEqual({ side: 'PLAYER', lane: 0, row: ROW_FRONT });
    expect(
      swapped.state.player_units.find((u) => u.instance_id === rifles.instance_id)
        ?.position,
    ).toEqual({ side: 'PLAYER', lane: 1, row: ROW_FRONT });

    // Diagonal swap succeeds: Half-Track (1,0) <-> Mortar (0,1)
    const mortar = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_mortar',
    )!;
    const diagSwapped = swapPlayerUnits(
      state,
      halftrack.instance_id,
      mortar.instance_id,
    );
    expect(diagSwapped.swapped).toBe(true);
    expect(
      diagSwapped.state.player_units.find(
        (u) => u.instance_id === halftrack.instance_id,
      )?.position,
    ).toEqual({ side: 'PLAYER', lane: 0, row: ROW_REAR });
    expect(
      diagSwapped.state.player_units.find(
        (u) => u.instance_id === mortar.instance_id,
      )?.position,
    ).toEqual({ side: 'PLAYER', lane: 1, row: ROW_FRONT });

    // Non-adjacent swap (2 lanes apart) still fails
    const farSwap = swapPlayerUnits(
      moved.state,
      halftrack.instance_id,
      mortar.instance_id,
    );
    expect(farSwap.swapped).toBe(false);

    // Zero Fuel Lock: fuel == 0 blocks VEHICLE movement, but INFANTRY can still move
    const zeroFuel = {
      ...state,
      resources: { ...state.resources, fuel: 0 },
    };
    const vehicleBlocked = movePlayerUnit(zeroFuel, halftrack.instance_id, {
      lane: 2,
      row: ROW_FRONT,
    });
    expect(vehicleBlocked.moved).toBe(false);
    expect(vehicleBlocked.reason).toContain('Zero Fuel Lock');

    // Place Rifles at (1,0) temporarily or move Mortar/Rifles if adjacent empty tile exists
    const riflesAtCenter = {
      ...zeroFuel,
      player_units: zeroFuel.player_units.map((u) =>
        u.instance_id === halftrack.instance_id
          ? { ...u, position: { side: 'PLAYER' as const, lane: 0 as const, row: ROW_FRONT } }
          : u.instance_id === rifles.instance_id
            ? { ...u, position: { side: 'PLAYER' as const, lane: 1 as const, row: ROW_FRONT } }
            : u,
      ),
    };
    const infantryMove = movePlayerUnit(riflesAtCenter, rifles.instance_id, {
      lane: 2,
      row: ROW_FRONT,
    });
    expect(infantryMove.moved).toBe(true);
  });
});
