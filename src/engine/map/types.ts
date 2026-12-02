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
  /** Deterministic lateral Bezier sway in normalized chart units (-0.04..0.04). Always populated by generateSectorMap. */
  curve_offset?: number;
}

export interface MapNode {
  id: string;
  sector: SectorNumber;
  /** 1-indexed row: 1..regular_rows for regular rows, regular_rows + 1 for Boss. */
  row: number;
  /** 0-indexed column within the row. */
  col: number;
  /** Deterministic normalized horizontal coordinate on the chart (0.12..0.88). Always populated by generateSectorMap. */
  x?: number;
  /** Deterministic normalized vertical jitter within the row band (-0.18..0.18). Always populated by generateSectorMap. */
  y_jitter?: number;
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
  /** Deterministic edges from the Staging Outpost (s{sector}_start) into Row 1 nodes. */
  entry_edges: MapEdge[];
  start_node_ids: string[];
  boss_node_id: string;
}

export interface MapSubgraph {
  nodeIds: Set<string>;
  edgeIds: Set<string>;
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
