import { describe, expect, it } from 'vitest';
import { createInitialLeagueRunState, useGameStore } from '../../../store/useGameStore';
import {
  confirmDeployment,
  createSeededRng,
  endPlayerTurn,
  initCombat,
  playCard,
  ROW_FRONT,
  ROW_REAR,
} from '../index';
import { getStatusStacks } from '../statusEffects';

describe('Engine Caveats & Card Resolution Fixes', () => {
  it('executes enemy ambush turn before Player Turn 1 when enemyActsFirst is true', () => {
    const run = createInitialLeagueRunState();
    const initialTotalHull = run.roster.reduce((sum, u) => sum + u.current_hull, 0);

    // 1. Deployment flow: pauses in DEPLOYMENT with pending_enemy_ambush, then enemies strike on confirmDeployment
    const deployState = initCombat(run, 'enc_s1_infantry', createSeededRng(7), {
      startInDeployment: true,
      enemyActsFirst: true,
    });
    expect(deployState.phase).toBe('DEPLOYMENT');
    expect(deployState.pending_enemy_ambush).toBe(true);

    const afterConfirm = confirmDeployment(deployState, createSeededRng(8));
    expect(afterConfirm.phase).toBe('PLAYER_TURN');
    expect(afterConfirm.pending_enemy_ambush).toBe(false);
    expect(afterConfirm.turn).toBe(1);
    expect(afterConfirm.hand.length).toBeGreaterThan(0);
    const postAmbushHull = afterConfirm.player_units.reduce(
      (sum, u) => sum + u.current_hull,
      0,
    );
    expect(postAmbushHull).toBeLessThan(initialTotalHull);
    expect(
      afterConfirm.last_events.some(
        (e) => e.type === 'ATTACK_FIRED' && e.attackerSide === 'ENEMY',
      ),
    ).toBe(true);

    // 2. Headless non-deployment flow: executes ambush immediately inside initCombat
    const immediateState = initCombat(run, 'enc_s1_infantry', createSeededRng(7), {
      startInDeployment: false,
      enemyActsFirst: true,
    });
    expect(immediateState.phase).toBe('PLAYER_TURN');
    expect(immediateState.pending_enemy_ambush).toBe(false);
    const immediateHull = immediateState.player_units.reduce(
      (sum, u) => sum + u.current_hull,
      0,
    );
    expect(immediateHull).toBeLessThan(initialTotalHull);
  });

  it('moves en_bounty_rig into the Supply Truck lane before firing DIRECT_SAME_LANE', () => {
    const run = createInitialLeagueRunState();
    // Place Bullion Hauler alone in Lane 2 (Rear), no player unit in Lane 2 Front
    run.roster = run.roster.map((u) => {
      if (u.unit_id === 'unit_lg_hauler') {
        return { ...u, position: { side: 'PLAYER', lane: 2, row: ROW_REAR } };
      }
      if (u.unit_id === 'unit_lg_halftrack') {
        return { ...u, position: { side: 'PLAYER', lane: 0, row: ROW_FRONT } };
      }
      if (u.unit_id === 'unit_lg_rifles') {
        return { ...u, position: { side: 'PLAYER', lane: 1, row: ROW_FRONT } };
      }
      return { ...u, position: { side: 'PLAYER', lane: 0, row: ROW_REAR } };
    });

    // Spawn Bounty Hunters: en_bounty_rig at (0,0) & (2,0) — remove the (2,0) rig so Lane 2 Front is empty
    let state = initCombat(run, 'enc_el_bounty', createSeededRng(11));
    state = {
      ...state,
      enemy_units: state.enemy_units.filter(
        (e) => !(e.enemy_id === 'en_bounty_rig' && e.position.lane === 2),
      ),
    };
    const hunterBefore = state.enemy_units.find(
      (e) => e.enemy_id === 'en_bounty_rig',
    )!;
    expect(hunterBefore.position.lane).toBe(0);
    const haulerBefore = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_hauler',
    )!;

    const afterTurn = endPlayerTurn(state, createSeededRng(12));
    const hunterAfter = afterTurn.enemy_units.find(
      (e) => e.instance_id === hunterBefore.instance_id,
    )!;
    const haulerAfter = afterTurn.player_units.find(
      (u) => u.instance_id === haulerBefore.instance_id,
    )!;

    // Hunter shifted from Lane 0 to Lane 2 (Supply Truck's lane) and hit the Bullion Hauler
    expect(hunterAfter.position.lane).toBe(2);
    expect(haulerAfter.current_hull).toBeLessThan(haulerBefore.current_hull);
  });

  it('grants GAIN_ARMOR_TEMP in ROW_REAR for card_lg_hauler_brace & card_lg_vault_lockdown, while card_lg_entrench still requires ROW_FRONT', () => {
    const run = createInitialLeagueRunState();
    run.roster.push(
      {
        instance_id: 'unit_lg_armored_hauler_1',
        unit_id: 'unit_lg_armored_hauler',
        current_hull: 28,
        max_hull: 28,
        armor: 4,
        shield: 0,
        position: { side: 'PLAYER', lane: 2, row: ROW_REAR },
        mod_id: null,
        status_effects: [],
        cargo_assigned: 0,
        cargo_threshold_triggered: false,
      },
      {
        instance_id: 'unit_lg_engineers_1',
        unit_id: 'unit_lg_engineers',
        current_hull: 14,
        max_hull: 14,
        armor: 1,
        shield: 0,
        position: { side: 'PLAYER', lane: 2, row: ROW_FRONT },
        mod_id: null,
        status_effects: [],
        cargo_assigned: 0,
        cargo_threshold_triggered: false,
      },
    );

    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(21));
    state = {
      ...state,
      cp: 5,
      hand: [
        { instance_id: 'c_hauler', card_id: 'card_lg_hauler_brace', upgraded: false },
        { instance_id: 'c_vault', card_id: 'card_lg_vault_lockdown', upgraded: false },
        { instance_id: 'c_entrench', card_id: 'card_lg_entrench', upgraded: false },
      ],
    };

    // Hauler is in ROW_REAR -> should STILL get +1 temp_armor
    state = playCard(state, 'c_hauler', {}, createSeededRng(22));
    expect(
      state.player_units.find((u) => u.unit_id === 'unit_lg_hauler')?.temp_armor,
    ).toBe(1);

    // Vault Truck is in ROW_REAR -> should STILL get +2 temp_armor
    state = playCard(state, 'c_vault', {}, createSeededRng(23));
    expect(
      state.player_units.find((u) => u.unit_id === 'unit_lg_armored_hauler')
        ?.temp_armor,
    ).toBe(2);

    // Engineers in ROW_FRONT -> gets +2 temp_armor from card_lg_entrench
    state = playCard(state, 'c_entrench', {}, createSeededRng(24));
    expect(
      state.player_units.find((u) => u.unit_id === 'unit_lg_engineers')
        ?.temp_armor,
    ).toBe(2);

    // Engineers in ROW_REAR -> card_lg_entrench should NOT grant temp_armor
    let rearState = {
      ...state,
      cp: 3,
      player_units: state.player_units.map((u) =>
        u.unit_id === 'unit_lg_engineers'
          ? { ...u, temp_armor: 0, position: { ...u.position, row: ROW_REAR } }
          : u,
      ),
      hand: [
        { instance_id: 'c_entrench_rear', card_id: 'card_lg_entrench', upgraded: false },
      ],
    };
    rearState = playCard(rearState, 'c_entrench_rear', {}, createSeededRng(25));
    expect(
      rearState.player_units.find((u) => u.unit_id === 'unit_lg_engineers')
        ?.temp_armor,
    ).toBe(0);
  });

  it('applies FORTIFIED to targetUnitId for card_lg_eng_fortify and shields all allies for card_lg_cmd_salvo', () => {
    const run = createInitialLeagueRunState();
    run.roster.push(
      {
        instance_id: 'unit_lg_engineers_1',
        unit_id: 'unit_lg_engineers',
        current_hull: 14,
        max_hull: 14,
        armor: 1,
        shield: 0,
        position: { side: 'PLAYER', lane: 2, row: ROW_FRONT },
        mod_id: null,
        status_effects: [],
        cargo_assigned: 0,
        cargo_threshold_triggered: false,
      },
      {
        instance_id: 'unit_lg_command_1',
        unit_id: 'unit_lg_command',
        current_hull: 16,
        max_hull: 16,
        armor: 2,
        shield: 0,
        position: { side: 'PLAYER', lane: 2, row: ROW_REAR },
        mod_id: null,
        status_effects: [],
        cargo_assigned: 0,
        cargo_threshold_triggered: false,
      },
    );

    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(31));
    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!;
    state = {
      ...state,
      cp: 5,
      player_units: state.player_units.map((u) => ({ ...u, shield: 0 })),
      hand: [
        { instance_id: 'c_fortify', card_id: 'card_lg_eng_fortify', upgraded: false },
        { instance_id: 'c_salvo', card_id: 'card_lg_cmd_salvo', upgraded: false },
      ],
    };

    // Play Field Fortifications targeting Heavy Half-Track
    state = playCard(
      state,
      'c_fortify',
      { targetUnitId: halftrack.instance_id },
      createSeededRng(32),
    );
    const htAfter = state.player_units.find(
      (u) => u.instance_id === halftrack.instance_id,
    )!;
    const engAfter = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_engineers',
    )!;
    expect(htAfter.shield).toBe(7);
    expect(getStatusStacks(htAfter, 'FORTIFIED')).toBe(1);
    expect(getStatusStacks(engAfter, 'FORTIFIED')).toBe(0);

    // Play Coordinated Volley -> every alive friendly unit gains +5 Shield
    state = playCard(state, 'c_salvo', {}, createSeededRng(33));
    for (const unit of state.player_units) {
      if (unit.instance_id === halftrack.instance_id) {
        expect(unit.shield).toBe(12);
      } else {
        expect(unit.shield).toBe(5);
      }
    }
  });

  it('applies Siege Protocol SHREDDED across AoE ARTILLERY attacks (Rolling Barrage, Airburst Shrapnel, Siege Shell)', () => {
    const run = createInitialLeagueRunState();
    run.roster.push({
      instance_id: 'unit_lg_howitzer_1',
      unit_id: 'unit_lg_howitzer',
      current_hull: 16,
      max_hull: 16,
      armor: 1,
      shield: 0,
      position: { side: 'PLAYER', lane: 2, row: ROW_REAR },
      mod_id: null,
      status_effects: [],
      cargo_assigned: 0,
      cargo_threshold_triggered: false,
    });

    let state = initCombat(run, 'enc_el_artillery', createSeededRng(41));
    // Boost enemy HP so they survive to verify SHREDDED stacks
    state = {
      ...state,
      cp: 10,
      resources: { ...state.resources, ammo: 20 },
      active_powers: ['card_lg_siege_protocol'],
      enemy_units: state.enemy_units.map((e) => ({
        ...e,
        current_hull: 100,
        max_hull: 100,
      })),
      hand: [
        { instance_id: 'c_barrage', card_id: 'card_lg_rolling_barrage', upgraded: false },
        { instance_id: 'c_shrapnel', card_id: 'card_lg_shrapnel', upgraded: false },
        { instance_id: 'c_shell', card_id: 'card_lg_howitzer_shell', upgraded: false },
      ],
    };

    // 1. Rolling Barrage on ROW_FRONT -> hits Front-0 & Front-1
    state = playCard(state, 'c_barrage', { targetRow: ROW_FRONT }, createSeededRng(42));
    for (const e of state.enemy_units.filter((u) => u.position.row === ROW_FRONT)) {
      expect(getStatusStacks(e, 'SHREDDED')).toBe(1);
    }

    // 2. Airburst Shrapnel on Lane 0 -> hits Front-0 & Rear-0
    state = playCard(
      state,
      'c_shrapnel',
      { targetTile: { lane: 0, row: ROW_FRONT } },
      createSeededRng(43),
    );
    expect(
      getStatusStacks(
        state.enemy_units.find((e) => e.position.lane === 0 && e.position.row === ROW_FRONT)!,
        'SHREDDED',
      ),
    ).toBe(2);
    expect(
      getStatusStacks(
        state.enemy_units.find((e) => e.position.lane === 0 && e.position.row === ROW_REAR)!,
        'SHREDDED',
      ),
    ).toBe(1);

    // 3. Siege Shell (INDIRECT_AOE_CROSS) centered on (1, 1) -> hits (1,1), (0,1), (1,0)
    state = playCard(
      state,
      'c_shell',
      { targetTile: { lane: 1, row: ROW_REAR } },
      createSeededRng(44),
    );
    expect(
      getStatusStacks(
        state.enemy_units.find((e) => e.position.lane === 1 && e.position.row === ROW_REAR)!,
        'SHREDDED',
      ),
    ).toBe(1);
  });

  it('defers exiting COMBAT_STATE and bumps combatEventBatchId on lethal combat end until finalizeCombatOutcome is called', () => {
    useGameStore.getState().resetRun(99);
    const run = createInitialLeagueRunState();
    let combat = initCombat(run, 'enc_s1_scouts', createSeededRng(51));
    // Leave 1 enemy with 1 HP so a single Autocannon Burst ends combat
    const firstEnemy = combat.enemy_units[0]!;
    combat = {
      ...combat,
      cp: 3,
      enemy_units: [
        {
          ...firstEnemy,
          current_hull: 1,
          armor: 0,
          position: { side: 'ENEMY', lane: 1, row: ROW_FRONT },
        },
      ],
      hand: [{ instance_id: 'kill_shot', card_id: 'card_lg_autocannon', upgraded: false }],
    };

    useGameStore.setState({
      run: { ...run, phase: 'COMBAT_STATE' },
      combat,
      combatEventBatchId: 1,
      selectedCardInstanceId: 'kill_shot',
    });

    useGameStore.getState().playSelectedCard({
      targetTile: { lane: 1, row: ROW_FRONT },
    });

    // CombatScreen stays mounted (run.phase === 'COMBAT_STATE') and batchId incremented for final VFX
    const mid = useGameStore.getState();
    expect(mid.combat?.phase).toBe('VICTORY_ELIMINATION');
    expect(mid.run.phase).toBe('COMBAT_STATE');
    expect(mid.combatEventBatchId).toBe(2);
    expect(mid.pendingRewards).toBeNull();

    // Calling finalizeCombatOutcome transitions to POST_NODE_REWARDS with rewards
    useGameStore.getState().finalizeCombatOutcome();
    const after = useGameStore.getState();
    expect(after.run.phase).toBe('POST_NODE_REWARDS');
    expect(after.pendingRewards).not.toBeNull();
  });
});
