import type { NodeType, SectorNumber, TerrainType } from '../../types';
import { createSeededRng, pickWeighted, type Rng } from '../combat/rng';
import {
  SECTOR_CONFIGS,
  type MapEdge,
  type MapNode,
  type SectorMap,
} from './types';

const TERRAIN_WEIGHTS: Array<{ terrain: TerrainType; weight: number }> = [
  { terrain: 'HARDPACK_ROAD', weight: 25 },
  { terrain: 'SALT_FLATS', weight: 35 },
  { terrain: 'DEEP_DUNES', weight: 20 },
  { terrain: 'RAIDER_PASS', weight: 20 },
];

function rollNodeType(row: number, rng: Rng): NodeType {
  // Base distribution weights:
  // SKIRMISH: 40%, UNKNOWN: 25%, SETTLEMENT: 12%, ELITE: 13% (row 4+ only), BIVOUAC: 10%
  const pool: Array<{ type: NodeType; weight: number }> = [
    { type: 'NODE_SKIRMISH', weight: 40 },
    { type: 'NODE_UNKNOWN', weight: 25 },
    { type: 'NODE_SETTLEMENT', weight: 12 },
    { type: 'NODE_BIVOUAC', weight: 10 },
  ];

  if (row >= 4) {
    pool.push({ type: 'NODE_ELITE', weight: 13 });
  }

  return pickWeighted(pool, rng).type;
}

function rollTerrain(rng: Rng): TerrainType {
  return pickWeighted(TERRAIN_WEIGHTS, rng).terrain;
}

function makeNodeId(sector: SectorNumber, row: number, col: number): string {
  return `s${sector}_r${row}_c${col}`;
}

/**
 * Generates a deterministic, non-crossing DAG sector map for Sectors 1-3:
 * - Sector 1: 10 rows + Boss
 * - Sector 2: 11 rows + Boss
 * - Sector 3: 12 rows + Boss
 * - 3-4 columns per regular row; each node connects to 1-2 nodes in the next row.
 * - Guarantees >= 1 SETTLEMENT in rows 3-5, >= 1 SETTLEMENT in rows 7-9,
 *   0 ELITE before row 4, and >= 1 BIVOUAC on the row immediately preceding the Boss.
 */
