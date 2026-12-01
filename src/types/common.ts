export type GamePhase =
  | 'PRE_RUN_ASSEMBLY'
  | 'MAP_NAVIGATION'
  | 'NODE_RESOLUTION'
  | 'COMBAT_STATE'
  | 'SETTLEMENT_STATE'
  | 'EVENT_STATE'
  | 'BIVOUAC_STATE'
  | 'POST_NODE_REWARDS'
  | 'GAME_OVER'
  | 'VICTORY_SCORE';

export type FactionId = 'faction_league' | 'neutral';

export type SectorNumber = 1 | 2 | 3;

export type GridSide = 'PLAYER' | 'ENEMY';

export type LaneIndex = 0 | 1 | 2;

export type RowIndex = 0 | 1;

export interface GridCoordinate {
  side: GridSide;
  lane: LaneIndex;
  row: RowIndex;
}

export interface RelativeTileCoordinate {
  lane: LaneIndex;
  row: RowIndex;
}

export type TargetingMode =
  | 'DIRECT_SAME_LANE'
  | 'DIRECT_ADJACENT_LANE'
  | 'INDIRECT_ANY'
  | 'INDIRECT_AOE_CROSS'
  | 'SELF'
  | 'ALLY_ANY'
  | 'ALLY_ADJACENT'
  | 'ALLY_ALL'
  | 'ENEMY_ANY'
  | 'LANE_SELECT'
  | 'TILE_ANY';

export type UnitTag =
  | 'ARMORED'
  | 'VEHICLE'
  | 'INFANTRY'
  | 'CREW'
  | 'ARTILLERY'
  | 'SUPPLY'
  | 'SUPPORT';

export type CardTag = UnitTag | 'UNIVERSAL' | 'STATUS';

export type DamageType = 'KINETIC' | 'EXPLOSIVE' | 'INCENDIARY';

export type TerrainType =
  | 'HARDPACK_ROAD'
  | 'SALT_FLATS'
  | 'DEEP_DUNES'
  | 'RAIDER_PASS';

export type NodeType =
  | 'NODE_SKIRMISH'
  | 'NODE_ELITE'
  | 'NODE_BOSS'
  | 'NODE_SETTLEMENT'
  | 'NODE_UNKNOWN'
  | 'NODE_BIVOUAC';

export type ResourceType = 'scrap' | 'fuel' | 'supplies' | 'ammo' | 'cargo';

export interface ResourceCost {
  ammo?: number;
  fuel?: number;
  supplies?: number;
  scrap?: number;
}
