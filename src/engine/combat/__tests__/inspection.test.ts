import { describe, expect, it } from 'vitest';
import { createInitialLeagueRunState } from '../../../store/useGameStore';
import {
  createSeededRng,
  getUnitCrossEffects,
  initCombat,
  resolveCombatLogEntryMeta,
  ROW_FRONT,
  ROW_REAR,
  type CombatState,
  type CombatUnitState,
} from '../index';

function createSampleCombat(): CombatState {
  const run = createInitialLeagueRunState();
  const base = initCombat(run, 'enc_s1_scouts', createSeededRng(777));
  const extraUnits: CombatUnitState[] = [
    {
      instance_id: 'u_cmd',
      unit_id: 'unit_lg_command',
      current_hull: 16,
      max_hull: 16,
      starting_hull: 16,
      damaged_this_combat: false,
      temp_armor: 0,
      has_fired_this_combat: false,
      armor: 2,
      shield: 0,
      position: { side: 'PLAYER', lane: 0, row: ROW_REAR },
      cargo_assigned: 0,
      cargo_threshold_triggered: false,
      mod_id: null,
      status_effects: [],
    },
    {
      instance_id: 'u_eng',
      unit_id: 'unit_lg_engineers',
      current_hull: 14,
      max_hull: 14,
      starting_hull: 14,
      damaged_this_combat: false,
      temp_armor: 0,
      has_fired_this_combat: false,
      armor: 1,
      shield: 0,
      position: { side: 'PLAYER', lane: 2, row: ROW_REAR },
      cargo_assigned: 0,
      cargo_threshold_triggered: false,
      mod_id: null,
      status_effects: [{ id: 'BARRICADE', stacks: 3 }],
    },
  ];

  // Position Half-Track at (1, FRONT) and Bullion Hauler at (1, REAR)
  const positioned = base.player_units.map((u): CombatUnitState => {
    if (u.unit_id === 'unit_lg_halftrack') {
      return { ...u, position: { side: 'PLAYER', lane: 1, row: ROW_FRONT } };
    }
    if (u.unit_id === 'unit_lg_hauler') {
      return { ...u, position: { side: 'PLAYER', lane: 1, row: ROW_REAR } };
    }
    if (u.unit_id === 'unit_lg_mortar') {
      return { ...u, position: { side: 'PLAYER', lane: 2, row: ROW_FRONT } };
    }
    return { ...u, position: { side: 'PLAYER', lane: 0, row: ROW_FRONT } };
  });

  return {
    ...base,
    player_units: [...positioned, ...extraUnits],
  };
}

