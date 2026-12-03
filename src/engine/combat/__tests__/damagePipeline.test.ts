import { describe, expect, it } from 'vitest';
import { createInitialLeagueRunState } from '../../../store/useGameStore';
import {
  applyDamageToEnemyUnit,
  applyDamageToPlayerUnit,
  applyStatusEffect,
  createSeededRng,
  getEffectiveUnitArmor,
  getRosterUnitEffectiveArmor,
  initCombat,
  ROW_FRONT,
  ROW_REAR,
} from '../index';

describe('7-Step Damage & Cargo Pipeline', () => {
  it('executes exact order: Base -> Flat Bonus -> SUPPRESSED (floor) -> MARKED (floor) -> Armor/Pierce/SHREDDED -> Shield -> Hull', () => {
    const run = createInitialLeagueRunState();
    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(1));
    // en_guntruck has 20 Hull, 2 Armor
    const guntruck = state.enemy_units.find(
      (e) => e.enemy_id === 'en_guntruck',
    )!;

    // Give guntruck MARKED (1), 1 SHREDDED, and 3 Shield
    state = {
      ...state,
      enemy_units: state.enemy_units.map((e) =>
        e.instance_id === guntruck.instance_id
          ? {
              ...e,
              shield: 3,
              status_effects: [
                { id: 'MARKED', stacks: 1 },
                { id: 'SHREDDED', stacks: 1 },
              ],
            }
          : e,
      ),
    };

    // Math verification:
    // 1. Base = 9
    // 2. +2 flat bonus => 11; SUPPRESSED => floor(11 * 0.5) = 5
    // 3. MARKED => floor(5 * 1.5) = 7
    // 4. Armor = 2 - 1 SHREDDED = 1; armor_pierce = 0 => effective_armor = 1 => 7 - 1 = 6
    // 5. Shield absorbs 3 => remaining = 3
    // 6. Hull: 20 - 3 = 17
    const res = applyDamageToEnemyUnit(state, guntruck.instance_id, {
      baseDamage: 9,
      flatAttackerBonus: 2,
      attackerSuppressed: true,
      armorPierce: 0,
    });

    expect(res.finalDamageBeforeShield).toBe(6);
    expect(res.shieldAbsorbed).toBe(3);
    expect(res.hullDamage).toBe(3);
    const updated = res.state.enemy_units.find(
      (e) => e.instance_id === guntruck.instance_id,
    )!;
    expect(updated.shield).toBe(0);
    expect(updated.current_hull).toBe(17);
  });

  it('applies armor_pierce cleanly without reducing effective armor below 0', () => {
    const run = createInitialLeagueRunState();
    const state = initCombat(run, 'enc_s1_scouts', createSeededRng(2));
    const guntruck = state.enemy_units.find(
      (e) => e.enemy_id === 'en_guntruck',
    )!; // 2 Armor

    const res = applyDamageToEnemyUnit(state, guntruck.instance_id, {
      baseDamage: 8,
      armorPierce: 4, // > 2 Armor -> effective armor 0
    });
    expect(res.hullDamage).toBe(8);
  });

  it('protects ROW_REAR unit from AoE damage when front unit in same lane is FORTIFIED', () => {
    const run = createInitialLeagueRunState();
    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(3));
    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!; // (1,0)
    const hauler = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_hauler',
    )!; // (1,1) directly behind Half-Track

    state = {
      ...state,
      player_units: state.player_units.map((u) =>
        u.instance_id === halftrack.instance_id
          ? { ...u, status_effects: applyStatusEffect(u, 'FORTIFIED', 1) }
          : u,
      ),
    };

    const aoeRes = applyDamageToPlayerUnit(state, hauler.instance_id, {
      baseDamage: 10,
      isAoe: true,
    });
    expect(aoeRes.hullDamage).toBe(0);
    expect(aoeRes.finalDamageBeforeShield).toBe(0);
  });

  it('enforces Supply Truck 50% Cargo loss threshold once and destroys remaining Cargo at 0 Hull', () => {
    const run = createInitialLeagueRunState();
    let state = initCombat(run, 'enc_s1_scouts', createSeededRng(4));
    // Bullion Hauler: 18 max_hull, 2 Armor (+1 from Half-Track in front = 3 Armor), 1 Shield on Turn 1, 4 Cargo assigned
    const hauler = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_hauler',
    )!;

    // Deal 10 ignoreArmor/ignoreShield damage -> Hull 18 -> 8 (< 50% of 18 = 9) => loses 1 Cargo
    const hit1 = applyDamageToPlayerUnit(state, hauler.instance_id, {
      baseDamage: 10,
      ignoreArmor: true,
      ignoreShield: true,
    });
    expect(hit1.cargoLost).toBe(1);
    expect(hit1.state.resources.cargo).toBe(3);

    // Second non-lethal hit (2 dmg -> Hull 6) does NOT trigger 50% threshold again
    const hit2 = applyDamageToPlayerUnit(hit1.state, hauler.instance_id, {
      baseDamage: 2,
      ignoreArmor: true,
      ignoreShield: true,
    });
    expect(hit2.cargoLost).toBe(0);
    expect(hit2.state.resources.cargo).toBe(3);

    // Lethal hit (6 dmg -> Hull 0) destroys all remaining 3 Cargo
    const hit3 = applyDamageToPlayerUnit(hit2.state, hauler.instance_id, {
      baseDamage: 6,
      ignoreArmor: true,
      ignoreShield: true,
    });
    expect(hit3.targetDestroyed).toBe(true);
    expect(hit3.cargoLost).toBe(3);
    expect(hit3.state.resources.cargo).toBe(0);
  });

  it('respects mod_reinforced_bed lowering Cargo threshold from 50% to 25% Hull', () => {
    const run = createInitialLeagueRunState();
    run.roster = run.roster.map((u) =>
      u.unit_id === 'unit_lg_hauler'
        ? { ...u, mod_id: 'mod_reinforced_bed' }
        : u,
    );
    const state = initCombat(run, 'enc_s1_scouts', createSeededRng(5));
    const hauler = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_hauler',
    )!;

    // Drop Hull 18 -> 6 (33% Hull: below 50%, above 25% = 4.5) => 0 Cargo lost
    const hit1 = applyDamageToPlayerUnit(state, hauler.instance_id, {
      baseDamage: 12,
      ignoreArmor: true,
      ignoreShield: true,
    });
    expect(hit1.cargoLost).toBe(0);
    expect(hit1.state.resources.cargo).toBe(4);

    // Drop Hull 6 -> 4 (< 4.5) => 1 Cargo lost
    const hit2 = applyDamageToPlayerUnit(hit1.state, hauler.instance_id, {
      baseDamage: 2,
      ignoreArmor: true,
      ignoreShield: true,
    });
    expect(hit2.cargoLost).toBe(1);
    expect(hit2.state.resources.cargo).toBe(3);
  });

  it('computes effective armor with Reactive Plate (+2) and Half-Track cover (+1) in and out of combat', () => {
    const run = createInitialLeagueRunState();
    run.roster = run.roster.map((u) => {
      if (u.unit_id === 'unit_lg_halftrack') {
        return {
          ...u,
          mod_id: 'mod_reactive_plate',
          position: { side: 'PLAYER', lane: 0, row: ROW_FRONT },
        };
      }
      if (u.unit_id === 'unit_lg_hauler') {
        return {
          ...u,
          position: { side: 'PLAYER', lane: 0, row: ROW_REAR },
        };
      }
      return u;
    });

    const halftrackRoster = run.roster.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    );
    const haulerRoster = run.roster.find((u) => u.unit_id === 'unit_lg_hauler');
    expect(halftrackRoster).toBeDefined();
    expect(haulerRoster).toBeDefined();
    if (!halftrackRoster || !haulerRoster) return;

    // Out of combat: Half-Track base 4 + Reactive Plate 2 = 6; Hauler behind Half-Track = base 2 + cover 1 = 3
    expect(getRosterUnitEffectiveArmor(run.roster, halftrackRoster)).toBe(6);
    expect(getRosterUnitEffectiveArmor(run.roster, haulerRoster)).toBe(3);

    // In combat: matches effective armor helper
    const state = initCombat(run, 'enc_s1_scouts', createSeededRng(9));
    const halftrackCombat = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    );
    const haulerCombat = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_hauler',
    );
    expect(halftrackCombat).toBeDefined();
    expect(haulerCombat).toBeDefined();
    if (!halftrackCombat || !haulerCombat) return;

    expect(getEffectiveUnitArmor(state, halftrackCombat)).toBe(6);
    expect(getEffectiveUnitArmor(state, haulerCombat)).toBe(3);
  });
});
