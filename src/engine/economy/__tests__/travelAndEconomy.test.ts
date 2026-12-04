import { describe, expect, it } from 'vitest';
import { ENCOUNTER_BY_ID, EVENT_BY_ID } from '../../../data';
import { createInitialLeagueRunState } from '../../../store/useGameStore';
import { createSeededRng } from '../../combat/rng';
import type { EnemyKillRecord } from '../../combat/types';
import type { MapEdge } from '../../map/types';
import {
  applyBivouacAction,
  applyCombatRewards,
  applyPostCombatUnitPassives,
  buySettlementSupply,
  calculateCombatRewards,
  calculateFinalScore,
  calculateTravelUpkeep,
  createSettlementState,
  installModOnUnit,
  raidSettlement,
  repairUnitAtSettlement,
  resolveEventChoice,
  rollEventCardDraft,
  rollEventModDraft,
  sellCargoEmergency,
  travelAlongEdge,
} from '../index';

describe('Travel Upkeep & Zero-Resource Deficit Penalties', () => {
  it('calculates travel upkeep with terrain multipliers and mod_auxiliary_tank', () => {
    const run = createInitialLeagueRunState();
    // Starter League roster: Half-Track (2 fuel), Hauler (2 fuel), Rifles (1 sup), Mortar (1 sup) => 4 fuel, 2 supplies
    expect(calculateTravelUpkeep(run.roster, 'HARDPACK_ROAD')).toEqual({
      base_fuel: 4,
      terrain_multiplier: 0.5,
      fuel_cost: 2,
      supply_cost: 2,
    });
    expect(calculateTravelUpkeep(run.roster, 'SALT_FLATS').fuel_cost).toBe(4);
    expect(calculateTravelUpkeep(run.roster, 'DEEP_DUNES').fuel_cost).toBe(6);
    expect(calculateTravelUpkeep(run.roster, 'RAIDER_PASS').fuel_cost).toBe(4);

    // Equip mod_auxiliary_tank on Half-Track -> base fuel drops 4 -> 3; DEEP_DUNES = ceil(3 * 1.5) = 5
    const moddedRoster = run.roster.map((u) =>
      u.unit_id === 'unit_lg_halftrack'
        ? { ...u, mod_id: 'mod_auxiliary_tank' }
        : u,
    );
    expect(calculateTravelUpkeep(moddedRoster, 'DEEP_DUNES').fuel_cost).toBe(5);
  });

  it('deducts resources on normal travel and applies zero-fuel & zero-supply hull penalties', () => {
    const run = createInitialLeagueRunState();
    const edge: MapEdge = {
      id: 'e_salt',
      from_node_id: 's1_start',
      to_node_id: 's1_r1_c0',
      terrain: 'SALT_FLATS',
    };

    // Normal travel: 20 -> 16 fuel, 16 -> 14 supplies, 0 damage
    const normal = travelAlongEdge(run, edge);
    expect(normal.fuel_deficit_triggered).toBe(false);
    expect(normal.supply_deficit_triggered).toBe(false);
    expect(normal.runState.resources.fuel).toBe(16);
    expect(normal.runState.resources.supplies).toBe(14);
    expect(normal.damaged_unit_ids).toHaveLength(0);

    // Zero Fuel & Zero Supplies travel:
    // VEHICLE units (Half-Track 26->24, Hauler 18->16) take 2 Hull dmg
    // INFANTRY/CREW units (Rifles 14->12, Mortar 10->8) take 2 Hull dmg (once, not doubled for dual-tag)
    const emptyRun = {
      ...run,
      resources: { ...run.resources, fuel: 0, supplies: 0 },
    };
    const deficit = travelAlongEdge(emptyRun, edge);
    expect(deficit.fuel_deficit_triggered).toBe(true);
    expect(deficit.supply_deficit_triggered).toBe(true);
    expect(deficit.damaged_unit_ids).toHaveLength(4);

    expect(
      deficit.runState.roster.find((u) => u.unit_id === 'unit_lg_halftrack')
        ?.current_hull,
    ).toBe(24);
    expect(
      deficit.runState.roster.find((u) => u.unit_id === 'unit_lg_hauler')
        ?.current_hull,
    ).toBe(16);
    expect(
      deficit.runState.roster.find((u) => u.unit_id === 'unit_lg_rifles')
        ?.current_hull,
    ).toBe(12);
    expect(
      deficit.runState.roster.find((u) => u.unit_id === 'unit_lg_mortar')
        ?.current_hull,
    ).toBe(8);
  });
});

