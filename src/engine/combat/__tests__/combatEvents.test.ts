import { describe, expect, it } from 'vitest';
import { createInitialLeagueRunState } from '../../../store/useGameStore';
import {
  applyDamageToPlayerUnit,
  createSeededRng,
  endPlayerTurnWithEvents,
  initCombat,
  playCardWithEvents,
  predictCardTargetDamage,
  ROW_FRONT,
  ROW_REAR,
} from '../index';

describe('Deterministic CombatEvent[] Queue & Damage Preview', () => {
  it('emits CARD_PLAYED, ATTACK_FIRED, DAMAGE_RESOLVED, and UNIT_DESTROYED deterministically', () => {
    const run = createInitialLeagueRunState();
    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(501));
    const mortar = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_mortar',
    )!;

    // Lower enemy Scrap Mortar (2,1) to 5 HP so a 7 dmg HE Mortar Shell destroys it
    state = {
      ...state,
      cp: 3,
      hand: [
        { instance_id: 'ev_hm', card_id: 'card_lg_hemortar', upgraded: false },
      ],
      enemy_units: state.enemy_units.map((e) =>
        e.enemy_id === 'en_raider_mtr' ? { ...e, current_hull: 5 } : e,
      ),
    };

    const preview = predictCardTargetDamage(
      state,
      'ev_hm',
      { lane: 2, row: ROW_REAR },
      mortar.instance_id,
    );
    expect(preview).toEqual({
      totalDamage: 7,
      armorBlocked: 0,
      shieldAbsorbed: 0,
      hullDamage: 7,
      hits: 1,
      isFlanking: false,
    });

    const { events } = playCardWithEvents(state, 'ev_hm', {
      sourceUnitId: mortar.instance_id,
      targetTile: { lane: 2, row: ROW_REAR },
    });

    expect(events.map((e) => e.type)).toEqual([
      'CARD_PLAYED',
      'ATTACK_FIRED',
      'DAMAGE_RESOLVED',
      'UNIT_DESTROYED',
    ]);
    const dmgEv = events.find((e) => e.type === 'DAMAGE_RESOLVED');
    expect(dmgEv?.type === 'DAMAGE_RESOLVED' && dmgEv.hullDamage).toBe(7);
  });

  it('emits CARGO_LOST event when Supply Truck drops below 50% hull', () => {
    const run = createInitialLeagueRunState();
    const state = initCombat(run, 'enc_s1_scouts', createSeededRng(502));
    const hauler = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_hauler',
    )!;

    const res = applyDamageToPlayerUnit(state, hauler.instance_id, {
      baseDamage: 10,
      ignoreArmor: true,
      ignoreShield: true,
    });

    const cargoEv = res.state.last_events.find((e) => e.type === 'CARGO_LOST');
    expect(cargoEv).toBeDefined();
    expect(cargoEv?.type === 'CARGO_LOST' && cargoEv.amount).toBe(1);
    expect(cargoEv?.type === 'CARGO_LOST' && cargoEv.remainingCargo).toBe(3);
  });

  it('emits flank ATTACK_FIRED and TURN_STARTED during enemy turn resolution', () => {
    const run = createInitialLeagueRunState();
    // enc_s1_infantry has en_technical at (2,0) while Player Lane 2 is empty -> Flank Shot!
    const state = initCombat(run, 'enc_s1_infantry', createSeededRng(503));
    const { events } = endPlayerTurnWithEvents(state, createSeededRng(503));

    expect(events.some((e) => e.type === 'ATTACK_FIRED')).toBe(true);
    expect(events.some((e) => e.type === 'DAMAGE_RESOLVED')).toBe(true);
    expect(
      events.some(
        (e) => e.type === 'TURN_STARTED' && e.turn === 2 && e.side === 'PLAYER',
      ),
    ).toBe(true);
  });

  it('predicts Massed Fire and armor mitigation accurately on card hover preview', () => {
    const run = createInitialLeagueRunState();
    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(504));
    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!;
    // Simulate 1 shot already fired down Center lane -> next shot gets +2 Massed Fire
    state = {
      ...state,
      lane_fire_count: [0, 1, 0],
      hand: [
        { instance_id: 'ev_ac', card_id: 'card_lg_autocannon', upgraded: false },
      ],
    };

    // Guntruck at (1,0) has 2 Armor: 6 base + 2 Massed Fire - 2 Armor = 6 hull dmg
    const preview = predictCardTargetDamage(
      state,
      'ev_ac',
      { lane: 1, row: ROW_FRONT },
      halftrack.instance_id,
    );
    expect(preview).toEqual({
      totalDamage: 6,
      armorBlocked: 2,
      shieldAbsorbed: 0,
      hullDamage: 6,
      hits: 1,
      isFlanking: false,
    });
  });
});
