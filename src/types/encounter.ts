import type { NodeType, RelativeTileCoordinate, SectorNumber } from './common';

export type EncounterTier = 1 | 2 | 3;

export interface EncounterSpawn {
  enemy_id: string;
  position: RelativeTileCoordinate;
  occupied_positions?: RelativeTileCoordinate[];
  hull_override?: number;
  armor_override?: number;
}

export interface EncounterRewards {
  scrap_min: number;
  scrap_max: number;
  ammo_min: number;
  ammo_max: number;
  fuel_bonus?: number;
  supplies_bonus?: number;
  card_draft: boolean;
  rare_weighted_draft?: boolean;
  relic_or_mod_drop?: boolean;
  guaranteed_relic?: boolean;
}

export interface EncounterDefinition {
  id: string;
  name: string;
  tier: EncounterTier;
  node_type: Extract<NodeType, 'NODE_SKIRMISH' | 'NODE_ELITE' | 'NODE_BOSS'>;
  sectors: SectorNumber[];
  special_trigger?: 'LOOT_SETTLEMENT' | 'BOUNTY_AMBUSH' | 'EVENT_ONLY';
  escape_target: number | null;
  spawns: EncounterSpawn[];
  rewards: EncounterRewards;
}
