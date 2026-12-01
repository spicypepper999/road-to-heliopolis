import type { UnitTag } from './common';

export interface ModDefinition {
  id: string;
  name: string;
  scrap_cost: number;
  allowed_tags: UnitTag[];
  description: string;
  armor_bonus?: number;
  base_damage_bonus?: number;
  fuel_upkeep_delta?: number;
  ignores_rigid_doctrine?: boolean;
  first_attack_free_ammo?: boolean;
  cargo_threshold_ratio?: number;
}
