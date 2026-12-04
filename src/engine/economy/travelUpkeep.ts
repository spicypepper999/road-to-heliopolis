import { MOD_BY_ID, UNIT_BY_ID } from '../../data';
import type { Resources, RunState, TerrainType, UnitInstance } from '../../types';
import { TERRAIN_CONFIGS, type MapEdge } from '../map/types';

/**
 * Enforces Supply Truck Cargo Integrity out of combat (travel deficit or event damage):
 * if any SUPPLY unit has reached 0 Hull while still carrying `cargo_assigned`,
 * destroy its assigned Cargo and zero `cargo_assigned`.
 */
export function enforceOutOfCombatSupplyCargo(
  roster: readonly UnitInstance[],
  resources: Resources,
): { roster: UnitInstance[]; resources: Resources; cargoDestroyed: number } {
  let cargoDestroyed = 0;
  const nextRoster = roster.map((unit) => {
    if (unit.current_hull > 0 || unit.cargo_assigned <= 0) {
      return unit;
    }
    const def = UNIT_BY_ID.get(unit.unit_id);
    if (!def?.tags.includes('SUPPLY')) {
      return unit;
    }
    cargoDestroyed += unit.cargo_assigned;
    return {
      ...unit,
      cargo_assigned: 0,
    };
  });

  if (cargoDestroyed <= 0) {
    return { roster: nextRoster, resources, cargoDestroyed: 0 };
  }

  return {
    roster: nextRoster,
    resources: {
      ...resources,
      cargo: Math.max(0, resources.cargo - cargoDestroyed),
    },
    cargoDestroyed,
  };
}

/**
 * Decrements `cargo_assigned` across alive SUPPLY units when Cargo is voluntarily sold or traded
 * so unit cargo assignments stay synchronized with `resources.cargo`.
 */
export function decrementAssignedSupplyCargo(
  roster: readonly UnitInstance[],
  amount: number,
): UnitInstance[] {
  let remaining = Math.max(0, amount);
  if (remaining === 0) {
    return roster.map((u) => ({ ...u }));
  }
  return roster.map((unit) => {
    if (remaining <= 0 || unit.current_hull <= 0 || unit.cargo_assigned <= 0) {
      return unit;
    }
    const def = UNIT_BY_ID.get(unit.unit_id);
    if (!def?.tags.includes('SUPPLY')) {
      return unit;
    }
    const take = Math.min(unit.cargo_assigned, remaining);
    remaining -= take;
    return {
      ...unit,
      cargo_assigned: unit.cargo_assigned - take,
    };
  });
}

export interface TravelUpkeepCost {
  base_fuel: number;
  terrain_multiplier: number;
  fuel_cost: number;
  supply_cost: number;
}

export interface TravelResult {
  runState: RunState;
  upkeep: TravelUpkeepCost;
  fuel_deficit_triggered: boolean;
  supply_deficit_triggered: boolean;
  damaged_unit_ids: string[];
}

/**
 * Calculates Node-to-Node Travel Upkeep:
 * - Fuel Cost: ceil(sum(max(0, unit.fuel_upkeep + mod_delta)) * terrain_multiplier)
 * - Supply Cost: sum(unit.supply_upkeep)
 */
export function calculateTravelUpkeep(
  roster: readonly UnitInstance[],
  terrain: TerrainType,
): TravelUpkeepCost {
  let baseFuel = 0;
  let supplyCost = 0;

  for (const unit of roster) {
    if (unit.current_hull <= 0) {
      continue;
    }
    const def = UNIT_BY_ID.get(unit.unit_id);
    if (!def) {
      continue;
    }
    const mod = unit.mod_id ? MOD_BY_ID.get(unit.mod_id) : undefined;
    const fuelUpkeep = Math.max(
      0,
      def.fuel_upkeep + (mod?.fuel_upkeep_delta ?? 0),
    );
    baseFuel += fuelUpkeep;
    supplyCost += def.supply_upkeep;
  }

  const terrainMultiplier = TERRAIN_CONFIGS[terrain].fuel_mult;
  const fuelCost = Math.ceil(baseFuel * terrainMultiplier);

  return {
    base_fuel: baseFuel,
    terrain_multiplier: terrainMultiplier,
    fuel_cost: fuelCost,
    supply_cost: supplyCost,
  };
}

/**
 * Travels along a map edge, deducting Fuel & Supplies and applying zero-resource deficit penalties:
 * - fuel == 0 on travel (or insufficient fuel to pay upkeep): every alive VEHICLE takes 2 Hull damage.
 * - supplies == 0 on travel (or insufficient supplies to pay upkeep): every alive INFANTRY / CREW takes 2 Hull damage.
 */
export function travelAlongEdge(
  runState: RunState,
  edge: MapEdge,
): TravelResult {
  const upkeep = calculateTravelUpkeep(runState.roster, edge.terrain);

  const fuelDeficitTriggered =
    runState.resources.fuel <= 0 || runState.resources.fuel < upkeep.fuel_cost;
  const supplyDeficitTriggered =
    runState.resources.supplies <= 0 ||
    runState.resources.supplies < upkeep.supply_cost;

  const nextFuel = Math.max(0, runState.resources.fuel - upkeep.fuel_cost);
  const nextSupplies = Math.max(
    0,
    runState.resources.supplies - upkeep.supply_cost,
  );

  const damagedUnitIds: string[] = [];
  const nextRoster = runState.roster.map((unit) => {
    if (unit.current_hull <= 0) {
      return unit;
    }
    const def = UNIT_BY_ID.get(unit.unit_id);
    if (!def) {
      return unit;
    }

    let damage = 0;
    if (fuelDeficitTriggered && def.tags.includes('VEHICLE')) {
      damage += 2;
    }
    if (
      supplyDeficitTriggered &&
      (def.tags.includes('INFANTRY') || def.tags.includes('CREW'))
    ) {
      damage += 2;
    }

    if (damage > 0) {
      damagedUnitIds.push(unit.instance_id);
      return {
        ...unit,
        current_hull: Math.max(0, unit.current_hull - damage),
      };
    }
    return unit;
  });

  const cargoCheck = enforceOutOfCombatSupplyCargo(nextRoster, {
    ...runState.resources,
    fuel: nextFuel,
    supplies: nextSupplies,
  });

  const anyAlive = cargoCheck.roster.some((u) => u.current_hull > 0);
  const nextPhase =
    !anyAlive || cargoCheck.resources.cargo <= 0
      ? 'GAME_OVER'
      : 'NODE_RESOLUTION';

  return {
    runState: {
      ...runState,
      current_node_id: edge.to_node_id,
      phase: nextPhase,
      resources: cargoCheck.resources,
      roster: cargoCheck.roster,
    },
    upkeep,
    fuel_deficit_triggered: fuelDeficitTriggered,
    supply_deficit_triggered: supplyDeficitTriggered,
    damaged_unit_ids: damagedUnitIds,
  };
}
