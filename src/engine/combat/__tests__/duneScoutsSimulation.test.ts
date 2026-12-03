import { describe, expect, it } from 'vitest';
import { createInitialLeagueRunState } from '../../../store/useGameStore';
import {
  createSeededRng,
  endPlayerTurn,
  initCombat,
  playCard,
  ROW_FRONT,
  ROW_REAR,
} from '../index';

describe('Automated Turn 1 Simulation — Dune Scouts (enc_s1_scouts)', () => {
  it('simulates a full deterministic Turn 1 against Dune Scouts through Turn 2 start', () => {
    const rng = createSeededRng(2026);
    const run = createInitialLeagueRunState();

    // Initialize enc_s1_scouts:
    // Enemies: Front-L (0,0) en_technical (12 HP, 0 Armor)
    //          Front-C (1,0) en_guntruck (20 HP, 2 Armor)
    //          Rear-R  (2,1) en_raider_mtr (9 HP, 0 Armor)
    let state = initCombat(run, 'enc_s1_scouts', rng);

    expect(state.turn).toBe(1);
    expect(state.phase).toBe('PLAYER_TURN');
    // 3 base CP + 1 from League Standard starter relic on Turn 1 = 4 CP
    expect(state.cp).toBe(4);
    expect(state.hand).toHaveLength(6);
    expect(state.enemy_units).toHaveLength(3);

    // Bullion Hauler gained +1 Shield on Turn 1 start (undamaged)
    const hauler = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_hauler',
    )!;
    expect(hauler.shield).toBe(1);

    // All 3 enemies rolled Turn 1 intents, and Scrap Mortar telegraphed lowest-armor unit
    const mortarEnemy = state.enemy_units.find(
      (e) => e.enemy_id === 'en_raider_mtr',
    )!;
    expect(mortarEnemy.current_intent?.action.telegraphed).toBe(true);
    expect(mortarEnemy.current_intent?.locked_target).toBeDefined();

    // Set a deterministic Turn 1 tactical hand representing a realistic starter draw:
    // 1. Autocannon Burst (1 CP, Half-Track at 1,0 -> Front-C Guntruck)
    // 2. Rifle Volley (1 CP, Rifles at 0,0 -> Front-C Guntruck via DIRECT_ADJACENT_LANE, triggering Massed Fire +2!)
    // 3. HE Mortar Shell (1 CP, 1 Ammo, Mortar at 0,1 -> Rear-R Scrap Mortar via INDIRECT_ANY)
    // 4. Hull Down (1 CP, Half-Track gains 5 Shield + FORTIFIED)
    // 5. Shift Formation (held)
    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!;
    const rifles = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_rifles',
    )!;
    const mortar = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_mortar',
    )!;

    state = {
      ...state,
      hand: [
        { instance_id: 'sim_ac', card_id: 'card_lg_autocannon', upgraded: false },
        { instance_id: 'sim_rv', card_id: 'card_lg_riflevolley', upgraded: false },
        { instance_id: 'sim_hm', card_id: 'card_lg_hemortar', upgraded: false },
        { instance_id: 'sim_hd', card_id: 'card_lg_hulldown', upgraded: false },
        { instance_id: 'sim_sh', card_id: 'card_lg_shift', upgraded: false },
      ],
    };

    // Action 1: Half-Track fires Autocannon Burst at Front-C Guntruck (6 dmg - 2 armor = 4 dmg; 20 -> 16)
    state = playCard(
      state,
      'sim_ac',
      {
        sourceUnitId: halftrack.instance_id,
        targetTile: { lane: 1, row: ROW_FRONT },
      },
      rng,
    );
    expect(state.cp).toBe(3);
    expect(state.lane_fire_count[1]).toBe(1);
    expect(
      state.enemy_units.find((e) => e.enemy_id === 'en_guntruck')?.current_hull,
    ).toBe(16);

    // Action 2: Rifles fire Rifle Volley into Center lane (DIRECT_ADJACENT_LANE) -> 2nd shot triggers Massed Fire +2!
    // 4 base + 2 Massed Fire - 2 armor = 4 dmg (16 -> 12)
    state = playCard(
      state,
      'sim_rv',
      {
        sourceUnitId: rifles.instance_id,
        targetTile: { lane: 1, row: ROW_FRONT },
      },
      rng,
    );
    expect(state.cp).toBe(2);
    expect(state.lane_fire_count[1]).toBe(2);
    expect(
      state.enemy_units.find((e) => e.enemy_id === 'en_guntruck')?.current_hull,
    ).toBe(12);

    // Action 3: Field Mortar fires HE Mortar Shell (1 CP, 1 Ammo) indirectly at Rear-R Scrap Mortar (9 -> 2 HP)
    state = playCard(
      state,
      'sim_hm',
      {
        sourceUnitId: mortar.instance_id,
        targetTile: { lane: 2, row: ROW_REAR },
      },
      rng,
    );
    expect(state.cp).toBe(1);
    expect(state.resources.ammo).toBe(15);
    expect(
      state.enemy_units.find((e) => e.enemy_id === 'en_raider_mtr')?.current_hull,
    ).toBe(2);
    expect(
      state.enemy_units
        .find((e) => e.enemy_id === 'en_raider_mtr')
        ?.status_effects.find((s) => s.id === 'SUPPRESSED')?.stacks,
    ).toBe(1);

    // Action 4: Half-Track plays Hull Down (1 CP -> +5 Shield, FORTIFIED 1 turn)
    state = playCard(
      state,
      'sim_hd',
      { sourceUnitId: halftrack.instance_id },
      rng,
    );
    expect(state.cp).toBe(0);
    expect(
      state.player_units.find((u) => u.unit_id === 'unit_lg_halftrack')?.shield,
    ).toBe(5);

    // End Turn 1 -> Enemy Turn executes in deterministic order -> Turn 2 begins
    const turn2 = endPlayerTurn(state, rng);

    expect(turn2.turn).toBe(2);
    expect(turn2.phase).toBe('PLAYER_TURN');
    // Turn 2 CP resets to base max_cp (3, since League Standard only triggers Turn 1)
    expect(turn2.cp).toBe(3);
    // Lane fire counters reset on Turn 2
    expect(turn2.lane_fire_count).toEqual([0, 0, 0]);
    // Fresh hand of 6 cards drawn
    expect(turn2.hand).toHaveLength(6);
    // All surviving enemies rolled Turn 2 intents
    for (const enemy of turn2.enemy_units) {
      if (enemy.current_hull > 0) {
        expect(enemy.current_intent).not.toBeNull();
        expect(enemy.turn_counter).toBe(1);
      }
    }
    // Cargo remains intact (4/4) because Bullion Hauler was shielded and behind Half-Track
    expect(turn2.resources.cargo).toBe(4);
    expect(turn2.log.length).toBeGreaterThan(5);
  });
});
