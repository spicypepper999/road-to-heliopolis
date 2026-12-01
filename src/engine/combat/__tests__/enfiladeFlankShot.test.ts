import { describe, expect, it } from 'vitest';
import { createInitialLeagueRunState } from '../../../store/useGameStore';
import {
  createSeededRng,
  endPlayerTurn,
  initCombat,
  movePlayerUnit,
  playCard,
  refreshDynamicEnemyIntents,
  resolveDirectSameLaneTarget,
  ROW_FRONT,
  ROW_REAR,
} from '../index';

describe('Enfilade / Flank Shot Rule (DIRECT_SAME_LANE)', () => {
  it('empty Right lane -> Enemy Right-lane unit flanks Center Rear, bypassing Center Front', () => {
    const run = createInitialLeagueRunState();
    // Default League formation:
    // L0: Rifles (0,0), Mortar (0,1)
    // L1: Half-Track (1,0), Bullion Hauler (1,1)
    // L2: EMPTY!
    // enc_s1_infantry has en_technical at Front-R (2,0) with DIRECT_SAME_LANE
    let state = initCombat(run, 'enc_s1_infantry', createSeededRng(100));

    // Direct resolver from enemy lane 2 onto PLAYER grid should flank (1,1) Bullion Hauler
    const res = resolveDirectSameLaneTarget(state, 'PLAYER', 2);
    expect(res).toEqual({
      targetCoord: { lane: 1, row: ROW_REAR },
      isFlanking: true,
    });

    // Force Front-R Raider Technical to use its stationary 6 dmg DIRECT_SAME_LANE shot and remove other enemies
    const tech = state.enemy_units.find((e) => e.enemy_id === 'en_technical')!;
    state = {
      ...state,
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
            isFlanking: true,
            preview_target: { lane: 1, row: ROW_REAR },
          },
        },
      ],
    };

    const halftrackBefore = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!.current_hull;
    const haulerBefore = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_hauler',
    )!.current_hull; // 18 HP, 2 armor + 1 Half-Track rear cover = 3 armor, 1 shield

    const turn2 = endPlayerTurn(state, createSeededRng(101));

    // Half-Track at Center Front (1,0) was bypassed (0 damage!)
    expect(
      turn2.player_units.find((u) => u.unit_id === 'unit_lg_halftrack')
        ?.current_hull,
    ).toBe(halftrackBefore);

    // Bullion Hauler at Center Rear (1,1) took the Flank Shot:
    // 6 base + 3 Rigid Doctrine Flank Vulnerability = 9 dmg - 3 armor = 6 -> 1 shield + 5 hull (18 -> 13)
    expect(
      turn2.player_units.find((u) => u.unit_id === 'unit_lg_hauler')
        ?.current_hull,
    ).toBe(haulerBefore - 5);
  });

  it('empty Right lane with empty Center Rear -> Enemy Right-lane unit falls back to Center Front', () => {
    const run = createInitialLeagueRunState();
    // Move Bullion Hauler out of Center Rear (1,1) -> Left Rear, leaving Center Rear empty
    run.roster = run.roster.map((u) => {
      if (u.unit_id === 'unit_lg_hauler') {
        return { ...u, position: { side: 'PLAYER', lane: 0, row: ROW_REAR } };
      }
      if (u.unit_id === 'unit_lg_mortar') {
        return { ...u, current_hull: 0 };
      }
      return u;
    });

    const state = initCombat(run, 'enc_s1_infantry', createSeededRng(102));
    // Lane 2 is empty; nearest occupied lane is Lane 1; Lane 1 Rear is empty -> falls back to Lane 1 Front (1,0)
    const res = resolveDirectSameLaneTarget(state, 'PLAYER', 2);
    expect(res).toEqual({
      targetCoord: { lane: 1, row: ROW_FRONT },
      isFlanking: true,
    });
  });

  it('empty Center lane tie-breaker -> prefers lane with SUPPLY unit, or Left lane (0) if tied', () => {
    const run = createInitialLeagueRunState();
    // Case A: Center (1) empty; Left (0) has Half-Track & Rifles; Right (2) has Bullion Hauler (SUPPLY) & Mortar
    run.roster = run.roster.map((u) => {
      if (u.unit_id === 'unit_lg_halftrack') {
        return { ...u, position: { side: 'PLAYER', lane: 0, row: ROW_FRONT } };
      }
      if (u.unit_id === 'unit_lg_rifles') {
        return { ...u, position: { side: 'PLAYER', lane: 0, row: ROW_REAR } };
      }
      if (u.unit_id === 'unit_lg_mortar') {
        return { ...u, position: { side: 'PLAYER', lane: 2, row: ROW_FRONT } };
      }
      if (u.unit_id === 'unit_lg_hauler') {
        return { ...u, position: { side: 'PLAYER', lane: 2, row: ROW_REAR } };
      }
      return u;
    });

    const stateSupplyRight = initCombat(run, 'enc_s1_scouts', createSeededRng(103));
    // Equidistant Left (0) vs Right (2) -> Right has SUPPLY unit -> flanks (2, 1)
    expect(resolveDirectSameLaneTarget(stateSupplyRight, 'PLAYER', 1)).toEqual({
      targetCoord: { lane: 2, row: ROW_REAR },
      isFlanking: true,
    });

    // Case B: Neither Left nor Right has an alive SUPPLY unit -> tie-breaker picks lower lane index (0)
    const noSupplyState = {
      ...stateSupplyRight,
      player_units: stateSupplyRight.player_units.map((u) =>
        u.unit_id === 'unit_lg_hauler' ? { ...u, current_hull: 0 } : u,
      ),
    };
    expect(resolveDirectSameLaneTarget(noSupplyState, 'PLAYER', 1)).toEqual({
      targetCoord: { lane: 0, row: ROW_REAR },
      isFlanking: true,
    });
  });

  it('moving a unit into the empty lane before enemy resolution cancels the Flank Shot and restores Hard Cover', () => {
    const run = createInitialLeagueRunState();
    let state = initCombat(run, 'enc_s1_infantry', createSeededRng(104));
    const tech = state.enemy_units.find((e) => e.enemy_id === 'en_technical')!;

    // Isolate Front-R Technical with 6 dmg DIRECT_SAME_LANE
    state = refreshDynamicEnemyIntents({
      ...state,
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
    });

    // Initially lane 2 is empty -> intent is flagged as flanking (1,1)
    expect(state.enemy_units[0]?.current_intent?.isFlanking).toBe(true);
    expect(state.enemy_units[0]?.current_intent?.preview_target).toEqual({
      lane: 1,
      row: ROW_REAR,
    });

    // Player moves Heavy Half-Track from (1,0) -> (2,0) to plug the empty Right lane!
    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!;
    const moved = movePlayerUnit(state, halftrack.instance_id, {
      lane: 2,
      row: ROW_FRONT,
    });
    expect(moved.moved).toBe(true);
    state = refreshDynamicEnemyIntents(moved.state);

    // Flank Shot is now canceled; intent targets Half-Track at (2,0)
    expect(state.enemy_units[0]?.current_intent?.isFlanking).toBe(false);
    expect(state.enemy_units[0]?.current_intent?.preview_target).toEqual({
      lane: 2,
      row: ROW_FRONT,
    });

    // Resolve Enemy Turn: Half-Track absorbs 6 dmg with 4 armor (takes 2 hull: 26 -> 24); Hauler untouched (18)
    const turn2 = endPlayerTurn(state, createSeededRng(105));
    expect(
      turn2.player_units.find((u) => u.unit_id === 'unit_lg_halftrack')
        ?.current_hull,
    ).toBe(24);
    expect(
      turn2.player_units.find((u) => u.unit_id === 'unit_lg_hauler')
        ?.current_hull,
    ).toBe(18);
  });

  it('Player DIRECT_SAME_LANE unit firing down an empty enemy lane flanks enemy ROW_REAR (e.g., Mortar)', () => {
    const run = createInitialLeagueRunState();
    // Place Half-Track at Player Front-L (0,0)
    run.roster = run.roster.map((u) => {
      if (u.unit_id === 'unit_lg_halftrack') {
        return { ...u, position: { side: 'PLAYER', lane: 0, row: ROW_FRONT } };
      }
      if (u.unit_id === 'unit_lg_rifles') {
        return { ...u, position: { side: 'PLAYER', lane: 1, row: ROW_FRONT } };
      }
      return u;
    });

    // enc_s2_zealots: Enemy Lane 0 is EMPTY; Lane 1 has Front-C Flamer (1,0) and Rear-C Mortar (1,1)!
    let state = initCombat(run, 'enc_s2_zealots', createSeededRng(106));
    const halftrack = state.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!;

    // Resolver from Player Lane 0 onto ENEMY grid flanks Enemy Center Rear (1,1) Scrap Mortar, bypassing Front-C Flamer!
    const res = resolveDirectSameLaneTarget(state, 'ENEMY', 0);
    expect(res).toEqual({
      targetCoord: { lane: 1, row: ROW_REAR },
      isFlanking: true,
    });

    // Play Autocannon Burst (6 dmg, DIRECT_SAME_LANE) from Half-Track -> hits Rear-C Scrap Mortar (9 -> 3 HP)
    state = {
      ...state,
      cp: 3,
      hand: [
        { instance_id: 'ac_flank', card_id: 'card_lg_autocannon', upgraded: false },
      ],
    };
    state = playCard(state, 'ac_flank', {
      sourceUnitId: halftrack.instance_id,
      targetTile: { lane: 1, row: ROW_REAR },
    });

    expect(
      state.enemy_units.find((e) => e.enemy_id === 'en_raider_mtr')?.current_hull,
    ).toBe(3);
    // Front-C Flamer (24 HP) was bypassed
    expect(
      state.enemy_units.find((e) => e.enemy_id === 'en_flamer')?.current_hull,
    ).toBe(24);
  });

  it('SMOKE on flanked ROW_REAR tile prevents targeting it and falls back to ROW_FRONT (or null if ROW_FRONT also smoked)', () => {
    const run = createInitialLeagueRunState();
    const base = initCombat(run, 'enc_s1_infantry', createSeededRng(107));

    // Apply SMOKE on Player Center Rear (1,1) -> Flank Shot from Lane 2 cannot target (1,1), falls back to Center Front (1,0)
    const rearSmoked = {
      ...base,
      tile_statuses: [
        {
          side: 'PLAYER' as const,
          lane: 1 as const,
          row: ROW_REAR,
          status_id: 'SMOKE' as const,
          duration: 1,
        },
      ],
    };
    expect(resolveDirectSameLaneTarget(rearSmoked, 'PLAYER', 2)).toEqual({
      targetCoord: { lane: 1, row: ROW_FRONT },
      isFlanking: true,
    });

    // If BOTH Center Rear (1,1) and Center Front (1,0) have SMOKE -> untargetable (null)
    const bothSmoked = {
      ...rearSmoked,
      tile_statuses: [
        ...rearSmoked.tile_statuses,
        {
          side: 'PLAYER' as const,
          lane: 1 as const,
          row: ROW_FRONT,
          status_id: 'SMOKE' as const,
          duration: 1,
        },
      ],
    };
    expect(resolveDirectSameLaneTarget(bothSmoked, 'PLAYER', 2)).toEqual({
      targetCoord: null,
      isFlanking: true,
    });
  });
});
