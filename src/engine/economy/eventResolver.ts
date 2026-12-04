import { CARD_BY_ID, RELICS, UNIT_BY_ID } from '../../data';
import type {
  EventChoice,
  EventDefinition,
  EventOutcome,
  RelativeTileCoordinate,
  RunState,
  UnitInstance,
} from '../../types';
import { pickWeighted, shuffleArray, type Rng } from '../combat/rng';
import { MAX_BOUNTY } from './settlement';
import {
  decrementAssignedSupplyCargo,
  enforceOutOfCombatSupplyCargo,
} from './travelUpkeep';

export interface EventChoiceValidation {
  valid: boolean;
  reason?: string;
}

export interface EventResolutionOptions {
  /** Card instance_id to remove when outcome sets remove_card = true. */
  removeCardInstanceId?: string;
  /** Optional target tile if outcome grants a unit. */
  newUnitPosition?: RelativeTileCoordinate;
}

export interface EventResolutionResult {
  runState: RunState;
  choice: EventChoice;
  outcome: EventOutcome;
  granted_mod_id?: string;
  granted_relic_id?: string;
  granted_unit_id?: string;
  upgraded_card_instance_id?: string;
  grant_card_draft?: 'STANDARD' | 'UNCOMMON_OR_RARE';
  grant_mod_draft?: boolean;
  triggered_encounter_id?: string;
  enemy_acts_first?: boolean;
  double_scrap_and_fuel?: boolean;
}

export function canSelectEventChoice(
  runState: RunState,
  event: EventDefinition,
  choiceId: string,
): EventChoiceValidation {
  const choice = event.choices.find((c) => c.id === choiceId);
  if (!choice) {
    return { valid: false, reason: `Unknown choice ${choiceId} on ${event.id}.` };
  }

  const req = choice.requirement;
  if (!req) {
    return { valid: true };
  }

  if (req.required_unit_tag) {
    const hasTag = runState.roster.some((u) => {
      if (u.current_hull <= 0) {
        return false;
      }
      return UNIT_BY_ID.get(u.unit_id)?.tags.includes(req.required_unit_tag!);
    });
    if (!hasTag) {
      return {
        valid: false,
        reason: `Requires alive unit with tag ${req.required_unit_tag}.`,
      };
    }
  }

  if (req.resource_cost) {
    if (
      req.resource_cost.scrap &&
      runState.resources.scrap < req.resource_cost.scrap
    ) {
      return { valid: false, reason: 'Insufficient Scrap.' };
    }
    if (
      req.resource_cost.fuel &&
      runState.resources.fuel < req.resource_cost.fuel
    ) {
      return { valid: false, reason: 'Insufficient Fuel.' };
    }
    if (
      req.resource_cost.supplies &&
      runState.resources.supplies < req.resource_cost.supplies
    ) {
      return { valid: false, reason: 'Insufficient Supplies.' };
    }
    if (
      req.resource_cost.ammo &&
      runState.resources.ammo < req.resource_cost.ammo
    ) {
      return { valid: false, reason: 'Insufficient Ammo.' };
    }
  }

  if (req.cargo_cost && runState.resources.cargo < req.cargo_cost) {
    return { valid: false, reason: 'Insufficient Cargo.' };
  }

  return { valid: true };
}

function findFirstEmptyPlayerTile(
  roster: readonly UnitInstance[],
): RelativeTileCoordinate | null {
  for (const row of [0, 1] as const) {
    for (const lane of [0, 1, 2] as const) {
      const occupied = roster.some(
        (u) =>
          u.current_hull > 0 &&
          u.position.lane === lane &&
          u.position.row === row,
      );
      if (!occupied) {
        return { lane, row };
      }
    }
  }
  return null;
}

