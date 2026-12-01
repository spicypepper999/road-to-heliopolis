import { describe, expect, it } from 'vitest';
import { createInitialLeagueRunState } from '../../../store/useGameStore';
import { STATUS_EFFECT_IDS } from '../../../types';
import {
  confirmDeployment,
  createSeededRng,
  formatStatusDecay,
  initCombat,
  repositionDeploymentUnit,
  ROW_FRONT,
  ROW_REAR,
  STATUS_EFFECT_REGISTRY,
} from '../index';

describe('Pre-Battle Unit Placement Phase (DEPLOYMENT) & Status Registry', () => {
  it('starts in DEPLOYMENT with 0 cards drawn and Turn 1 enemy intents visible when startInDeployment is true', () => {
    const run = createInitialLeagueRunState();
    const state = initCombat(run, 'enc_s1_infantry', createSeededRng(42), {
      startInDeployment: true,
    });

    expect(state.phase).toBe('DEPLOYMENT');
    expect(state.turn).toBe(1);
    expect(state.hand).toHaveLength(0);
    expect(state.draw_pile).toHaveLength(13);
    // Enemies already spawned and rolled Turn 1 intents
    expect(state.enemy_units.length).toBeGreaterThan(0);
    for (const enemy of state.enemy_units) {
      expect(enemy.current_intent).not.toBeNull();
    }
  });

  it('allows free move and swap anywhere on the 3x2 grid during DEPLOYMENT and updates enemy FLANK intents live', () => {
    const run = createInitialLeagueRunState();
    // Even with 0 Fuel, DEPLOYMENT allows free repositioning of VEHICLE/ARMORED units
    run.resources.fuel = 0;

    let state = initCombat(run, 'enc_s1_infantry', createSeededRng(43), {
      startInDeployment: true,
    });

    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!; // (1,0)
    const mortar = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_mortar',
    )!; // (0,1)

    // Move Half-Track to empty Right-Front (2,0) -> plugs empty lane 2!
    state = repositionDeploymentUnit(state, halftrack.instance_id, {
      lane: 2,
      row: ROW_FRONT,
    });
    expect(
      state.player_units.find((u) => u.instance_id === halftrack.instance_id)
        ?.position,
    ).toEqual({ side: 'PLAYER', lane: 2, row: ROW_FRONT });

    // Enemy Front-R Technical (lane 2) is no longer flanking!
    const rightTech = state.enemy_units.find(
      (e) => e.enemy_id === 'en_technical',
    )!;
    expect(rightTech.current_intent?.isFlanking).toBe(false);

    // Swap Half-Track (2,0) with non-adjacent Mortar (0,1) freely during deployment
    state = repositionDeploymentUnit(state, halftrack.instance_id, {
      lane: 0,
      row: ROW_REAR,
    });
    expect(
      state.player_units.find((u) => u.instance_id === halftrack.instance_id)
        ?.position,
    ).toEqual({ side: 'PLAYER', lane: 0, row: ROW_REAR });
    expect(
      state.player_units.find((u) => u.instance_id === mortar.instance_id)
        ?.position,
    ).toEqual({ side: 'PLAYER', lane: 2, row: ROW_FRONT });
  });

  it('confirmDeployment starts Turn 1, applies Turn 1 relics/passives, and draws 5 cards', () => {
    const run = createInitialLeagueRunState();
    const deployed = initCombat(run, 'enc_s1_scouts', createSeededRng(44), {
      startInDeployment: true,
    });

    const turn1 = confirmDeployment(deployed, createSeededRng(44));
    expect(turn1.phase).toBe('PLAYER_TURN');
    expect(turn1.turn).toBe(1);
    expect(turn1.cp).toBe(4); // 3 base + 1 League Standard
    expect(turn1.hand).toHaveLength(6);
    expect(
      turn1.player_units.find((u) => u.unit_id === 'unit_lg_hauler')?.shield,
    ).toBe(1);

    // Repositioning after deployment is rejected
    const halftrack = turn1.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!;
    expect(() =>
      repositionDeploymentUnit(turn1, halftrack.instance_id, {
        lane: 2,
        row: ROW_FRONT,
      }),
    ).toThrow(/DEPLOYMENT/);
  });

  it('defines tooltip metadata and human-readable decay rules for all 10 StatusEffectIds', () => {
    for (const statusId of STATUS_EFFECT_IDS) {
      const def = STATUS_EFFECT_REGISTRY[statusId];
      expect(def, `Missing registry entry for ${statusId}`).toBeDefined();
      expect(def.id).toBe(statusId);
      expect(def.name.length).toBeGreaterThan(0);
      expect(def.description.length).toBeGreaterThan(0);
      expect(formatStatusDecay(def.decay).length).toBeGreaterThan(0);
    }
  });
});
