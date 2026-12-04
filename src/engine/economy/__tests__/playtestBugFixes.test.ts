import { describe, expect, it } from 'vitest';
import { CARD_BY_ID, EVENTS } from '../../../data';
import { createInitialLeagueRunState } from '../../../store/useGameStore';
import {
  createSeededRng,
  endPlayerTurn,
  initCombat,
  playCard,
  ROW_FRONT,
  ROW_REAR,
} from '../../combat';
import {
  applyCombatRewards,
  buySettlementMod,
  canSelectEventChoice,
  createSettlementState,
  hireSettlementUnit,
  resolveEventChoice,
  rollEventCardDraft,
  sellCargoEmergency,
  travelAlongEdge,
} from '../index';

describe('Act 1 Playtest P0/P1 Bug Fixes', () => {
  it('every event has at least one selectable fallback choice even at 0 Scrap/Fuel/Supplies/Ammo', () => {
    const brokeRun = createInitialLeagueRunState();
    brokeRun.resources = {
      ...brokeRun.resources,
      scrap: 0,
      fuel: 0,
      supplies: 0,
      ammo: 0,
      cargo: 1,
    };

    for (const event of EVENTS) {
      const selectable = event.choices.filter(
        (c) => canSelectEventChoice(brokeRun, event, c.id).valid,
      );
      expect(
        selectable.length,
        `Event ${event.id} must have >= 1 selectable fallback choice`,
      ).toBeGreaterThan(0);
    }
  });

  it('destroys assigned Cargo and triggers GAME_OVER when Supply Truck dies out of combat during travel deficit', () => {
    const run = createInitialLeagueRunState();
    run.resources.fuel = 0;
    run.roster = run.roster.map((u) =>
      u.unit_id === 'unit_lg_hauler' ? { ...u, current_hull: 2 } : u,
    );

    const res = travelAlongEdge(run, {
      id: 'e_test',
      from_node_id: 's1_start',
      to_node_id: 's1_r1_c0',
      terrain: 'SALT_FLATS',
    });

    const hauler = res.runState.roster.find((u) => u.unit_id === 'unit_lg_hauler')!;
    expect(hauler.current_hull).toBe(0);
    expect(hauler.cargo_assigned).toBe(0);
    expect(res.runState.resources.cargo).toBe(0);
    expect(res.runState.phase).toBe('GAME_OVER');
  });

  it('destroys assigned Cargo and triggers GAME_OVER when Supply Truck dies from event damage', () => {
    const run = createInitialLeagueRunState();
    run.roster = run.roster.map((u) =>
      u.unit_id === 'unit_lg_hauler' ? { ...u, current_hull: 4 } : u,
    );
    const sinkhole = EVENTS.find((e) => e.id === 'evt_salt_sinkhole')!;
    const res = resolveEventChoice(run, sinkhole, 'force_engines', createSeededRng(1));

    const hauler = res.runState.roster.find((u) => u.unit_id === 'unit_lg_hauler')!;
    expect(hauler.current_hull).toBe(0);
    expect(hauler.cargo_assigned).toBe(0);
    expect(res.runState.resources.cargo).toBe(0);
    expect(res.runState.phase).toBe('GAME_OVER');
  });

  it('keeps Supply Truck cargo_assigned synced on Emergency Cargo Sale', () => {
    const run = createInitialLeagueRunState();
    const settlement = createSettlementState(run, createSeededRng(7));
    const after = sellCargoEmergency(run, settlement);
    const hauler = after.roster.find((u) => u.unit_id === 'unit_lg_hauler')!;
    expect(after.resources.cargo).toBe(3);
    expect(hauler.cargo_assigned).toBe(3);
  });

  it('prioritizes DEFEAT over VICTORY_ELIMINATION on simultaneous mutual kill (Spike Rammer recoil)', () => {
    const run = createInitialLeagueRunState();
    // Only Hauler alive at 1 HP; Spike Rammer at 2 HP will kill Hauler (Cargo -> 0) and die to 3 recoil dmg
    run.roster = run.roster.map((u) =>
      u.unit_id === 'unit_lg_hauler'
        ? { ...u, current_hull: 1, position: { side: 'PLAYER', lane: 0, row: ROW_FRONT } }
        : { ...u, current_hull: 0 },
    );

    const rng = createSeededRng(42);
    let combat = initCombat(run, 'enc_s1_rammers', rng);
    const rammer = combat.enemy_units.find((e) => e.enemy_id === 'en_rammer')!;
    combat = {
      ...combat,
      enemy_units: [
        {
          ...rammer,
          current_hull: 2,
          position: { side: 'ENEMY', lane: 0, row: ROW_FRONT },
        },
      ],
    };

    const after = endPlayerTurn(combat, rng);
    expect(after.resources.cargo).toBe(0);
    expect(after.phase).toBe('DEFEAT');
  });

  it('filters dead-tag cards out of drafts and settlement shops', () => {
    const run = createInitialLeagueRunState();
    // Kill League Rifle Squad (the only INFANTRY unit)
    run.roster = run.roster.map((u) =>
      u.unit_id === 'unit_lg_rifles' ? { ...u, current_hull: 0 } : u,
    );

    for (let s = 1; s <= 40; s += 1) {
      const settlement = createSettlementState(run, createSeededRng(s));
      for (const offer of settlement.cards) {
        const def = CARD_BY_ID.get(offer.card_id)!;
        expect(def.unit_tag).not.toBe('INFANTRY');
      }
      const draft = rollEventCardDraft('faction_league', 'STANDARD', createSeededRng(s), run.roster);
      for (const cid of draft) {
        const def = CARD_BY_ID.get(cid)!;
        expect(def.unit_tag).not.toBe('INFANTRY');
      }
    }
  });

  it('rejects installing a Settlement Mod on a dead unit and ignores dead units for the 6-unit cap', () => {
    const run = createInitialLeagueRunState();
    run.resources.scrap = 500;
    // Create 4 alive + 2 dead = 6 total entries, 4 alive
    run.roster[1] = { ...run.roster[1]!, current_hull: 0 };
    run.roster.push(
      { ...run.roster[1]!, instance_id: 'dead_1', current_hull: 0 },
      { ...run.roster[1]!, instance_id: 'dead_2', current_hull: 0 },
    );

    const settlement = createSettlementState(run, createSeededRng(11));
    expect(settlement.recruitable_unit).not.toBeNull();

    const modOffer = settlement.mods[0]!;
    expect(() => buySettlementMod(run, settlement, modOffer.mod_id, 'dead_1')).toThrow();

    const hired = hireSettlementUnit(run, settlement, { lane: 2, row: ROW_REAR });
    expect(hired.runState.roster.filter((u) => u.current_hull > 0)).toHaveLength(4);
  });

  it('installs Elite Mod reward via applyCombatRewards instead of dropping it', () => {
    const run = createInitialLeagueRunState();
    const after = applyCombatRewards(
      run,
      {
        scrap: 50,
        fuel: 2,
        supplies: 0,
        ammo: 2,
        card_draft_ids: [],
        relic_id: null,
        mod_id: 'mod_reactive_plate',
        advances_sector: false,
      },
      'SKIP',
    );
    expect(after.roster.some((u) => u.mod_id === 'mod_reactive_plate')).toBe(true);
  });

  it('Requisition Order discards 1 card and grants +1 CP when discarding Overheat even without explicit discardCardInstanceId', () => {
    const run = createInitialLeagueRunState();
    const rng = createSeededRng(9);
    let combat = initCombat(run, 'enc_s1_scouts', rng);
    combat = {
      ...combat,
      cp: 3,
      hand: [
        { instance_id: 'req_1', card_id: 'card_lg_logistics_order', upgraded: false },
        { instance_id: 'ov_1', card_id: 'card_overheat', upgraded: false },
      ],
    };

    const after = playCard(combat, 'req_1', {}, rng);
    // Spent 1 CP, gained +1 CP from auto-discarding Overheat -> CP stays 3
    expect(after.cp).toBe(3);
    expect(after.hand.some((c) => c.card_id === 'card_overheat')).toBe(false);
    // Started with 2 cards (-1 played, +3 drawn, -1 discarded) = 3 cards in hand
    expect(after.hand).toHaveLength(3);
  });
});