export function generateSectorMap(
  sector: SectorNumber,
  seed: number,
): SectorMap {
  const config = SECTOR_CONFIGS[sector];
  const rng = createSeededRng(seed);
  const regularRows = config.regular_rows;
  const bossRow = regularRows + 1;

  // 1. Create rows of nodes (rows 1..regularRows have 3 or 4 columns)
  const rows: MapNode[][] = [];
  for (let row = 1; row <= regularRows; row += 1) {
    const colCount = rng.next() < 0.5 ? 3 : 4;
    const rowNodes: MapNode[] = [];
    for (let col = 0; col < colCount; col += 1) {
      rowNodes.push({
        id: makeNodeId(sector, row, col),
        sector,
        row,
        col,
        type: rollNodeType(row, rng),
        outgoing_edges: [],
      });
    }
    rows.push(rowNodes);
  }

  // 2. Enforce structural guarantees
  // Guarantee at least 1 SETTLEMENT in rows 3-5
  const hasSettlementEarly = rows
    .slice(2, 5)
    .some((r) => r.some((n) => n.type === 'NODE_SETTLEMENT'));
  if (!hasSettlementEarly) {
    const targetRowIdx = 2 + Math.floor(rng.next() * 3); // rows 3..5 (0-based 2..4)
    const targetRow = rows[targetRowIdx];
    if (targetRow && targetRow.length > 0) {
      const targetCol = Math.floor(rng.next() * targetRow.length);
      const node = targetRow[targetCol];
      if (node) {
        node.type = 'NODE_SETTLEMENT';
      }
    }
  }

  // Guarantee at least 1 SETTLEMENT in rows 7-9
  const hasSettlementLate = rows
    .slice(6, 9)
    .some((r) => r.some((n) => n.type === 'NODE_SETTLEMENT'));
  if (!hasSettlementLate) {
    const targetRowIdx = 6 + Math.floor(rng.next() * 3); // rows 7..9 (0-based 6..8)
    const targetRow = rows[targetRowIdx];
    if (targetRow && targetRow.length > 0) {
      const targetCol = Math.floor(rng.next() * targetRow.length);
      const node = targetRow[targetCol];
      if (node) {
        node.type = 'NODE_SETTLEMENT';
      }
    }
  }

  // Guarantee BIVOUAC on the row immediately preceding the Boss (all nodes on pre-boss row or at least one;
  // setting every pre-boss node to NODE_BIVOUAC guarantees every path hits a Bivouac before the Boss).
  const preBossRow = rows[regularRows - 1];
  if (preBossRow) {
    for (const node of preBossRow) {
      node.type = 'NODE_BIVOUAC';
    }
  }

  // 3. Create Boss node on row regularRows + 1
  const bossNode: MapNode = {
    id: `s${sector}_boss`,
    sector,
    row: bossRow,
    col: 0,
    type: 'NODE_BOSS',
    outgoing_edges: [],
  };

  // 4. Connect adjacent rows with non-crossing monotonic edges (1-2 outgoing per node)
  const allEdges: MapEdge[] = [];

  for (let r = 0; r < rows.length - 1; r += 1) {
    const currentRow = rows[r]!;
    const nextRow = rows[r + 1]!;
    const M = currentRow.length;
    const K = nextRow.length;

    const anchors: number[] = [];
    for (let i = 0; i < M; i += 1) {
      anchors.push(Math.min(K - 1, Math.floor((i * K) / M)));
    }

    for (let i = 0; i < M; i += 1) {
      const fromNode = currentRow[i]!;
      const start = anchors[i]!;
      const nextAnchor = i === M - 1 ? K - 1 : anchors[i + 1]!;

      const targetCols = new Set<number>();
      targetCols.add(start);

      // Ensure full coverage of nextRow without crossing
      if (i === M - 1) {
        targetCols.add(K - 1);
      } else if (nextAnchor > start + 1) {
        targetCols.add(start + 1);
      }

      // Optionally add a second non-crossing branch if node currently has 1 edge
      if (targetCols.size === 1) {
        const candidate = start + 1;
        if (candidate <= nextAnchor && candidate < K && rng.next() < 0.45) {
          targetCols.add(candidate);
        }
      }

      const sortedTargets = [...targetCols].sort((a, b) => a - b);
      for (const targetCol of sortedTargets) {
        const toNode = nextRow[targetCol]!;
        const edge: MapEdge = {
          id: `${fromNode.id}__${toNode.id}`,
          from_node_id: fromNode.id,
          to_node_id: toNode.id,
          terrain: rollTerrain(rng),
        };
        fromNode.outgoing_edges.push(edge);
        allEdges.push(edge);
      }
    }
  }

  // 5. Connect all nodes on pre-boss row directly to Boss node
  if (preBossRow) {
    for (const fromNode of preBossRow) {
      const edge: MapEdge = {
        id: `${fromNode.id}__${bossNode.id}`,
        from_node_id: fromNode.id,
        to_node_id: bossNode.id,
        terrain: rollTerrain(rng),
      };
      fromNode.outgoing_edges.push(edge);
      allEdges.push(edge);
    }
  }

  const allNodes: MapNode[] = [...rows.flat(), bossNode];
  const startNodeIds = (rows[0] ?? []).map((n) => n.id);

  return {
    sector,
    name: config.name,
    seed,
    regular_rows: regularRows,
    boss_row: bossRow,
    nodes: allNodes,
    edges: allEdges,
    start_node_ids: startNodeIds,
    boss_node_id: bossNode.id,
  };
}

export function getMapNode(map: SectorMap, nodeId: string): MapNode | undefined {
  return map.nodes.find((n) => n.id === nodeId);
}

export function getOutgoingEdges(map: SectorMap, nodeId: string): MapEdge[] {
  return getMapNode(map, nodeId)?.outgoing_edges ?? [];
}
