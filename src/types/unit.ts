import type {
  FactionId,
  GridCoordinate,
  TargetingMode,
  UnitTag,
} from './common';
import type { StatusEffectInstance } from './statusEffect';

export interface UnitDefinition {
  id: string;
  faction_id: FactionId;
  name: string;
  tags: UnitTag[];
  max_hull: number;
  armor: number;
  fuel_upkeep: number;
  supply_upkeep: number;
  targeting: TargetingMode | null;
  is_starter: boolean;
  scrap_cost: number | null;
  passive_id: string | null;
  passive_description: string | null;
  default_cards: [string, string, string];
  unique_cards: string[];
  cargo_capacity?: number;
  max_cargo_bonus?: number;
  cargo_threshold_ratio?: number;
}

export interface UnitInstance {
  instance_id: string;
  unit_id: string;
  current_hull: number;
  max_hull: number;
  armor: number;
  shield: number;
  position: GridCoordinate;
  mod_id: string | null;
  status_effects: StatusEffectInstance[];
  cargo_assigned: number;
  cargo_threshold_triggered: boolean;
}
