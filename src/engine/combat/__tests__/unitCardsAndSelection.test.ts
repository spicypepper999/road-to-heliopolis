import { describe, expect, it } from 'vitest';
import { CARD_BY_ID, UNIT_BY_ID } from '../../../data';
import { createInitialLeagueRunState } from '../../../store/useGameStore';
import {
  createSettlementState,
  hireSettlementUnit,
  rollEventCardDraft,
} from '../../economy';
import {
  applyDamageToPlayerUnit,
  createSeededRng,
  doesUnitMatchCard,
  initCombat,
  playCard,
  pruneDeadUnitCards,
  ROW_FRONT,
  type CombatUnitState,
} from '../index';

describe('Unit-centric card base, recruitment defaults, and multi-unit selection', () => {
  it('builds the initial League deck from each starter unit default_cards (4x3) + 1 Shift Formation', () => {
    const run = createInitialLeagueRunState();
    expect(run.roster).toHaveLength(4);
    expect(run.deck).toHaveLength(13);
    expect(run.deck.filter((c) => c.card_id === 'card_lg_shift')).toHaveLength(1);
    expect(
      run.deck.filter((c) => c.card_id === 'card_lg_hauler_brace'),
    ).toHaveLength(1);
  });

  it('adds a hired unit 3 default_cards to the run deck on settlement recruitment', () => {
    const run = createInitialLeagueRunState();
    run.resources.scrap = 300;
    const settlement = createSettlementState(run, createSeededRng(42));
    // Force recruitable unit to Ironclad Landship
    settlement.recruitable_unit = {
      unit_id: 'unit_lg_landship',
      price: 140,
      sold: false,
    };

    const res = hireSettlementUnit(run, settlement, { lane: 2, row: ROW_FRONT });
    const landshipDef = UNIT_BY_ID.get('unit_lg_landship');
    expect(landshipDef).toBeDefined();
    expect(res.runState.roster).toHaveLength(run.roster.length + 1);
    expect(res.runState.deck).toHaveLength(run.deck.length + 3);
    expect(
      res.runState.deck.filter((c) => c.card_id === 'card_lg_landship_cannon'),
    ).toHaveLength(2);
  });

  it('restricts unit_id-bound cards to their exact unit and deletes dead-unit cards immediately', () => {
    const landshipCard = CARD_BY_ID.get('card_lg_armored_spear')!;
    const sharedArmoredCard = CARD_BY_ID.get('card_lg_ap_round')!;

    expect(doesUnitMatchCard({ unit_id: 'unit_lg_landship' }, landshipCard)).toBe(true);
    expect(doesUnitMatchCard({ unit_id: 'unit_lg_halftrack' }, landshipCard)).toBe(false);
    expect(doesUnitMatchCard({ unit_id: 'unit_lg_halftrack' }, sharedArmoredCard)).toBe(true);

    const run = createInitialLeagueRunState();
    const combat = initCombat(run, 'enc_s1_scouts', createSeededRng(99));
    // Half-Track is alive, Landship is NOT in roster -> Landship unique card is deleted, shared ARMORED stays
    const pruned = pruneDeadUnitCards(
      [
        { instance_id: 'u1', card_id: 'card_lg_armored_spear', upgraded: false },
        { instance_id: 'u2', card_id: 'card_lg_ap_round', upgraded: false },
      ],
      combat.player_units,
    );
    expect(pruned).toHaveLength(1);
    expect(pruned[0]?.card_id).toBe('card_lg_ap_round');

    // Mid-combat unit death deletes all cards tied to that unit from hand, draw_pile, and discard_pile
    const mortar = combat.player_units.find(
      (u) => u.unit_id === 'unit_lg_mortar',
    )!;
    const killedRes = applyDamageToPlayerUnit(combat, mortar.instance_id, {
      baseDamage: 50,
      ignoreArmor: true,
    });
    expect(killedRes.targetDestroyed).toBe(true);
    const remaining = [
      ...killedRes.state.hand,
      ...killedRes.state.draw_pile,
      ...killedRes.state.discard_pile,
    ];
    expect(
      remaining.filter(
        (c) =>
          c.card_id === 'card_lg_hemortar' ||
          c.card_id === 'card_lg_smoke_round',
      ),
    ).toHaveLength(0);
    expect(remaining).toHaveLength(10);
  });

  it('only offers unit-unique draft/shop cards for units currently alive in the roster', () => {
    const run = createInitialLeagueRunState();
    const aliveIds = new Set(run.roster.map((u) => u.unit_id));

    for (let seed = 1; seed <= 25; seed += 1) {
      const draftIds = rollEventCardDraft(
        run.faction_id,
        'STANDARD',
        createSeededRng(seed),
        run.roster,
      );
      for (const id of draftIds) {
        const card = CARD_BY_ID.get(id)!;
        if (card.unit_id) {
          expect(aliveIds.has(card.unit_id)).toBe(true);
        }
      }

      const settlement = createSettlementState(run, createSeededRng(seed + 100));
      for (const offer of settlement.cards) {
        const card = CARD_BY_ID.get(offer.card_id)!;
        if (card.unit_id) {
          expect(aliveIds.has(card.unit_id)).toBe(true);
        }
      }
    }
  });

  it('restricts default cards to their specific unit (including duplicates) and applies to the chosen instance via sourceUnitId', () => {
    const run = createInitialLeagueRunState();
    let combat = initCombat(run, 'enc_s1_scouts', createSeededRng(55));
    const mainBattery = CARD_BY_ID.get('card_lg_landship_cannon')!;
    const hullDown = CARD_BY_ID.get('card_lg_hulldown')!;

    // Half-Track cannot use Ironclad Landship's Main Battery Salvo; Landship cannot use Half-Track's Hull Down
    expect(doesUnitMatchCard({ unit_id: 'unit_lg_halftrack' }, mainBattery)).toBe(false);
    expect(doesUnitMatchCard({ unit_id: 'unit_lg_landship' }, mainBattery)).toBe(true);
    expect(doesUnitMatchCard({ unit_id: 'unit_lg_landship' }, hullDown)).toBe(false);

    // A duplicate Heavy Half-Track CAN use Hull Down, and sourceUnitId targets the chosen duplicate
    const secondHalftrack: CombatUnitState = {
      instance_id: 'unit_lg_halftrack_dup',
      unit_id: 'unit_lg_halftrack',
      current_hull: 26,
      max_hull: 26,
      starting_hull: 26,
      damaged_this_combat: false,
      temp_armor: 0,
      has_fired_this_combat: false,
      armor: 4,
      shield: 0,
      position: { side: 'PLAYER', lane: 2, row: ROW_FRONT },
      mod_id: null,
      status_effects: [],
      cargo_assigned: 0,
      cargo_threshold_triggered: false,
    };
    combat = {
      ...combat,
      cp: 3,
      player_units: [...combat.player_units, secondHalftrack],
      hand: [{ instance_id: 'hd_1', card_id: 'card_lg_hulldown', upgraded: false }],
    };

    const next = playCard(combat, 'hd_1', {
      sourceUnitId: 'unit_lg_halftrack_dup',
    });

    const firstHalftrack = next.player_units.find(
      (u) => u.unit_id === 'unit_lg_halftrack' && u.instance_id !== 'unit_lg_halftrack_dup',
    );
    const updatedDup = next.player_units.find(
      (u) => u.instance_id === 'unit_lg_halftrack_dup',
    );
    expect(firstHalftrack?.shield).toBe(0);
    expect(updatedDup?.shield).toBe(5);
  });
});
