import { describe, expect, it } from 'vitest';
import { CARD_BY_ID, EVENT_BY_ID, UNIT_BY_ID } from '../../../data';
import { createInitialLeagueRunState } from '../../../store/useGameStore';
import {
  applyBivouacAction,
  resolveEventChoice,
} from '../../economy';
import { resolveNodeEntry, type MapEdge, type MapNode } from '../../map';
import {
  BATTLE_ESCALATION_SMOKE_BYPASS_TURN,
  BATTLE_ESCALATION_START_TURN,
  canPlayCard,
  createSeededRng,
  endPlayerTurn,
  getBattleEscalationBonus,
  getEffectiveCardDef,
  getEnemyIntentDamagePreview,
  initCombat,
  playCard,
  predictCardTargetDamage,
  ROW_FRONT,
  ROW_REAR,
} from '../index';
import {
  formatCombatLogEntry,
  formatCombatPhase,
  formatRelicTrigger,
  formatTargetingMode,
} from '../../../ui/formatters';

describe('Act 1 Playtest Remediation (P1–P3 Features & Balance)', () => {
  it('applies Card Upgrade overrides in combat resolution, costs, and damage previews', () => {
    const run = createInitialLeagueRunState();
    const rng = createSeededRng(7);
    let combat = initCombat(run, 'enc_s1_scouts', rng);

    const halftrack = combat.player_units.find((u) => u.unit_id === 'unit_lg_halftrack')!;
    const mortar = combat.player_units.find((u) => u.unit_id === 'unit_lg_mortar')!;
    const guntruck = combat.enemy_units.find((e) => e.enemy_id === 'en_guntruck')!; // 20 HP, 2 Arm

    combat = {
      ...combat,
      cp: 4,
      hand: [
        { instance_id: 'ac_up', card_id: 'card_lg_autocannon', upgraded: true },
        { instance_id: 'smk_up', card_id: 'card_lg_smoke_round', upgraded: true },
        { instance_id: 'shf_up', card_id: 'card_lg_shift', upgraded: true },
      ],
    };

    // Autocannon Burst+ deals 8 dmg instead of 6 (8 - 2 armor = 6 hull dmg)
    const pred = predictCardTargetDamage(
      combat,
      'ac_up',
      { lane: 1, row: ROW_FRONT },
      halftrack.instance_id,
    );
    expect(pred?.hullDamage).toBe(6);

    combat = playCard(
      combat,
      'ac_up',
      { sourceUnitId: halftrack.instance_id, targetTile: { lane: 1, row: ROW_FRONT } },
      rng,
    );
    expect(
      combat.enemy_units.find((e) => e.instance_id === guntruck.instance_id)?.current_hull,
    ).toBe(14);

    // Smoke Round+ costs 0 CP
    const smkCheck = canPlayCard(combat, 'smk_up', {
      sourceUnitId: mortar.instance_id,
      targetTile: { lane: 0, row: ROW_REAR },
    });
    expect(smkCheck.valid).toBe(true);
    expect(smkCheck.effectiveCpCost).toBe(0);

    // Shift Formation+ ignores Rigid Doctrine (+0 CP penalty when moving Half-Track)
    const shiftCheck = canPlayCard(combat, 'shf_up', {
      targetUnitId: halftrack.instance_id,
      destinationTile: { lane: 2, row: ROW_FRONT },
    });
    expect(shiftCheck.valid).toBe(true);
    expect(shiftCheck.effectiveCpCost).toBe(1);
  });

  it('prevents re-upgrading already upgraded cards at Bivouac and names upgraded card in Stranded Mechanic event', () => {
    const run = createInitialLeagueRunState();
    const firstId = run.deck[0]!.instance_id;
    const once = applyBivouacAction(run, { type: 'UPGRADE_CARD', cardInstanceId: firstId });
    expect(once.deck[0]!.upgraded).toBe(true);
    expect(() =>
      applyBivouacAction(once, { type: 'UPGRADE_CARD', cardInstanceId: firstId }),
    ).toThrow(/already upgraded/i);

    const mechanic = EVENT_BY_ID.get('evt_stranded_mechanic')!;
    const evtRes = resolveEventChoice(run, mechanic, 'share_water', createSeededRng(3));
    expect(evtRes.upgraded_card_instance_id).toBeDefined();
    expect(evtRes.outcome.description).toMatch(/Upgraded .+ → .+\+\./);
  });

  it('Field Weld heals vehicles beyond combat starting health up to max_hull', () => {
    const run = createInitialLeagueRunState();
    // Enter combat with Half-Track already damaged at 14/26
    run.roster = run.roster.map((u) =>
      u.unit_id === 'unit_lg_halftrack' ? { ...u, current_hull: 14 } : u,
    );
    const rng = createSeededRng(11);
    let combat = initCombat(run, 'enc_s1_scouts', rng);
    const halftrack = combat.player_units.find((u) => u.unit_id === 'unit_lg_halftrack')!;
    expect(halftrack.starting_hull).toBe(14);

    combat = {
      ...combat,
      cp: 3,
      hand: [{ instance_id: 'weld_1', card_id: 'card_lg_weld', upgraded: false }],
    };

    const after = playCard(combat, 'weld_1', { targetUnitId: halftrack.instance_id }, rng);
    const healedHt = after.player_units.find((u) => u.instance_id === halftrack.instance_id)!;
    // Healed beyond starting_hull (14 -> 18)
    expect(healedHt.current_hull).toBe(18);
  });

  it('PASSIVE_HEAVY_ORDNANCE does not tax 0-damage Artillery Smoke with +1 Ammo', () => {
    const run = createInitialLeagueRunState();
    const howitzerDef = UNIT_BY_ID.get('unit_lg_howitzer')!;
    run.roster.push({
      instance_id: 'unit_lg_howitzer_test',
      unit_id: howitzerDef.id,
      current_hull: howitzerDef.max_hull,
      max_hull: howitzerDef.max_hull,
      armor: howitzerDef.armor,
      shield: 0,
      position: { side: 'PLAYER', lane: 2, row: ROW_REAR },
      mod_id: null,
      status_effects: [],
      cargo_assigned: 0,
      cargo_threshold_triggered: false,
    });

    const rng = createSeededRng(15);
    let combat = initCombat(run, 'enc_s1_scouts', rng);
    combat = {
      ...combat,
      cp: 3,
      hand: [
        { instance_id: 'h_smoke', card_id: 'card_lg_howitzer_smoke', upgraded: false },
        { instance_id: 'h_shell', card_id: 'card_lg_howitzer_shell', upgraded: false },
      ],
    };

    const smokeVal = canPlayCard(combat, 'h_smoke', {
      sourceUnitId: 'unit_lg_howitzer_test',
      targetTile: { lane: 2, row: ROW_REAR },
    });
    expect(smokeVal.valid).toBe(true);
    expect(smokeVal.effectiveResourceCost?.ammo).toBe(0);

    const shellVal = canPlayCard(combat, 'h_shell', {
      sourceUnitId: 'unit_lg_howitzer_test',
      targetTile: { lane: 1, row: ROW_FRONT },
    });
    expect(shellVal.valid).toBe(true);
    expect(shellVal.effectiveResourceCost?.ammo).toBe(2);
  });

  it('applies Battle Escalation damage bonus from Turn 15+ and bypasses SMOKE from Turn 18+', () => {
    expect(getBattleEscalationBonus(14)).toBe(0);
    expect(getBattleEscalationBonus(BATTLE_ESCALATION_START_TURN)).toBe(2);
    expect(getBattleEscalationBonus(18)).toBe(8);

    const run = createInitialLeagueRunState();
    const rng = createSeededRng(21);
    let combat = initCombat(run, 'enc_s1_scouts', rng);
    const tech = combat.enemy_units.find((e) => e.enemy_id === 'en_technical')!;

    // Turn 16 -> +4 escalation damage on preview
    combat = {
      ...combat,
      turn: 16,
      enemy_units: [
        {
          ...tech,
          current_intent: {
            action: {
              id: 'tech_fire',
              targeting: 'DIRECT_SAME_LANE',
              damage: 6,
              description: 'Direct 6 damage.',
            },
            preview_target: { lane: 0, row: ROW_FRONT },
            isFlanking: false,
          },
        },
      ],
    };
    const preview16 = getEnemyIntentDamagePreview(combat, combat.enemy_units[0]!);
    expect(preview16.effectiveDamage).toBe(10);

    // Turn 18 with SMOKE on player (0,0) -> Escalation bypasses SMOKE and still hits Rifles!
    const smokedTurn18 = {
      ...combat,
      turn: BATTLE_ESCALATION_SMOKE_BYPASS_TURN,
      tile_statuses: [
        { side: 'PLAYER' as const, lane: 0 as const, row: ROW_FRONT, status_id: 'SMOKE' as const, duration: 2 },
      ],
    };
    const riflesBefore = smokedTurn18.player_units.find((u) => u.unit_id === 'unit_lg_rifles')!.current_hull;
    const afterTurn18 = endPlayerTurn(smokedTurn18, rng);
    const riflesAfter = afterTurn18.player_units.find((u) => u.unit_id === 'unit_lg_rifles')!.current_hull;
    expect(riflesAfter).toBeLessThan(riflesBefore);

    // Turn 18 DIRECT_ADJACENT_LANE enemy in Lane 0 still hits an isolated player unit in Lane 2
    const hauler = combat.player_units.find((u) => u.unit_id === 'unit_lg_hauler')!;
    const isolatedTurn18 = {
      ...combat,
      turn: BATTLE_ESCALATION_SMOKE_BYPASS_TURN,
      player_units: [
        { ...hauler, position: { side: 'PLAYER' as const, lane: 2 as const, row: ROW_REAR } },
      ],
      enemy_units: [
        {
          ...tech,
          enemy_id: 'en_raider_inf',
          position: { side: 'ENEMY' as const, lane: 0 as const, row: ROW_REAR },
          current_intent: {
            action: {
              id: 'raider_inf_volley',
              targeting: 'DIRECT_ADJACENT_LANE' as const,
              damage: 4,
              description: 'Direct (Adjacent Lane) 4 damage.',
            },
          },
        },
      ],
    };
    const afterIsolated = endPlayerTurn(isolatedTurn18, rng);
    expect(afterIsolated.player_units[0]!.current_hull).toBeLessThan(hauler.current_hull);
  });

  it('avoids repeating the previous skirmish encounter and checks Bounty ambush on RAIDER_PASS', () => {
    const run = createInitialLeagueRunState();
    const skirmishNode: MapNode = {
      id: 's1_r2_c0',
      sector: 1,
      row: 2,
      col: 0,
      type: 'NODE_SKIRMISH',
      outgoing_edges: [],
    };

    for (let s = 1; s <= 25; s += 1) {
      const res = resolveNodeEntry(run, skirmishNode, createSeededRng(s), {
        lastEncounterId: 'enc_s1_scouts',
      });
      expect(res.encounter_id).not.toBe('enc_s1_scouts');
    }

    // Bounty 2 + RAIDER_PASS -> 45% ambush chance -> roll 0.1 triggers enc_el_bounty
    const wantedRun = { ...run, resources: { ...run.resources, bounty: 2 } };
    const raiderEdge: MapEdge = {
      id: 'e_raider',
      from_node_id: 's1_r1_c0',
      to_node_id: 's1_r2_c0',
      terrain: 'RAIDER_PASS',
    };
    const ambushRes = resolveNodeEntry(wantedRun, skirmishNode, { next: () => 0.1 }, {
      incomingEdge: raiderEdge,
    });
    expect(ambushRes.bounty_ambush_triggered).toBe(true);
    expect(ambushRes.encounter_id).toBe('enc_el_bounty');
  });

  it('uses unit_lg_tank ID for Battle Tank and humanizes UI formatters cleanly', () => {
    const tank = UNIT_BY_ID.get('unit_lg_tank');
    expect(tank?.name).toBe('Battle Tank');
    expect(UNIT_BY_ID.has('unit_lg_landship')).toBe(false);

    const upgraded = getEffectiveCardDef(CARD_BY_ID.get('card_lg_landship_cannon')!, true);
    expect(upgraded.unit_id).toBe('unit_lg_tank');
    expect(upgraded.effects[0]?.value).toBe(10);

    expect(formatTargetingMode('DIRECT_SAME_LANE')).toBe('Direct (Same Lane)');
    expect(formatCombatPhase('PLAYER_TURN')).toBe('Your Turn');
    expect(formatRelicTrigger('ON_COMBAT_START_TURN_1')).toBe('Turn 1 Start');
    expect(formatCombatLogEntry('Played Autocannon Burst (card_lg_autocannon).')).toBe(
      'Played Autocannon Burst.',
    );
    expect(formatCombatLogEntry('en_rammer hit unit_lg_halftrack')).toBe(
      'Spike Rammer hit Heavy Half-Track',
    );
  });
});
