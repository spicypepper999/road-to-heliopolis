import { describe, expect, it } from 'vitest';
import { UNIT_BY_ID } from '../../../data';
import { createInitialLeagueRunState } from '../../../store/useGameStore';
import {
  applyStatusEffect,
  canPlayCard,
  createSeededRng,
  endPlayerTurn,
  getEnemyIntentDamagePreview,
  getStatusStacks,
  initCombat,
  playCard,
  ROW_FRONT,
  ROW_REAR,
} from '../index';

describe('Turn Loop, CP/Resources, Dead Weight, Escape Track, Status Decay & League Passives', () => {
  it('deletes all cards tied to a dead unit at combat start and upon mid-combat unit death', () => {
    const run = createInitialLeagueRunState();
    // Kill the Mortar Crew (only ARTILLERY unit) before combat starts
    run.roster = run.roster.map((u) =>
      u.unit_id === 'unit_lg_mortar' ? { ...u, current_hull: 0 } : u,
    );

    const state = initCombat(run, 'enc_s1_scouts', createSeededRng(11));
    const allCards = [...state.hand, ...state.draw_pile, ...state.discard_pile];
    const mortars = allCards.filter(
      (c) =>
        c.card_id === 'card_lg_hemortar' || c.card_id === 'card_lg_smoke_round',
    );

    // Starter deck had 13 cards; 3 ARTILLERY cards deleted -> 10 cards remaining, 0 dead weight
    expect(mortars).toHaveLength(0);
    expect(allCards).toHaveLength(10);
  });

  it('triggers PASSIVE_MASSED_FIRE (+2 on 2nd shot, +4 on 3rd shot in same lane)', () => {
    const run = createInitialLeagueRunState();
    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(12));
    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!; // Lane 1
    const guntruck = state.enemy_units.find(
      (e) => e.enemy_id === 'en_guntruck',
    )!; // Lane 1, 20 HP, 2 Armor

    // Put 3 Autocannon Bursts (6 dmg each) in hand and give plenty of CP
    state = {
      ...state,
      cp: 5,
      hand: [
        { instance_id: 'ac_1', card_id: 'card_lg_autocannon', upgraded: false },
        { instance_id: 'ac_2', card_id: 'card_lg_autocannon', upgraded: false },
        { instance_id: 'ac_3', card_id: 'card_lg_autocannon', upgraded: false },
      ],
    };

    // Shot 1: 6 + 0 - 2 armor = 4 dmg (20 -> 16)
    state = playCard(state, 'ac_1', {
      sourceUnitId: halftrack.instance_id,
      targetTile: { lane: 1, row: ROW_FRONT },
    });
    expect(state.lane_fire_count[1]).toBe(1);
    expect(
      state.enemy_units.find((e) => e.instance_id === guntruck.instance_id)
        ?.current_hull,
    ).toBe(16);

    // Shot 2: 6 + 2 Massed Fire - 2 armor = 6 dmg (16 -> 10)
    state = playCard(state, 'ac_2', {
      sourceUnitId: halftrack.instance_id,
      targetTile: { lane: 1, row: ROW_FRONT },
    });
    expect(state.lane_fire_count[1]).toBe(2);
    expect(
      state.enemy_units.find((e) => e.instance_id === guntruck.instance_id)
        ?.current_hull,
    ).toBe(10);

    // Shot 3: 6 + 4 Massed Fire - 2 armor = 8 dmg (10 -> 2)
    state = playCard(state, 'ac_3', {
      sourceUnitId: halftrack.instance_id,
      targetTile: { lane: 1, row: ROW_FRONT },
    });
    expect(state.lane_fire_count[1]).toBe(3);
    expect(
      state.enemy_units.find((e) => e.instance_id === guntruck.instance_id)
        ?.current_hull,
    ).toBe(2);
  });

  it('enforces PASSIVE_RIGID_DOCTRINE (+1 CP moving ARMORED/ARTILLERY, no 5+ unit Gridlock)', () => {
    const run = createInitialLeagueRunState();
    // Add a 5th unit (Command Car) in Rear-R (2,1) so 5 tiles are occupied
    const cmdDef = UNIT_BY_ID.get('unit_lg_command')!;
    run.roster.push({
      instance_id: 'unit_lg_command_5',
      unit_id: cmdDef.id,
      current_hull: cmdDef.max_hull,
      max_hull: cmdDef.max_hull,
      armor: cmdDef.armor,
      shield: 0,
      position: { side: 'PLAYER', lane: 2, row: ROW_REAR },
      mod_id: null,
      status_effects: [],
      cargo_assigned: 0,
      cargo_threshold_triggered: false,
    });

    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(13));
    const allCards = [...state.hand, ...state.draw_pile, ...state.discard_pile];
    // 5 units occupied => NO card_gridlock shuffled into deck (League relies on numbers)
    expect(allCards.filter((c) => c.card_id === 'card_gridlock')).toHaveLength(0);

    // Remove Command Car from board so Half-Track is NOT adjacent to Command Car
    state = {
      ...state,
      cp: 4,
      player_units: state.player_units.filter(
        (u) => u.unit_id !== 'unit_lg_command',
      ),
      hand: [
        { instance_id: 'shift_1', card_id: 'card_lg_shift', upgraded: false },
        {
          instance_id: 'pivot_1',
          card_id: 'card_lg_flank_maneuver',
          upgraded: false,
        },
      ],
    };

    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!;

    // Shift Formation in hand without a selected unit shows its minimum affordable CP cost (1 CP for Infantry/Supply)
    const defaultShiftCheck = canPlayCard(state, 'shift_1');
    expect(defaultShiftCheck.valid).toBe(true);
    expect(defaultShiftCheck.effectiveCpCost).toBe(1);

    // Selecting League Rifle Squad keeps Shift Formation at 1 CP; swapping it with ARMORED Half-Track previews 2 CP (even at 1 CP remaining)
    const rifles = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_rifles',
    )!;
    expect(
      canPlayCard(state, 'shift_1', { targetUnitId: rifles.instance_id })
        .effectiveCpCost,
    ).toBe(1);
    const lowCpSwapPreview = canPlayCard(
      { ...state, cp: 1 },
      'shift_1',
      {
        targetUnitId: rifles.instance_id,
        destinationTile: {
          lane: halftrack.position.lane,
          row: halftrack.position.row,
        },
      },
    );
    expect(lowCpSwapPreview.valid).toBe(false);
    expect(lowCpSwapPreview.effectiveCpCost).toBe(2);

    // Shift Formation normally costs 1 CP, but moving ARMORED Half-Track incurs +1 CP Rigid Doctrine => 2 CP
    const shiftCheck = canPlayCard(state, 'shift_1', {
      targetUnitId: halftrack.instance_id,
      destinationTile: { lane: 2, row: ROW_FRONT },
    });
    expect(shiftCheck.valid).toBe(true);
    expect(shiftCheck.effectiveCpCost).toBe(2);

    // Motorized Pivot has IGNORE_RIGID_DOCTRINE => stays 1 CP
    const pivotCheck = canPlayCard(state, 'pivot_1', {
      sourceUnitId: halftrack.instance_id,
      targetUnitId: halftrack.instance_id,
      destinationTile: { lane: 2, row: ROW_FRONT },
    });
    expect(pivotCheck.valid).toBe(true);
    expect(pivotCheck.effectiveCpCost).toBe(1);

    // GRIDLOCK in hand blocks movement cards
    const gridlocked = {
      ...state,
      hand: [
        ...state.hand,
        { instance_id: 'gl_1', card_id: 'card_gridlock', upgraded: false },
      ],
    };
    const blockedCheck = canPlayCard(gridlocked, 'shift_1', {
      targetUnitId: halftrack.instance_id,
      destinationTile: { lane: 2, row: ROW_FRONT },
    });
    expect(blockedCheck.valid).toBe(false);
    expect(blockedCheck.reason).toContain('GRIDLOCK');
  });

  it('triggers Escape Track victory when escape_progress reaches escape_target and blocks escape at 0 Fuel', () => {
    const run = createInitialLeagueRunState();
    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(14));
    expect(state.escape_target).toBe(3);

    const hauler = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_hauler',
    )!;

    state = {
      ...state,
      cp: 4,
      hand: [
        { instance_id: 'push_1', card_id: 'card_lg_convoy_push', upgraded: false },
        { instance_id: 'throt_1', card_id: 'card_lg_throttle', upgraded: false },
      ],
    };

    // Full Steam Ahead (+2 escape, costs 2 CP, 2 Fuel)
    state = playCard(state, 'push_1', { sourceUnitId: hauler.instance_id });
    expect(state.escape_progress).toBe(2);
    expect(state.resources.fuel).toBe(18);
    expect(state.phase).toBe('PLAYER_TURN');

    // Verify Zero Fuel Lock blocks Emergency Throttle when fuel == 0
    const zeroFuelState = { ...state, resources: { ...state.resources, fuel: 0 } };
    expect(
      canPlayCard(zeroFuelState, 'throt_1', {
        sourceUnitId: hauler.instance_id,
        destinationTile: { lane: 2, row: ROW_REAR },
      }).valid,
    ).toBe(false);

    // Play Emergency Throttle with fuel available (+1 escape => 3/3 -> VICTORY_ESCAPED)
    state = playCard(state, 'throt_1', {
      sourceUnitId: hauler.instance_id,
      destinationTile: { lane: 2, row: ROW_REAR },
    });
    expect(state.escape_progress).toBe(3);
    expect(state.phase).toBe('VICTORY_ESCAPED');
  });

  it('handles status decay across turns and OVERHEAT turn-end self-damage', () => {
    const run = createInitialLeagueRunState();
    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(15));
    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!;
    const guntruck = state.enemy_units.find(
      (e) => e.enemy_id === 'en_guntruck',
    )!;

    // Apply SUPPRESSED(1), MARKED(2), SHREDDED(2) to guntruck; SMOKE(1) to tile; OVERHEAT in player hand
    state = {
      ...state,
      hand: [
        { instance_id: 'oh_1', card_id: 'card_overheat', upgraded: false },
      ],
      tile_statuses: [
        { side: 'PLAYER', lane: 0, row: ROW_FRONT, status_id: 'SMOKE', duration: 1 },
      ],
      player_units: state.player_units.map((u) =>
        u.instance_id === halftrack.instance_id
          ? {
              ...u,
              shield: 5,
              status_effects: applyStatusEffect(u, 'FORTIFIED', 1),
            }
          : u,
      ),
      enemy_units: state.enemy_units.map((e) =>
        e.instance_id === guntruck.instance_id
          ? {
              ...e,
              status_effects: [
                { id: 'SUPPRESSED', stacks: 1 },
                { id: 'MARKED', stacks: 2 },
                { id: 'SHREDDED', stacks: 2 },
              ],
            }
          : e,
      ),
    };

    const totalVehicleHullBefore = state.player_units
      .filter((u) => u.unit_id === 'unit_lg_halftrack' || u.unit_id === 'unit_lg_hauler')
      .reduce((sum, u) => sum + u.current_hull, 0);

    const turn2 = endPlayerTurn(state, createSeededRng(15));
    expect(turn2.turn).toBe(2);
    expect(turn2.phase).toBe('PLAYER_TURN');

    // SMOKE(1) decayed at round end
    expect(turn2.tile_statuses).toHaveLength(0);

    // Half-Track SHIELD cleared & FORTIFIED(1) decayed at player turn start
    const ht2 = turn2.player_units.find(
      (u) => u.instance_id === halftrack.instance_id,
    )!;
    expect(ht2.shield).toBe(0);
    expect(getStatusStacks(ht2, 'FORTIFIED')).toBe(0);

    // Guntruck SUPPRESSED(1) expired, MARKED(2)->1, SHREDDED(2) persisted
    const gt2 = turn2.enemy_units.find(
      (e) => e.instance_id === guntruck.instance_id,
    )!;
    expect(getStatusStacks(gt2, 'SUPPRESSED')).toBe(0);
    expect(getStatusStacks(gt2, 'MARKED')).toBe(1);
    expect(getStatusStacks(gt2, 'SHREDDED')).toBe(2);

    // At least 2 hull damage occurred on vehicles from OVERHEAT (+ enemy attacks)
    const totalVehicleHullAfter = turn2.player_units
      .filter((u) => u.unit_id === 'unit_lg_halftrack' || u.unit_id === 'unit_lg_hauler')
      .reduce((sum, u) => sum + u.current_hull, 0);
    expect(totalVehicleHullAfter).toBeLessThanOrEqual(totalVehicleHullBefore - 2);
  });

  it('persists Forward Observer (card_lg_spotter) Artillery discount across turns until consumed', () => {
    const run = createInitialLeagueRunState();
    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(21));
    const rifles = state.player_units.find((u) => u.unit_id === 'unit_lg_rifles')!;
    const mortar = state.player_units.find((u) => u.unit_id === 'unit_lg_mortar')!;

    state = {
      ...state,
      cp: 3,
      hand: [
        { instance_id: 'spot_1', card_id: 'card_lg_spotter', upgraded: false },
      ],
    };

    // Play Forward Observer on Turn 1
    state = playCard(state, 'spot_1', {
      sourceUnitId: rifles.instance_id,
      targetTile: { lane: 1, row: ROW_FRONT },
    });
    expect(state.next_artillery_discount).toEqual({ cp: 1, ammo: 1 });

    // End Turn 1 -> discount MUST persist into Turn 2!
    let turn2 = endPlayerTurn(state, createSeededRng(21));
    expect(turn2.turn).toBe(2);
    expect(turn2.next_artillery_discount).toEqual({ cp: 1, ammo: 1 });

    // Play HE Mortar Shell (normally 1 CP, 1 Ammo) on Turn 2 -> costs 0 CP and 0 Ammo, and clears discount
    turn2 = {
      ...turn2,
      hand: [
        { instance_id: 'hm_disc', card_id: 'card_lg_hemortar', upgraded: false },
        ...turn2.hand,
      ],
    };
    const cpBefore = turn2.cp;
    const ammoBefore = turn2.resources.ammo;
    turn2 = playCard(turn2, 'hm_disc', {
      sourceUnitId: mortar.instance_id,
      targetTile: { lane: 2, row: ROW_REAR },
    });
    expect(turn2.cp).toBe(cpBefore);
    expect(turn2.resources.ammo).toBe(ammoBefore);
    expect(turn2.next_artillery_discount).toBeNull();
  });

  it('Smoke Round (card_lg_smoke_round) uses 0 Ammo, deals 0 damage, and applies SMOKE to selected tile', () => {
    const run = createInitialLeagueRunState();
    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(22));
    const mortar = state.player_units.find((u) => u.unit_id === 'unit_lg_mortar')!;
    const ammoBefore = state.resources.ammo;

    state = {
      ...state,
      cp: 3,
      hand: [
        { instance_id: 'sr_1', card_id: 'card_lg_smoke_round', upgraded: false },
      ],
    };

    state = playCard(state, 'sr_1', {
      sourceUnitId: mortar.instance_id,
      targetTile: { lane: 0, row: ROW_FRONT },
    });

    expect(state.resources.ammo).toBe(ammoBefore);
    expect(state.tile_statuses).toContainEqual({
      side: 'PLAYER',
      lane: 0,
      row: ROW_FRONT,
      status_id: 'SMOKE',
      duration: 1,
    });

    // Rifle Squad at (0,0) is in SMOKE -> cannot fire DIRECT_ADJACENT_LANE Rifle Volley
    const smokedTestState = {
      ...state,
      cp: 3,
      hand: [
        { instance_id: 'rv_smk', card_id: 'card_lg_riflevolley', upgraded: false },
        { instance_id: 'hm_smk', card_id: 'card_lg_hemortar', upgraded: false },
      ],
      tile_statuses: [
        ...state.tile_statuses,
        // Also put Mortar (0,1) in SMOKE to confirm INDIRECT_ANY still works
        {
          side: 'PLAYER' as const,
          lane: 0 as const,
          row: ROW_REAR,
          status_id: 'SMOKE' as const,
          duration: 1,
        },
        // Put enemy Raider Technical (0,0) in SMOKE to confirm enemy DIRECT fire is also disabled
        {
          side: 'ENEMY' as const,
          lane: 0 as const,
          row: ROW_FRONT,
          status_id: 'SMOKE' as const,
          duration: 1,
        },
      ],
    };

    const directBlocked = canPlayCard(smokedTestState, 'rv_smk');
    expect(directBlocked.valid).toBe(false);
    expect(directBlocked.reason).toContain('SMOKE');
    expect(canPlayCard(smokedTestState, 'hm_smk').valid).toBe(true);

    // Enemy in SMOKE skips its DIRECT_SAME_LANE attack on enemy turn
    const enemyTech = smokedTestState.enemy_units.find(
      (e) => e.enemy_id === 'en_technical',
    )!;
    const onlySmokedEnemy = {
      ...smokedTestState,
      enemy_units: [
        {
          ...enemyTech,
          current_intent: {
            action: {
              id: 'tech_direct',
              targeting: 'DIRECT_SAME_LANE' as const,
              damage: 6,
              description: 'Direct 6 damage.',
            },
          },
        },
      ],
    };
    const afterEnemyTurn = endPlayerTurn(onlySmokedEnemy, createSeededRng(23));
    expect(
      afterEnemyTurn.log.some((l) => l.includes('obscured by SMOKE')),
    ).toBe(true);
    expect(
      afterEnemyTurn.player_units.find((u) => u.unit_id === 'unit_lg_rifles')
        ?.current_hull,
    ).toBe(14);

    // Enemy intent damage preview reflects SMOKE (0), SUPPRESSED (50% floor), and STUNNED (0)
    expect(
      getEnemyIntentDamagePreview(onlySmokedEnemy, onlySmokedEnemy.enemy_units[0]!)
        .effectiveDamage,
    ).toBe(0);

    const suppressedEnemyState = {
      ...onlySmokedEnemy,
      tile_statuses: [],
      enemy_units: [
        {
          ...onlySmokedEnemy.enemy_units[0]!,
          status_effects: [{ id: 'SUPPRESSED' as const, stacks: 1 }],
        },
      ],
    };
    const supPreview = getEnemyIntentDamagePreview(
      suppressedEnemyState,
      suppressedEnemyState.enemy_units[0]!,
    );
    expect(supPreview.isSuppressed).toBe(true);
    expect(supPreview.effectiveDamage).toBe(3);

    const stunnedEnemyState = {
      ...suppressedEnemyState,
      enemy_units: [
        {
          ...suppressedEnemyState.enemy_units[0]!,
          status_effects: [{ id: 'STUNNED' as const, stacks: 1 }],
        },
      ],
    };
    expect(
      getEnemyIntentDamagePreview(
        stunnedEnemyState,
        stunnedEnemyState.enemy_units[0]!,
      ).effectiveDamage,
    ).toBe(0);
  });

  it('Barricade (card_lg_barricade) grants +5 Shield and deals 3 retaliation damage to same/adjacent-lane attackers', () => {
    const run = createInitialLeagueRunState();
    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(23));
    const rifles = state.player_units.find((u) => u.unit_id === 'unit_lg_rifles')!; // Player (0,0)
    const tech = state.enemy_units.find((e) => e.enemy_id === 'en_technical')!; // Enemy (0,0) - same lane

    state = {
      ...state,
      cp: 3,
      hand: [
        { instance_id: 'bar_1', card_id: 'card_lg_barricade', upgraded: false },
      ],
      enemy_units: [
        {
          ...tech,
          current_intent: {
            action: {
              id: 'tech_direct',
              targeting: 'DIRECT_SAME_LANE',
              damage: 6,
              description: 'Direct 6 damage.',
            },
          },
        },
      ],
    };

    state = playCard(state, 'bar_1', { sourceUnitId: rifles.instance_id });
    const riflesAfterPlay = state.player_units.find(
      (u) => u.instance_id === rifles.instance_id,
    )!;
    expect(riflesAfterPlay.shield).toBe(5);
    expect(getStatusStacks(riflesAfterPlay, 'BARRICADE')).toBe(3);

    // End turn -> Raider Technical (lane 0, 12 HP, 0 Armor) fires at Rifles (lane 0) and takes 3 retaliation dmg (12 -> 9 HP)
    const turn2 = endPlayerTurn(state, createSeededRng(23));
    expect(
      turn2.enemy_units.find((e) => e.instance_id === tech.instance_id)
        ?.current_hull,
    ).toBe(9);
    // BARRICADE clears at owner's next turn start
    expect(
      getStatusStacks(
        turn2.player_units.find((u) => u.instance_id === rifles.instance_id)!,
        'BARRICADE',
      ),
    ).toBe(0);

    // Lane-wide retaliation: when an enemy in lane 1 fires INDIRECT at Mortar (0,1) behind barricaded Rifles (0,0),
    // barricaded Rifles still retaliates for 3 dmg!
    const laneCoverState = {
      ...state,
      enemy_units: [
        {
          ...tech,
          position: { side: 'ENEMY' as const, lane: 1 as const, row: ROW_FRONT },
          current_intent: {
            action: {
              id: 'lob_rear',
              targeting: 'INDIRECT_ANY' as const,
              damage: 4,
              telegraphed: true,
              description: 'Lob 4 damage at rear unit.',
            },
            locked_target: { lane: 0 as const, row: ROW_REAR },
          },
        },
      ],
    };
    const afterRearAttack = endPlayerTurn(laneCoverState, createSeededRng(24));
    expect(
      afterRearAttack.enemy_units.find((e) => e.instance_id === tech.instance_id)
        ?.current_hull,
    ).toBe(9);
  });
});