describe('combat log & cross-unit aura inspection', () => {
  it('resolves affected enemy unit and status from a damage/status log entry', () => {
    const state = createSampleCombat();
    const firstEnemy = state.enemy_units[0];
    expect(firstEnemy).toBeDefined();
    if (!firstEnemy) return;
    const meta = resolveCombatLogEntryMeta(
      `${firstEnemy.enemy_id} is SUPPRESSED and took 6 hull dmg.`,
      state,
    );

    expect(
      meta.affectedUnits.some((u) => u.instanceId === firstEnemy.instance_id),
    ).toBe(true);
    expect(meta.mentionedStatuses).toContain('SUPPRESSED');
  });

  it('resolves card metadata and matching player unit for Played card log entries', () => {
    const state = createSampleCombat();
    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    );
    expect(halftrack).toBeDefined();

    const meta = resolveCombatLogEntryMeta(
      'Played Autocannon Burst (card_lg_autocannon).',
      state,
    );

    expect(meta.cardName).toBe('Autocannon Burst');
    expect(meta.cardDescription).toBeTruthy();
    expect(
      meta.affectedUnits.some((u) => u.instanceId === halftrack?.instance_id),
    ).toBe(true);
  });

  it('links Heavy Half-Track cover bidirectionally with the rear unit behind it', () => {
    const state = createSampleCombat();
    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    );
    const hauler = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_hauler',
    );
    expect(halftrack).toBeDefined();
    expect(hauler).toBeDefined();
    if (!halftrack || !hauler) return;

    const outgoing = getUnitCrossEffects(state, 'PLAYER', halftrack.instance_id);
    expect(outgoing).toContainEqual(
      expect.objectContaining({
        targetSide: 'PLAYER',
        targetInstanceId: hauler.instance_id,
        direction: 'OUTGOING',
      }),
    );

    const incoming = getUnitCrossEffects(state, 'PLAYER', hauler.instance_id);
    expect(incoming).toContainEqual(
      expect.objectContaining({
        targetSide: 'PLAYER',
        targetInstanceId: halftrack.instance_id,
        direction: 'INCOMING',
      }),
    );
  });

  it('links Command Car, Combat Engineers, and BARRICADE retaliation targets', () => {
    const state = createSampleCombat();
    const hauler = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_hauler',
    );
    expect(hauler).toBeDefined();
    if (!hauler) return;

    const cmdLinks = getUnitCrossEffects(state, 'PLAYER', 'u_cmd');
    expect(cmdLinks.some((l) => l.targetInstanceId === hauler.instance_id)).toBe(
      true,
    );

    const engLinks = getUnitCrossEffects(state, 'PLAYER', 'u_eng');
    expect(
      engLinks.some(
        (l) =>
          l.targetSide === 'PLAYER' && l.targetInstanceId === hauler.instance_id,
      ),
    ).toBe(true);
    expect(engLinks.some((l) => l.targetSide === 'ENEMY')).toBe(true);
  });

  it('returns empty links for dead units', () => {
    const state = createSampleCombat();
    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    );
    expect(halftrack).toBeDefined();
    if (!halftrack) return;

    const deadState: CombatState = {
      ...state,
      player_units: state.player_units.map((u): CombatUnitState =>
        u.instance_id === halftrack.instance_id ? { ...u, current_hull: 0 } : u,
      ),
    };
    expect(
      getUnitCrossEffects(deadState, 'PLAYER', halftrack.instance_id),
    ).toHaveLength(0);
  });

  it('reports effective armor (including Reactive Plate, cover, and SHREDDED) in combat log metadata', () => {
    const baseState = createSampleCombat();
    const state: CombatState = {
      ...baseState,
      player_units: baseState.player_units.map((u): CombatUnitState =>
        u.unit_id === 'unit_lg_halftrack'
          ? { ...u, mod_id: 'mod_reactive_plate' }
          : u,
      ),
      enemy_units: baseState.enemy_units.map((e, idx) =>
        idx === 0
          ? {
              ...e,
              armor: 3,
              status_effects: [{ id: 'SHREDDED', stacks: 2 }],
            }
          : e,
      ),
    };

    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    );
    const hauler = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_hauler',
    );
    const enemy = state.enemy_units[0];
    expect(halftrack).toBeDefined();
    expect(hauler).toBeDefined();
    expect(enemy).toBeDefined();
    if (!halftrack || !hauler || !enemy) return;

    const meta = resolveCombatLogEntryMeta(
      `Heavy Half-Track, Bullion Hauler, and ${enemy.enemy_id} traded fire.`,
      state,
    );

    const htEntry = meta.affectedUnits.find(
      (u) => u.instanceId === halftrack.instance_id,
    );
    const haulerEntry = meta.affectedUnits.find(
      (u) => u.instanceId === hauler.instance_id,
    );
    const enemyEntry = meta.affectedUnits.find(
      (u) => u.instanceId === enemy.instance_id,
    );

    expect(htEntry?.armor).toBe(6); // 4 base + 2 Reactive Plate
    expect(haulerEntry?.armor).toBe(3); // 2 base + 1 Half-Track rear cover
    expect(enemyEntry?.armor).toBe(1); // 3 base - 2 SHREDDED
  });
});
