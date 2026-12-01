import type {
  DamageType,
  GridCoordinate,
  TargetingMode,
  UnitTag,
} from './common';
import type { StatusEffectId, StatusEffectInstance } from './statusEffect';

export interface EnemyIntentAction {
  id: string;
  weight?: number;
  turn_cycle?: number;
  lane_weapon?: 0 | 1 | 2;
  targeting: TargetingMode;
  damage?: number;
  rear_splash_damage?: number;
  armor_pierce?: number;
  damage_type?: DamageType;
  shield?: number;
  self_damage?: number;
  moves_before_attack?: boolean;
  telegraphed?: boolean;
  status_id?: StatusEffectId;
  status_stacks?: number;
  summon_enemy_id?: string;
  summon_interval_turns?: number;
  ally_damage_buff?: number;
  random_tiles_count?: number;
  description: string;
}

export interface EnemyDefinition {
  id: string;
  name: string;
  tags: UnitTag[];
  max_hull: number;
  armor: number;
  is_boss?: boolean;
  is_stationary?: boolean;
  multi_tile_width?: number;
  intent_mode: 'WEIGHTED' | 'CYCLIC' | 'MULTI_WEAPON';
  intents: EnemyIntentAction[];
  ai_notes?: string;
}

export interface EnemyInstance {
  instance_id: string;
  enemy_id: string;
  current_hull: number;
  max_hull: number;
  armor: number;
  shield: number;
  position: GridCoordinate;
  occupied_lanes?: (0 | 1 | 2)[];
  status_effects: StatusEffectInstance[];
}
