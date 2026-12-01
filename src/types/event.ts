import type { ResourceCost, SectorNumber, UnitTag } from './common';

export interface EventRequirement {
  required_unit_tag?: UnitTag;
  resource_cost?: ResourceCost;
  cargo_cost?: number;
}

export interface EventOutcome {
  weight: number;
  description: string;
  scrap_delta?: number;
  fuel_delta?: number;
  supplies_delta?: number;
  ammo_delta?: number;
  cargo_delta?: number;
  bounty_delta?: number;
  score_delta?: number;
  grant_mod_id?: string;
  grant_mod_draft?: boolean;
  grant_unit_id?: string;
  grant_random_relic?: boolean;
  grant_card_draft?: 'STANDARD' | 'UNCOMMON_OR_RARE';
  upgrade_random_card?: boolean;
  remove_card?: boolean;
  repair_vehicles_hull?: number;
  full_hull_repair?: boolean;
  damage_all_vehicles?: number;
  damage_random_vehicle?: number;
  damage_supply_truck?: number;
  trigger_encounter_id?: string;
  enemy_acts_first?: boolean;
  double_scrap_and_fuel?: boolean;
}

export interface EventChoice {
  id: string;
  label: string;
  description: string;
  requirement?: EventRequirement;
  outcomes: EventOutcome[];
}

export interface EventDefinition {
  id: string;
  name: string;
  sectors: SectorNumber[];
  description: string;
  choices: EventChoice[];
}
