import { CARDS, MODS, MOD_BY_ID, UNITS, UNIT_BY_ID } from '../../data';
import type {
  CardDefinition,
  RelativeTileCoordinate,
  RunState,
  UnitInstance,
} from '../../types';
import { doesUnitMatchCard } from '../combat/cardResolver';
import { shuffleArray, type Rng } from '../combat/rng';
import { decrementAssignedSupplyCargo } from './travelUpkeep';

export const SETTLEMENT_SUPPLY_PRICES = {
  fuel: 12,
  supplies: 10,
  ammo: 10,
} as const;

export const SETTLEMENT_REPAIR_SCRAP_PER_2_HULL = 5;
export const SETTLEMENT_EMERGENCY_CARGO_SCRAP = 80;
export const MAX_BOUNTY = 3;

export interface SettlementCardOffer {
  card_id: string;
  price: number;
  sold: boolean;
}

export interface SettlementModOffer {
  mod_id: string;
  price: number;
  sold: boolean;
}

export interface SettlementUnitOffer {
  unit_id: string;
  price: number;
  sold: boolean;
}

export interface SettlementState {
  trade_locked: boolean;
  cards: SettlementCardOffer[];
  mods: SettlementModOffer[];
  recruitable_unit: SettlementUnitOffer | null;
  raided: boolean;
}

export interface RaidSettlementResult {
  runState: RunState;
  settlement: SettlementState;
  militia_ambush_triggered: boolean;
  encounter_id: string | null;
  bounty_added: number;
}

function getCardSettlementPrice(card: CardDefinition): number {
  switch (card.rarity) {
    case 'COMMON':
      return 35;
    case 'UNCOMMON':
      return 55;
    case 'RARE':
      return 80;
    default:
      return 40;
  }
}

export function createSettlementState(
  runState: RunState,
  rng: Rng,
): SettlementState {
  const tradeLocked = runState.resources.bounty >= 2;

  const aliveRoster = runState.roster.filter((u) => u.current_hull > 0);
  const factionCards = CARDS.filter(
    (c) =>
      c.faction_id === runState.faction_id &&
      (c.rarity === 'COMMON' || c.rarity === 'UNCOMMON' || c.rarity === 'RARE') &&
      (c.unit_tag === 'UNIVERSAL' ||
        c.unit_tag === 'STATUS' ||
        aliveRoster.some((u) => doesUnitMatchCard(u, c))),
  );
  const selectedCards = shuffleArray(factionCards, rng)
    .slice(0, 3)
    .map((card) => ({
      card_id: card.id,
      price: getCardSettlementPrice(card),
      sold: false,
    }));

  const selectedMods = shuffleArray(MODS, rng)
    .slice(0, 2)
    .map((mod) => ({
      mod_id: mod.id,
      price: mod.scrap_cost,
      sold: false,
    }));

  let recruitableUnit: SettlementUnitOffer | null = null;
  if (aliveRoster.length < 6) {
    const recruitPool = UNITS.filter(
      (u) =>
        u.faction_id === runState.faction_id &&
        !u.is_starter &&
        u.scrap_cost !== null,
    );
    const ownedUnitIds = new Set(aliveRoster.map((u) => u.unit_id));
    const unownedPool = recruitPool.filter((u) => !ownedUnitIds.has(u.id));
    const effectivePool = unownedPool.length > 0 ? unownedPool : recruitPool;
    const picked = shuffleArray(effectivePool, rng)[0];
    if (picked && picked.scrap_cost !== null) {
      recruitableUnit = {
        unit_id: picked.id,
        price: picked.scrap_cost,
        sold: false,
      };
    }
  }

  return {
    trade_locked: tradeLocked,
    cards: selectedCards,
    mods: selectedMods,
    recruitable_unit: recruitableUnit,
    raided: false,
  };
}

function assertTradeAllowed(
  runState: RunState,
  settlement: SettlementState,
): void {
  if (settlement.trade_locked || runState.resources.bounty >= 2) {
    throw new Error('Settlement Trade Menu is locked when bounty >= 2.');
  }
  if (settlement.raided) {
    throw new Error('Cannot trade at a raided settlement.');
  }
}

export function buySettlementSupply(
  runState: RunState,
  settlement: SettlementState,
  resource: 'fuel' | 'supplies' | 'ammo',
  quantity = 1,
): RunState {
  assertTradeAllowed(runState, settlement);
  if (quantity <= 0) {
    throw new Error('Quantity must be positive.');
  }
  const cost = SETTLEMENT_SUPPLY_PRICES[resource] * quantity;
  if (runState.resources.scrap < cost) {
    throw new Error(`Insufficient Scrap (need ${cost}, have ${runState.resources.scrap}).`);
  }

  return {
    ...runState,
    resources: {
      ...runState.resources,
      scrap: runState.resources.scrap - cost,
      [resource]: runState.resources[resource] + quantity,
    },
  };
}

