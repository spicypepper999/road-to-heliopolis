import { MOD_BY_ID, UNIT_BY_ID } from '../../data';
import type { RunState, TerrainType, UnitInstance } from '../../types';
import { TERRAIN_CONFIGS, type MapEdge } from '../map/types';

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

  const anyAlive = nextRoster.some((u) => u.current_hull > 0);
  const nextPhase =
    !anyAlive || runState.resources.cargo <= 0
      ? 'GAME_OVER'
      : 'NODE_RESOLUTION';

  return {
    runState: {
      ...runState,
      current_node_id: edge.to_node_id,
      phase: nextPhase,
      resources: {
        ...runState.resources,
        fuel: nextFuel,
        supplies: nextSupplies,
      },
      roster: nextRoster,
    },
    upkeep,
    fuel_deficit_triggered: fuelDeficitTriggered,
    supply_deficit_triggered: supplyDeficitTriggered,
    damaged_unit_ids: damagedUnitIds,
  };
}