export function resolveEventChoice(
  initialRunState: RunState,
  event: EventDefinition,
  choiceId: string,
  rng: Rng,
  options: EventResolutionOptions = {},
): EventResolutionResult {
  const check = canSelectEventChoice(initialRunState, event, choiceId);
  if (!check.valid) {
    throw new Error(check.reason ?? 'Event choice requirements not met.');
  }

  const choice = event.choices.find((c) => c.id === choiceId)!;
  const outcome = pickWeighted(choice.outcomes, rng);

  let state: RunState = {
    ...initialRunState,
    resources: { ...initialRunState.resources },
    roster: initialRunState.roster.map((u) => ({ ...u })),
    deck: initialRunState.deck.map((c) => ({ ...c })),
    relics: [...initialRunState.relics],
    score_log: [...initialRunState.score_log],
  };

  // Apply resource & bounty deltas (note: if grant_unit_id succeeds below, scrap_delta on evt_signal_flare is fallback only)
  let grantedUnitId: string | undefined;
  let applyFallbackScrap = true;

  if (outcome.grant_unit_id) {
    const unitDef = UNIT_BY_ID.get(outcome.grant_unit_id);
    const tile = options.newUnitPosition ?? findFirstEmptyPlayerTile(state.roster);
    const aliveCount = state.roster.filter((u) => u.current_hull > 0).length;
    if (unitDef && aliveCount < 6 && tile) {
      state.roster.push({
        instance_id: `${unitDef.id}_evt_${state.roster.length + 1}`,
        unit_id: unitDef.id,
        current_hull: unitDef.max_hull,
        max_hull: unitDef.max_hull,
        armor: unitDef.armor,
        shield: 0,
        position: { side: 'PLAYER', lane: tile.lane, row: tile.row },
        mod_id: null,
        status_effects: [],
        cargo_assigned: 0,
        cargo_threshold_triggered: false,
      });
      const maxCargoBonus = unitDef.max_cargo_bonus ?? 0;
      if (maxCargoBonus > 0) {
        state.resources.max_cargo += maxCargoBonus;
      }
      const recruitedCards = unitDef.default_cards.map((cardId, idx) => ({
        instance_id: `${cardId}_evt_${state.deck.length + idx + 1}`,
        card_id: cardId,
        upgraded: false,
      }));
      state.deck.push(...recruitedCards);
      grantedUnitId = unitDef.id;
      applyFallbackScrap = false;
    }
  }

  if (outcome.scrap_delta && applyFallbackScrap) {
    state.resources.scrap = Math.max(0, state.resources.scrap + outcome.scrap_delta);
  }
  if (outcome.fuel_delta) {
    state.resources.fuel = Math.max(0, state.resources.fuel + outcome.fuel_delta);
  }
  if (outcome.supplies_delta) {
    state.resources.supplies = Math.max(
      0,
      state.resources.supplies + outcome.supplies_delta,
    );
  }
  if (outcome.ammo_delta) {
    state.resources.ammo = Math.max(0, state.resources.ammo + outcome.ammo_delta);
  }
  if (outcome.cargo_delta) {
    const prevCargo = state.resources.cargo;
    state.resources.cargo = Math.max(
      0,
      Math.min(state.resources.max_cargo, state.resources.cargo + outcome.cargo_delta),
    );
    if (state.resources.cargo < prevCargo) {
      state.roster = decrementAssignedSupplyCargo(
        state.roster,
        prevCargo - state.resources.cargo,
      );
    }
  }
  if (outcome.bounty_delta) {
    state.resources.bounty = Math.max(
      0,
      Math.min(MAX_BOUNTY, state.resources.bounty + outcome.bounty_delta),
    );
  }
  if (outcome.score_delta) {
    state.score_log.push({
      source: event.id,
      points: outcome.score_delta,
      sector: state.sector,
    });
  }

  // Repairs
  if (outcome.full_hull_repair) {
    state.roster = state.roster.map((u) =>
      u.current_hull > 0 ? { ...u, current_hull: u.max_hull } : u,
    );
  } else if (outcome.repair_vehicles_hull) {
    const heal = outcome.repair_vehicles_hull;
    state.roster = state.roster.map((u) => {
      if (u.current_hull <= 0) {
        return u;
      }
      const isVehicle = UNIT_BY_ID.get(u.unit_id)?.tags.includes('VEHICLE');
      return isVehicle
        ? { ...u, current_hull: Math.min(u.max_hull, u.current_hull + heal) }
        : u;
    });
  }

  // Hull damage
  if (outcome.damage_all_vehicles) {
    const dmg = outcome.damage_all_vehicles;
    state.roster = state.roster.map((u) => {
      if (u.current_hull <= 0) {
        return u;
      }
      const isVehicle = UNIT_BY_ID.get(u.unit_id)?.tags.includes('VEHICLE');
      return isVehicle
        ? { ...u, current_hull: Math.max(0, u.current_hull - dmg) }
        : u;
    });
  }

  if (outcome.damage_random_vehicle) {
    const dmg = outcome.damage_random_vehicle;
    const aliveVehicles = state.roster.filter(
      (u) =>
        u.current_hull > 0 &&
        UNIT_BY_ID.get(u.unit_id)?.tags.includes('VEHICLE'),
    );
    const chosen =
      aliveVehicles[Math.floor(rng.next() * aliveVehicles.length)] ??
      aliveVehicles[0];
    if (chosen) {
      state.roster = state.roster.map((u) =>
        u.instance_id === chosen.instance_id
          ? { ...u, current_hull: Math.max(0, u.current_hull - dmg) }
          : u,
      );
    }
  }

  if (outcome.damage_supply_truck) {
    const dmg = outcome.damage_supply_truck;
    const supplyTruck = state.roster.find(
      (u) =>
        u.current_hull > 0 &&
        UNIT_BY_ID.get(u.unit_id)?.tags.includes('SUPPLY'),
    );
    if (supplyTruck) {
      state.roster = state.roster.map((u) =>
        u.instance_id === supplyTruck.instance_id
          ? { ...u, current_hull: Math.max(0, u.current_hull - dmg) }
          : u,
      );
    }
  }

  // Random Relic
  let grantedRelicId: string | undefined;
  if (outcome.grant_random_relic) {
    const availableRelics = RELICS.filter(
      (r) =>
        r.faction_id === state.faction_id &&
        !r.is_starter &&
        !state.relics.includes(r.id),
    );
    const chosen = shuffleArray(availableRelics, rng)[0];
    if (chosen) {
      state.relics.push(chosen.id);
      grantedRelicId = chosen.id;
    }
  }

  // Upgrade random card
  let upgradedCardInstanceId: string | undefined;
  let resolvedOutcome = outcome;
  if (outcome.upgrade_random_card) {
    const unupgraded = state.deck.filter((c) => !c.upgraded);
    const chosen =
      unupgraded[Math.floor(rng.next() * unupgraded.length)] ?? unupgraded[0];
    if (chosen) {
      upgradedCardInstanceId = chosen.instance_id;
      const upgradedName = CARD_BY_ID.get(chosen.card_id)?.name ?? chosen.card_id;
      state.deck = state.deck.map((c) =>
        c.instance_id === chosen.instance_id ? { ...c, upgraded: true } : c,
      );
      resolvedOutcome = {
        ...outcome,
        description: `${outcome.description} Upgraded ${upgradedName} → ${upgradedName}+.`,
      };
    }
  }

  // Remove card
  if (outcome.remove_card && options.removeCardInstanceId) {
    state.deck = state.deck.filter(
      (c) => c.instance_id !== options.removeCardInstanceId,
    );
  }

  // Enforce out-of-combat Supply Truck cargo destruction if any SUPPLY unit died from event damage
  const cargoCheck = enforceOutOfCombatSupplyCargo(state.roster, state.resources);
  state.roster = cargoCheck.roster;
  state.resources = cargoCheck.resources;

  const anyAlive = state.roster.some((u) => u.current_hull > 0);
  if (!anyAlive || state.resources.cargo <= 0) {
    state.phase = 'GAME_OVER';
  } else if (outcome.trigger_encounter_id) {
    state.phase = 'COMBAT_STATE';
  } else {
    state.phase = 'MAP_NAVIGATION';
  }

  return {
    runState: state,
    choice,
    outcome: resolvedOutcome,
    granted_mod_id: outcome.grant_mod_id,
    granted_relic_id: grantedRelicId,
    granted_unit_id: grantedUnitId,
    upgraded_card_instance_id: upgradedCardInstanceId,
    grant_card_draft: outcome.grant_card_draft,
    grant_mod_draft: outcome.grant_mod_draft,
    triggered_encounter_id: outcome.trigger_encounter_id,
    enemy_acts_first: outcome.enemy_acts_first,
    double_scrap_and_fuel: outcome.double_scrap_and_fuel,
  };
}