/**
 * Field Repairs: 5 Scrap per 2 Hull repaired on any unit.
 */
export function repairUnitAtSettlement(
  runState: RunState,
  settlement: SettlementState,
  unitInstanceId: string,
  repairSteps = 1,
): RunState {
  assertTradeAllowed(runState, settlement);
  if (repairSteps <= 0) {
    throw new Error('Repair steps must be positive.');
  }
  const unit = runState.roster.find((u) => u.instance_id === unitInstanceId);
  if (!unit) {
    throw new Error(`Unit not found: ${unitInstanceId}`);
  }
  if (unit.current_hull <= 0 || unit.current_hull >= unit.max_hull) {
    throw new Error('Unit cannot be repaired.');
  }

  const cost = SETTLEMENT_REPAIR_SCRAP_PER_2_HULL * repairSteps;
  if (runState.resources.scrap < cost) {
    throw new Error(`Insufficient Scrap (need ${cost}, have ${runState.resources.scrap}).`);
  }

  const hullToRestore = repairSteps * 2;
  return {
    ...runState,
    resources: {
      ...runState.resources,
      scrap: runState.resources.scrap - cost,
    },
    roster: runState.roster.map((u) =>
      u.instance_id === unitInstanceId
        ? { ...u, current_hull: Math.min(u.max_hull, u.current_hull + hullToRestore) }
        : u,
    ),
  };
}

export function buySettlementCard(
  runState: RunState,
  settlement: SettlementState,
  cardId: string,
): { runState: RunState; settlement: SettlementState } {
  assertTradeAllowed(runState, settlement);
  const offer = settlement.cards.find((c) => c.card_id === cardId && !c.sold);
  if (!offer) {
    throw new Error(`Card offer unavailable: ${cardId}`);
  }
  if (runState.resources.scrap < offer.price) {
    throw new Error(`Insufficient Scrap (need ${offer.price}).`);
  }

  return {
    runState: {
      ...runState,
      resources: {
        ...runState.resources,
        scrap: runState.resources.scrap - offer.price,
      },
      deck: [
        ...runState.deck,
        {
          instance_id: `${cardId}_shop_${runState.deck.length + 1}`,
          card_id: cardId,
          upgraded: false,
        },
      ],
    },
    settlement: {
      ...settlement,
      cards: settlement.cards.map((c) =>
        c.card_id === cardId ? { ...c, sold: true } : c,
      ),
    },
  };
}

export function buySettlementMod(
  runState: RunState,
  settlement: SettlementState,
  modId: string,
  targetUnitInstanceId: string,
): { runState: RunState; settlement: SettlementState } {
  assertTradeAllowed(runState, settlement);
  const offer = settlement.mods.find((m) => m.mod_id === modId && !m.sold);
  if (!offer) {
    throw new Error(`Mod offer unavailable: ${modId}`);
  }
  const modDef = MOD_BY_ID.get(modId);
  if (!modDef) {
    throw new Error(`Unknown mod: ${modId}`);
  }
  const unit = runState.roster.find((u) => u.instance_id === targetUnitInstanceId);
  if (!unit) {
    throw new Error(`Unit not found: ${targetUnitInstanceId}`);
  }
  if (unit.current_hull <= 0) {
    throw new Error(`Cannot install a mod on destroyed unit ${unit.unit_id}.`);
  }
  const unitDef = UNIT_BY_ID.get(unit.unit_id);
  if (!unitDef || !unitDef.tags.some((t) => modDef.allowed_tags.includes(t))) {
    throw new Error(`Mod ${modId} is not compatible with unit ${unit.unit_id}.`);
  }
  if (runState.resources.scrap < offer.price) {
    throw new Error(`Insufficient Scrap (need ${offer.price}).`);
  }

  return {
    runState: {
      ...runState,
      resources: {
        ...runState.resources,
        scrap: runState.resources.scrap - offer.price,
      },
      roster: runState.roster.map((u) =>
        u.instance_id === targetUnitInstanceId ? { ...u, mod_id: modId } : u,
      ),
    },
    settlement: {
      ...settlement,
      mods: settlement.mods.map((m) =>
        m.mod_id === modId ? { ...m, sold: true } : m,
      ),
    },
  };
}

