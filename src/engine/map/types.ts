import type { NodeType, SectorNumber, TerrainType } from '../../types';

export interface TerrainConfig {
  id: TerrainType;
  name: string;
  fuel_mult: number;
  scrap_mult: number;
  ambush_delta: number;
}

export const TERRAIN_CONFIGS: Record<TerrainType, TerrainConfig> = {
  HARDPACK_ROAD: {
    id: 'HARDPACK_ROAD',
    name: 'Hardpack Road',
    fuel_mult: 0.5,
    scrap_mult: 1.0,
    ambush_delta: 0,
  },
  SALT_FLATS: {
    id: 'SALT_FLATS',
    name: 'Salt Flats',
    fuel_mult: 1.0,
    scrap_mult: 1.0,
    ambush_delta: 0,
  },
  DEEP_DUNES: {
    id: 'DEEP_DUNES',
    name: 'Deep Dunes',
    fuel_mult: 1.5,
    scrap_mult: 1.0,
    ambush_delta: -0.1,
  },
  RAIDER_PASS: {
    id: 'RAIDER_PASS',
    name: 'Raider Pass',
    fuel_mult: 0.75,
    scrap_mult: 1.2,
    ambush_delta: 0.15,
  },
};

export interface SectorConfig {
  sector: SectorNumber;
  name: string;
  regular_rows: number;
  boss_encounter_id: string;
}

export const SECTOR_CONFIGS: Record<SectorNumber, SectorConfig> = {
  1: {
    sector: 1,
    name: 'The Rust-Flats',
    regular_rows: 10,
    boss_encounter_id: 'boss_s1_tollgate',
  },
  2: {
    sector: 2,
    name: 'The Ash-Canyons',
    regular_rows: 11,
    boss_encounter_id: 'boss_s2_warrig',
  },
  3: {
    sector: 3,
    name: 'The Sun-Approach',
    regular_rows: 12,
    boss_encounter_id: 'boss_s3_heliopolis',
  },
};

export interface MapEdge {
  id: string;
  from_node_id: string;
  to_node_id: string;
  terrain: TerrainType;
}

export interface MapNode {
  id: string;
  sector: SectorNumber;
  /** 1-indexed row: 1..regular_rows for regular rows, regular_rows + 1 for Boss. */
  row: number;
  /** 0-indexed column within the row. */
  col: number;
  type: NodeType;
  outgoing_edges: MapEdge[];
}

export interface SectorMap {
  sector: SectorNumber;
  name: string;
  seed: number;
  regular_rows: number;
  boss_row: number;
  nodes: MapNode[];
  edges: MapEdge[];
  start_node_ids: string[];
  boss_node_id: string;
}

export interface NodeEntryResolution {
  node_id: string;
  node_type: NodeType;
  next_phase:
    | 'COMBAT_STATE'
    | 'SETTLEMENT_STATE'
    | 'EVENT_STATE'
    | 'BIVOUAC_STATE';
  encounter_id?: string;
  event_id?: string;
  bounty_ambush_triggered: boolean;
  bounty_ambush_chance: number;
}