describe('Settlement Trade & Loot State Machine', () => {
  it('supports Trade actions and locks Trade Menu when bounty >= 2', () => {
    let run = createInitialLeagueRunState();
    run.roster = run.roster.map((u) =>
      u.unit_id === 'unit_lg_halftrack' ? { ...u, current_hull: 20 } : u,
    );
    const settlement = createSettlementState(run, createSeededRng(50));
    expect(settlement.trade_locked).toBe(false);
    expect(settlement.cards).toHaveLength(3);
    expect(settlement.mods).toHaveLength(2);
    expect(settlement.recruitable_unit).not.toBeNull();

    // Buy 2 Fuel (24 Scrap: 60 -> 36)
    run = buySettlementSupply(run, settlement, 'fuel', 2);
    expect(run.resources.scrap).toBe(36);
    expect(run.resources.fuel).toBe(22);

    // Repair Half-Track 2 steps (+4 Hull for 10 Scrap: 36 -> 26)
    const halftrack = run.roster.find((u) => u.unit_id === 'unit_lg_halftrack')!;
    run = repairUnitAtSettlement(run, settlement, halftrack.instance_id, 2);
    expect(run.resources.scrap).toBe(26);
    expect(
      run.roster.find((u) => u.unit_id === 'unit_lg_halftrack')?.current_hull,
    ).toBe(24);

    // Emergency Cargo Sale (-1 Cargo, +80 Scrap)
    run = sellCargoEmergency(run, settlement);
    expect(run.resources.cargo).toBe(3);
    expect(run.resources.scrap).toBe(106);

    // Bounty >= 2 locks Trade Menu
    const wantedRun = { ...run, resources: { ...run.resources, bounty: 2 } };
    const lockedSettlement = createSettlementState(wantedRun, createSeededRng(51));
    expect(lockedSettlement.trade_locked).toBe(true);
    expect(() =>
      buySettlementSupply(wantedRun, lockedSettlement, 'ammo', 1),
    ).toThrow(/locked/i);
  });

  it('resolves Raid Settlement 50% Militia Ambush (+2 Bounty) and 50% Clean Getaway (+1 Bounty)', () => {
    const run = createInitialLeagueRunState();
    const settlement = createSettlementState(run, createSeededRng(52));

    // Roll 0.25 (< 0.50) -> Militia Ambush (enc_el_militia) + bounty += 2
    const ambush = raidSettlement(run, settlement, { next: () => 0.25 });
    expect(ambush.militia_ambush_triggered).toBe(true);
    expect(ambush.encounter_id).toBe('enc_el_militia');
    expect(ambush.runState.resources.bounty).toBe(2);
    expect(ambush.runState.resources.scrap).toBe(120);
    expect(ambush.runState.resources.fuel).toBe(25);
    expect(ambush.runState.resources.supplies).toBe(21);
    expect(ambush.runState.resources.ammo).toBe(16);

    // Roll 0.75 (>= 0.50) -> Clean getaway, bounty += 1
    const getaway = raidSettlement(run, settlement, { next: () => 0.75 });
    expect(getaway.militia_ambush_triggered).toBe(false);
    expect(getaway.encounter_id).toBeNull();
    expect(getaway.runState.resources.bounty).toBe(1);
  });
});