export function hireSettlementUnit(
  runState: RunState,
  settlement: SettlementState,
  position: RelativeTileCoordinate,
): { runState: RunState; settlement: SettlementState } {
  assertTradeAllowed(runState, settlement);
  const offer = settlement.recruitable_unit;
  if (!offer || offer.sold) {
    throw new Error('No recruitable unit available.');
  }
  const aliveCount = runState.roster.filter((u) => u.current_hull > 0).length;
  if (aliveCount >= 6) {
    throw new Error('Roster is already at maximum capacity (6 units).');
  }
  const occupied = runState.roster.some(
    (u) =>
      u.current_hull > 0 &&
      u.position.lane === position.lane &&
      u.position.row === position.row,
  );
  if (occupied) {
    throw new Error(`Tile (${position.lane},${position.row}) is already occupied.`);
  }
  if (runState.resources.scrap < offer.price) {
    throw new Error(`Insufficient Scrap (need ${offer.price}).`);
  }
  const unitDef = UNIT_BY_ID.get(offer.unit_id);
  if (!unitDef) {
    throw new Error(`Unknown unit definition: ${offer.unit_id}`);
  }

  const newUnit: UnitInstance = {
    instance_id: `${unitDef.id}_hired_${runState.roster.length + 1}`,
    unit_id: unitDef.id,
    current_hull: unitDef.max_hull,
    max_hull: unitDef.max_hull,
    armor: unitDef.armor,
    shield: 0,
    position: { side: 'PLAYER', lane: position.lane, row: position.row },
    mod_id: null,
    status_effects: [],
    cargo_assigned: 0,
    cargo_threshold_triggered: false,
  };

  const maxCargoBonus = unitDef.max_cargo_bonus ?? 0;
  const recruitedCards = unitDef.default_cards.map((cardId, idx) => ({
    instance_id: `${cardId}_hired_${runState.deck.length + idx + 1}`,
    card_id: cardId,
    upgraded: false,
  }));

  return {
    runState: {
      ...runState,
      resources: {
        ...runState.resources,
        scrap: runState.resources.scrap - offer.price,
        max_cargo: runState.resources.max_cargo + maxCargoBonus,
      },
      roster: [...runState.roster, newUnit],
      deck: [...runState.deck, ...recruitedCards],
    },
    settlement: {
      ...settlement,
      recruitable_unit: { ...offer, sold: true },
    },
  };
}

/**
 * Emergency Sale: Sell 1 Cargo Crate for 80 Scrap.
 */
export function sellCargoEmergency(
  runState: RunState,
  settlement: SettlementState,
): RunState {
  assertTradeAllowed(runState, settlement);
  if (runState.resources.cargo <= 0) {
    throw new Error('No Cargo Crates available to sell.');
  }
  const nextCargo = runState.resources.cargo - 1;
  return {
    ...runState,
    phase: nextCargo <= 0 ? 'GAME_OVER' : runState.phase,
    roster: decrementAssignedSupplyCargo(runState.roster, 1),
    resources: {
      ...runState.resources,
      cargo: nextCargo,
      scrap: runState.resources.scrap + SETTLEMENT_EMERGENCY_CARGO_SCRAP,
    },
  };
}

/**
 * Loot Action — Raid Settlement:
 * - Immediate Gain: +5 Fuel, +5 Supplies, +4 Ammo, +60 Scrap
 * - 50% Chance: Immediate Town Militia Ambush (enc_el_militia) AND bounty += 2 (locks future settlements)
 * - 50% Chance: Clean getaway — no immediate fight, bounty += 1
 */
export function raidSettlement(
  runState: RunState,
  settlement: SettlementState,
  rng: Rng,
): RaidSettlementResult {
  if (settlement.raided) {
    throw new Error('Settlement has already been raided.');
  }

  const roll = rng.next();
  const militiaAmbush = roll < 0.5;
  const bountyAdded = militiaAmbush ? 2 : 1;
  const nextBounty = Math.min(MAX_BOUNTY, runState.resources.bounty + bountyAdded);

  const nextRunState: RunState = {
    ...runState,
    phase: militiaAmbush ? 'COMBAT_STATE' : 'MAP_NAVIGATION',
    resources: {
      ...runState.resources,
      fuel: runState.resources.fuel + 5,
      supplies: runState.resources.supplies + 5,
      ammo: runState.resources.ammo + 4,
      scrap: runState.resources.scrap + 60,
      bounty: nextBounty,
    },
  };

  return {
    runState: nextRunState,
    settlement: {
      ...settlement,
      trade_locked: true,
      raided: true,
    },
    militia_ambush_triggered: militiaAmbush,
    encounter_id: militiaAmbush ? 'enc_el_militia' : null,
    bounty_added: bountyAdded,
  };
}