describe('Events, Bivouac, Combat Salvage & Final Score', () => {
  it('resolves Unknown Events with deterministic outcomes and requirements', () => {
    const run = createInitialLeagueRunState();
    const tanker = EVENT_BY_ID.get('evt_buried_tanker')!;

    // Option A: Spend 1 Supply -> +4 Fuel, +20 Scrap
    const siphon = resolveEventChoice(run, tanker, 'siphon', createSeededRng(1));
    expect(siphon.runState.resources.supplies).toBe(15);
    expect(siphon.runState.resources.fuel).toBe(24);
    expect(siphon.runState.resources.scrap).toBe(80);

    // Option B (Strip Plating): Roll 0.8 -> 40% branch triggers enc_s1_scouts + grants mod_reactive_plate
    const stripAmbush = resolveEventChoice(run, tanker, 'strip_plating', {
      next: () => 0.8,
    });
    expect(stripAmbush.granted_mod_id).toBe('mod_reactive_plate');
    expect(stripAmbush.triggered_encounter_id).toBe('enc_s1_scouts');
    expect(stripAmbush.runState.phase).toBe('COMBAT_STATE');

    // Old-World Minefield -> Clear Path grants STANDARD card draft and rolls 3 unique cards
    const minefield = EVENT_BY_ID.get('evt_minefield')!;
    const clearPath = resolveEventChoice(
      run,
      minefield,
      'clear_path',
      createSeededRng(2),
    );
    expect(clearPath.grant_card_draft).toBe('STANDARD');
    expect(clearPath.runState.resources.ammo).toBe(11);
    expect(clearPath.runState.resources.scrap).toBe(95);
    const draftIds = rollEventCardDraft(
      'faction_league',
      clearPath.grant_card_draft!,
      createSeededRng(3),
    );
    expect(draftIds).toHaveLength(3);
    expect(new Set(draftIds).size).toBe(3);

    // Desert Arms Dealer -> Commission Mod grants mod draft; rollEventModDraft & installModOnUnit work end-to-end
    const gunsmith = EVENT_BY_ID.get('evt_gunsmith')!;
    const commissioned = resolveEventChoice(
      run,
      gunsmith,
      'commission_mod',
      createSeededRng(4),
    );
    expect(commissioned.grant_mod_draft).toBe(true);
    expect(commissioned.runState.resources.scrap).toBe(10);

    const modDraftIds = rollEventModDraft(
      commissioned.runState.roster,
      createSeededRng(5),
    );
    expect(modDraftIds).toHaveLength(3);
    expect(new Set(modDraftIds).size).toBe(3);

    const halftrack = commissioned.runState.roster.find(
      (u) => u.unit_id === 'unit_lg_halftrack',
    )!;
    const rifles = commissioned.runState.roster.find(
      (u) => u.unit_id === 'unit_lg_rifles',
    )!;
    const moddedRun = installModOnUnit(
      commissioned.runState,
      'mod_reactive_plate',
      halftrack.instance_id,
    );
    expect(
      moddedRun.roster.find((u) => u.instance_id === halftrack.instance_id)
        ?.mod_id,
    ).toBe('mod_reactive_plate');

    // Installing a VEHICLE-only mod onto an INFANTRY unit must throw
    expect(() =>
      installModOnUnit(
        commissioned.runState,
        'mod_reactive_plate',
        rifles.instance_id,
      ),
    ).toThrow(/not compatible/i);
  });

  it('applies Bivouac rest, repair, upgrade, and card removal actions', () => {
    const run = createInitialLeagueRunState();
    run.roster = run.roster.map((u) => ({
      ...u,
      current_hull: Math.max(1, u.max_hull - 10),
    }));

    const repaired = applyBivouacAction(run, { type: 'REPAIR_VEHICLES' });
    expect(
      repaired.roster.find((u) => u.unit_id === 'unit_lg_halftrack')?.current_hull,
    ).toBe(24);
    // Non-vehicle Rifles unchanged by REPAIR_VEHICLES
    expect(
      repaired.roster.find((u) => u.unit_id === 'unit_lg_rifles')?.current_hull,
    ).toBe(4);

    const rested = applyBivouacAction(run, { type: 'REST_CREW' });
    expect(
      rested.roster.find((u) => u.unit_id === 'unit_lg_rifles')?.current_hull,
    ).toBe(12);

    const firstCard = run.deck[0]!;
    const upgraded = applyBivouacAction(run, {
      type: 'UPGRADE_CARD',
      cardInstanceId: firstCard.instance_id,
    });
    expect(
      upgraded.deck.find((c) => c.instance_id === firstCard.instance_id)?.upgraded,
    ).toBe(true);

    const removed = applyBivouacAction(run, {
      type: 'REMOVE_CARD',
      cardInstanceId: firstCard.instance_id,
    });
    expect(removed.deck).toHaveLength(run.deck.length - 1);
  });

  it('calculates combat salvage drops (respecting INCENDIARY 0-fuel and Escape 0-reward rules) and Final Score', () => {
    const run = createInitialLeagueRunState();
    const scouts = ENCOUNTER_BY_ID.get('enc_s1_scouts')!;

    // Escape Victory => 0 rewards
    const escapeRewards = calculateCombatRewards(
      run,
      scouts,
      'VICTORY_ESCAPED',
      [],
      createSeededRng(10),
    );
    expect(escapeRewards.scrap).toBe(0);
    expect(escapeRewards.fuel).toBe(0);
    expect(escapeRewards.card_draft_ids).toHaveLength(0);

    // Elimination Victory with 2 vehicles (1 killed by INCENDIARY -> 0 fuel, 1 non-incendiary -> 1-2 base fuel) + 1 infantry (-> 1-2 base supply)
    const killLog: EnemyKillRecord[] = [
      { enemy_id: 'en_technical', tags: ['VEHICLE'], killed_by_incendiary: false },
      { enemy_id: 'en_guntruck', tags: ['VEHICLE', 'ARMORED'], killed_by_incendiary: true },
      { enemy_id: 'en_raider_inf', tags: ['INFANTRY'], killed_by_incendiary: false },
    ];
    // Low RNG roll (0.0) -> Fuel: 1 base * 2x = 2; Supplies: 1 base (1x) = 1
    const elimRewardsLow = calculateCombatRewards(
      run,
      scouts,
      'VICTORY_ELIMINATION',
      killLog,
      { next: () => 0.0 },
      { incomingTerrain: 'RAIDER_PASS' },
    );
    expect(elimRewardsLow.fuel).toBe(2);
    expect(elimRewardsLow.supplies).toBe(1);

    // High RNG roll (0.99) -> Fuel: 2 base * 2x = 4; Supplies: 2 base (1x) = 2
    const elimRewardsHigh = calculateCombatRewards(
      run,
      scouts,
      'VICTORY_ELIMINATION',
      killLog,
      { next: () => 0.99 },
      { incomingTerrain: 'RAIDER_PASS' },
    );
    expect(elimRewardsHigh.fuel).toBe(4);
    expect(elimRewardsHigh.supplies).toBe(2);

    const elimRewards = calculateCombatRewards(
      run,
      scouts,
      'VICTORY_ELIMINATION',
      killLog,
      createSeededRng(10),
      { incomingTerrain: 'RAIDER_PASS' },
    );
    expect(elimRewards.fuel).toBeGreaterThanOrEqual(2);
    expect(elimRewards.fuel).toBeLessThanOrEqual(4);
    expect(elimRewards.supplies).toBeGreaterThanOrEqual(1);
    expect(elimRewards.supplies).toBeLessThanOrEqual(2);
    expect(elimRewards.card_draft_ids).toHaveLength(3);

    // Skipping card draft grants +10 Scrap
    const afterSkip = applyCombatRewards(run, elimRewards, 'SKIP');
    expect(afterSkip.resources.scrap).toBe(
      run.resources.scrap + elimRewards.scrap + 10,
    );

    // Final Score formula:
    // Victory: (4*250) + (3*300) + (10*50) + (2*150) + (3*400) + 120 - (1*25) = 1000+900+500+300+1200+120-25 = 3995
    const victoryScore = calculateFinalScore({
      is_victory: true,
      cargo_remaining: 4,
      sectors_cleared: 3,
      skirmishes_won: 10,
      elites_won: 2,
      bosses_won: 3,
      remaining_scrap: 120,
      escapes_used: 1,
      difficulty_multiplier: 1,
    });
    expect(victoryScore).toBe(3995);

    // Defeat sets Cargo_Delivered = 0 -> 3995 - 1000 = 2995
    const defeatScore = calculateFinalScore({
      is_victory: false,
      cargo_remaining: 4,
      sectors_cleared: 3,
      skirmishes_won: 10,
      elites_won: 2,
      bosses_won: 3,
      remaining_scrap: 120,
      escapes_used: 1,
      difficulty_multiplier: 1,
    });
    expect(defeatScore).toBe(2995);
  });

  it('heals alive INFANTRY units by 20% max Hull after every encounter (and does not heal vehicles or dead units)', () => {
    const run = createInitialLeagueRunState();
    // Damage Rifles (INFANTRY, 14 max -> 5 HP), Half-Track (VEHICLE, 26 max -> 15 HP), Mortar (ARTILLERY/CREW, 10 max -> 4 HP)
    const damagedRoster = run.roster.map((u) => {
      if (u.unit_id === 'unit_lg_rifles') {
        return { ...u, current_hull: 5 };
      }
      if (u.unit_id === 'unit_lg_halftrack') {
        return { ...u, current_hull: 15 };
      }
      if (u.unit_id === 'unit_lg_mortar') {
        return { ...u, current_hull: 4 };
      }
      return u;
    });

    const healed = applyPostCombatUnitPassives(damagedRoster);
    // Rifles heal ceil(14 * 0.2) = 3 HP: 5 -> 8
    expect(
      healed.find((u) => u.unit_id === 'unit_lg_rifles')?.current_hull,
    ).toBe(8);
    // Half-Track (VEHICLE) and Mortar (ARTILLERY, non-INFANTRY) do not receive Infantry heal
    expect(
      healed.find((u) => u.unit_id === 'unit_lg_halftrack')?.current_hull,
    ).toBe(15);
    expect(
      healed.find((u) => u.unit_id === 'unit_lg_mortar')?.current_hull,
    ).toBe(4);

    // Dead Infantry (0 HP) stays 0 HP
    const deadInfantry = damagedRoster.map((u) =>
      u.unit_id === 'unit_lg_rifles' ? { ...u, current_hull: 0 } : u,
    );
    expect(
      applyPostCombatUnitPassives(deadInfantry).find(
        (u) => u.unit_id === 'unit_lg_rifles',
      )?.current_hull,
    ).toBe(0);
  });

  it('applies PASSIVE_POST_COMBAT_REPAIR (+2 Health to orthogonally adjacent VEHICLE units) for Combat Engineers', () => {
    const run = createInitialLeagueRunState();
    // Place Combat Engineers at (0, 0) orthogonally adjacent to Half-Track at (1, 0) and Mortar at (0, 1);
    // Bullion Hauler at (1, 1) is diagonal (NOT orthogonally adjacent).
    const roster = run.roster.map((u) => {
      if (u.unit_id === 'unit_lg_rifles') {
        return {
          ...u,
          instance_id: 'unit_lg_engineers_1',
          unit_id: 'unit_lg_engineers',
          current_hull: 6,
          max_hull: 14,
          position: { side: 'PLAYER' as const, lane: 0 as const, row: 0 as const },
        };
      }
      if (u.unit_id === 'unit_lg_halftrack') {
        return {
          ...u,
          current_hull: 18,
          position: { side: 'PLAYER' as const, lane: 1 as const, row: 0 as const },
        };
      }
      if (u.unit_id === 'unit_lg_mortar') {
        return {
          ...u,
          current_hull: 5,
          position: { side: 'PLAYER' as const, lane: 0 as const, row: 1 as const },
        };
      }
      if (u.unit_id === 'unit_lg_hauler') {
        return {
          ...u,
          current_hull: 10,
          position: { side: 'PLAYER' as const, lane: 1 as const, row: 1 as const },
        };
      }
      return u;
    });

    const healed = applyPostCombatUnitPassives(roster);
    // Engineers (INFANTRY): 6 + ceil(14 * 0.2) = 9
    expect(
      healed.find((u) => u.unit_id === 'unit_lg_engineers')?.current_hull,
    ).toBe(9);
    // Half-Track (orthogonally adjacent VEHICLE): 18 + 3 = 21
    expect(
      healed.find((u) => u.unit_id === 'unit_lg_halftrack')?.current_hull,
    ).toBe(21);
    // Mortar (orthogonally adjacent, NOT a VEHICLE): unchanged at 5
    expect(
      healed.find((u) => u.unit_id === 'unit_lg_mortar')?.current_hull,
    ).toBe(5);
    // Bullion Hauler (diagonal VEHICLE): unchanged at 10
    expect(
      healed.find((u) => u.unit_id === 'unit_lg_hauler')?.current_hull,
    ).toBe(10);
  });

  it('adds default_cards to RunState.deck when evt_signal_flare rescues unit_lg_rifles', () => {
    const run = createInitialLeagueRunState();
    const flare = EVENT_BY_ID.get('evt_signal_flare')!;
    // Low RNG (0.0) picks first 50% outcome: rescue unit_lg_rifles
    const res = resolveEventChoice(run, flare, 'investigate', { next: () => 0.0 });
    expect(res.granted_unit_id).toBe('unit_lg_rifles');
    expect(res.runState.roster).toHaveLength(run.roster.length + 1);
    expect(res.runState.deck).toHaveLength(run.deck.length + 3);
    const addedCardIds = res.runState.deck
      .slice(run.deck.length)
      .map((c) => c.card_id);
    expect(addedCardIds).toEqual([
      'card_lg_riflevolley',
      'card_lg_suppress',
      'card_lg_barricade',
    ]);
  });
});
