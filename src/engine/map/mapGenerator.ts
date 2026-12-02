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

const ANTI_REPEAT_NODE_TYPES: ReadonlySet<NodeType> = new Set<NodeType>([
  'NODE_SETTLEMENT',
  'NODE_BIVOUAC',
  'NODE_ELITE',
]);

const ANTI_SIBLING_DUPLICATE_TYPES: ReadonlySet<NodeType> = new Set<NodeType>([
  'NODE_SETTLEMENT',
  'NODE_BIVOUAC',
]);

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function rollNodeType(row: number, rng: Rng): NodeType {
  // Base distribution weights from docs/map_architecture_encounter_catalog.md:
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

function rollCurveOffset(rng: Rng): number {
  return round4((rng.next() * 2 - 1) * 0.036);
}

function makeNodeId(sector: SectorNumber, row: number, col: number): string {
  return `s${sector}_r${row}_c${col}`;
}

/**
 * Generates deterministic, strictly left-to-right ordered horizontal coordinates
 * with organic cartographic jitter and guaranteed minimum node separation.
 */
function generateRowHorizontalCoords(colCount: number, rng: Rng): number[] {
  const minX = 0.14;
  const maxX = 0.86;
  const span = maxX - minX;
  const slotWidth = span / colCount;
  const maxJitter = slotWidth * 0.24;
  const minGap = 0.13;

  const coords: number[] = [];
  for (let col = 0; col < colCount; col += 1) {
    const center = minX + (col + 0.5) * slotWidth;
    const jitter = (rng.next() * 2 - 1) * maxJitter;
    const raw = Math.max(minX, Math.min(maxX, center + jitter));
    coords.push(raw);
  }

  // Forward pass: guarantee strictly increasing separation
  for (let i = 1; i < coords.length; i += 1) {
    const prev = coords[i - 1];
    const curr = coords[i];
    if (prev !== undefined && curr !== undefined && curr < prev + minGap) {
      coords[i] = prev + minGap;
    }
  }

  // Backward pass: clamp within maxX while preserving minimum separation
  const lastIdx = coords.length - 1;
  const lastVal = coords[lastIdx];
  if (lastVal !== undefined && lastVal > maxX) {
    coords[lastIdx] = maxX;
    for (let i = lastIdx - 1; i >= 0; i -= 1) {
      const next = coords[i + 1];
      const curr = coords[i];
      if (next !== undefined && curr !== undefined && curr > next - minGap) {
        coords[i] = Math.max(minX, next - minGap);
      }
    }
  }

  return coords.map(round4);
}

function shuffleIndices(count: number, rng: Rng): number[] {
  const arr = Array.from({ length: count }, (_, idx) => idx);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = arr[i];
    const swapVal = arr[j];
    if (tmp !== undefined && swapVal !== undefined) {
      arr[i] = swapVal;
      arr[j] = tmp;
    }
  }
  return arr;
}

function getSetBounds(values: ReadonlySet<number>): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max };
}

/**
 * Builds a planar, strictly non-crossing bipartite adjacency between M nodes on row r
 * and K nodes on row r + 1 (M, K in {3, 4}):
 * - Every source connects to 1..2 targets.
 * - Every target has >= 1 incoming edge (100% reachability).
 * - Zero edge crossings: minTarget(i) >= maxTarget(i - 1) for all i >= 1.
 * - Supports left-leaning, straight, and right-leaning forks/merges & diagonal drift.
 */
function buildNonCrossingRowLinks(
  sourceCount: number,
  targetCount: number,
  rng: Rng,
): number[][] {
  const targets: Array<Set<number>> = Array.from(
    { length: sourceCount },
    () => new Set<number>(),
  );

  // Phase A: Coverage backbone (zero crossings, full target coverage, outDegree in 1..2)
  if (sourceCount === targetCount) {
    for (let i = 0; i < sourceCount; i += 1) {
      targets[i]?.add(i);
    }
  } else if (sourceCount < targetCount) {
    // M = 3, K = 4: choose a random column s in [0..M-1] to split across (s, s + 1)
    const splitCol = Math.floor(rng.next() * sourceCount);
    for (let i = 0; i < sourceCount; i += 1) {
      const set = targets[i];
      if (!set) continue;
      if (i < splitCol) {
        set.add(i);
      } else if (i === splitCol) {
        set.add(i);
        set.add(i + 1);
      } else {
        set.add(i + 1);
      }
    }
  } else {
    // M = 4, K = 3: choose a random adjacent pair (m, m + 1) to merge onto target m
    const mergeCol = Math.floor(rng.next() * targetCount);
    for (let i = 0; i < sourceCount; i += 1) {
      const set = targets[i];
      if (!set) continue;
      if (i <= mergeCol) {
        set.add(i);
      } else if (i === mergeCol + 1) {
        set.add(mergeCol);
      } else {
        set.add(i - 1);
      }
    }
  }

  // Helper to verify whether setting source `idx` to `candidateSet` preserves non-crossing
  const isNonCrossing = (idx: number, candidateSet: ReadonlySet<number>): boolean => {
    const { min, max } = getSetBounds(candidateSet);
    if (idx > 0) {
      const leftSet = targets[idx - 1];
      if (leftSet && min < getSetBounds(leftSet).max) {
        return false;
      }
    }
    if (idx < sourceCount - 1) {
      const rightSet = targets[idx + 1];
      if (rightSet && max > getSetBounds(rightSet).min) {
        return false;
      }
    }
    return true;
  };

  // Phase B: Add organic left-leaning and right-leaning branches (outDegree 1 -> 2)
  const order = shuffleIndices(sourceCount, rng);
  for (const i of order) {
    const set = targets[i];
    if (!set || set.size !== 1) {
      continue;
    }
    const currentTarget = [...set][0];
    if (currentTarget === undefined) {
      continue;
    }

    const candidates: number[] = [];
    for (const delta of [-1, 1]) {
      const cand = currentTarget + delta;
      if (cand < 0 || cand >= targetCount || set.has(cand)) {
        continue;
      }
      const proposed = new Set<number>([currentTarget, cand]);
      if (isNonCrossing(i, proposed)) {
        candidates.push(cand);
      }
    }

    if (candidates.length > 0 && rng.next() < 0.56) {
      const picked = candidates[Math.floor(rng.next() * candidates.length)];
      if (picked !== undefined) {
        set.add(picked);
      }
    }
  }

  // Phase C: Optional single-edge diagonal drift when old target stays covered (inDegree >= 2)
  const inDegree = new Array<number>(targetCount).fill(0);
  for (const set of targets) {
    for (const t of set) {
      inDegree[t] = (inDegree[t] ?? 0) + 1;
    }
  }

  const driftOrder = shuffleIndices(sourceCount, rng);
  for (const i of driftOrder) {
    const set = targets[i];
    if (!set || set.size !== 1) {
      continue;
    }
    const currentTarget = [...set][0];
    if (currentTarget === undefined || (inDegree[currentTarget] ?? 0) < 2) {
      continue;
    }

    const shiftCandidates: number[] = [];
    for (const delta of [-1, 1]) {
      const cand = currentTarget + delta;
      if (cand < 0 || cand >= targetCount) {
        continue;
      }
      const proposed = new Set<number>([cand]);
      if (isNonCrossing(i, proposed)) {
        shiftCandidates.push(cand);
      }
    }

    if (shiftCandidates.length > 0 && rng.next() < 0.35) {
      const picked =
        shiftCandidates[Math.floor(rng.next() * shiftCandidates.length)];
      if (picked !== undefined) {
        set.delete(currentTarget);
        set.add(picked);
        inDegree[currentTarget] = (inDegree[currentTarget] ?? 1) - 1;
        inDegree[picked] = (inDegree[picked] ?? 0) + 1;
      }
    }
  }

  return targets.map((set) => [...set].sort((a, b) => a - b));
}

function getRowNodesByRange(
  rows: MapNode[][],
  minRow1Indexed: number,
  maxRow1Indexed: number,
): MapNode[] {
  const result: MapNode[] = [];
  for (let r = minRow1Indexed - 1; r <= maxRow1Indexed - 1; r += 1) {
    const rowNodes = rows[r];
    if (rowNodes) {
      result.push(...rowNodes);
    }
  }
  return result;
}

/**
 * Generates a deterministic, non-crossing DAG sector map for Sectors 1-3:
 * - Sector 1: 10 rows + Boss
 * - Sector 2: 11 rows + Boss
 * - Sector 3: 12 rows + Boss
 * - 3-4 columns per regular row; each node connects to 1-2 nodes in the next row.
 * - Guarantees >= 1 SETTLEMENT in rows 3-5, >= 1 SETTLEMENT in rows 7-9,
 *   0 ELITE before row 4, and BIVOUAC on the row immediately preceding the Boss.
 * - Includes deterministic organic cartographic coordinates (x, y_jitter),
 *   edge Bezier curve offsets, and Staging Outpost entry edges.
 */
export function generateSectorMap(
  sector: SectorNumber,
  seed: number,
): SectorMap {
  const config = SECTOR_CONFIGS[sector];
  const rng = createSeededRng(seed);
  const regularRows = config.regular_rows;
  const bossRow = regularRows + 1;

  // 1. Create rows of nodes (rows 1..regularRows have 3 or 4 columns) with organic coordinates
  const rows: MapNode[][] = [];
  for (let row = 1; row <= regularRows; row += 1) {
    const colCount = rng.next() < 0.5 ? 3 : 4;
    const xCoords = generateRowHorizontalCoords(colCount, rng);
    const rowNodes: MapNode[] = [];

    for (let col = 0; col < colCount; col += 1) {
      const x = xCoords[col] ?? round4(0.14 + ((col + 0.5) * 0.72) / colCount);
      const yJitter = round4((rng.next() * 2 - 1) * 0.16);
      rowNodes.push({
        id: makeNodeId(sector, row, col),
        sector,
        row,
        col,
        x,
        y_jitter: yJitter,
        type: rollNodeType(row, rng),
        outgoing_edges: [],
      });
    }
    rows.push(rowNodes);
  }

  // 2. Create Boss node on row regularRows + 1
  const bossNode: MapNode = {
    id: `s${sector}_boss`,
    sector,
    row: bossRow,
    col: 0,
    x: 0.5,
    y_jitter: 0,
    type: 'NODE_BOSS',
    outgoing_edges: [],
  };

  // 3. Connect adjacent rows with organic non-crossing planar edges (1-2 outgoing per node)
  const allEdges: MapEdge[] = [];
  const incomingParentTypes = new Map<string, Set<NodeType>>();

  for (let r = 0; r < rows.length - 1; r += 1) {
    const currentRow = rows[r];
    const nextRow = rows[r + 1];
    if (!currentRow || !nextRow) {
      continue;
    }

    const rowLinks = buildNonCrossingRowLinks(
      currentRow.length,
      nextRow.length,
      rng,
    );

    for (let i = 0; i < currentRow.length; i += 1) {
      const fromNode = currentRow[i];
      const targetCols = rowLinks[i];
      if (!fromNode || !targetCols) {
        continue;
      }

      for (const targetCol of targetCols) {
        const toNode = nextRow[targetCol];
        if (!toNode) {
          continue;
        }
        const edge: MapEdge = {
          id: `${fromNode.id}__${toNode.id}`,
          from_node_id: fromNode.id,
          to_node_id: toNode.id,
          terrain: rollTerrain(rng),
          curve_offset: rollCurveOffset(rng),
        };
        fromNode.outgoing_edges.push(edge);
        allEdges.push(edge);
      }
    }
  }

  // 4. Anti-clumping pass on rows 1..regularRows - 1 (soft bounded rerolls respecting weights)
  for (let r = 0; r < rows.length - 1; r += 1) {
    const currentRow = rows[r];
    const nextRow = rows[r + 1];
    if (!currentRow || !nextRow) {
      continue;
    }

    // Track parent types flowing into each node of nextRow
    for (const fromNode of currentRow) {
      for (const edge of fromNode.outgoing_edges) {
        let parents = incomingParentTypes.get(edge.to_node_id);
        if (!parents) {
          parents = new Set<NodeType>();
          incomingParentTypes.set(edge.to_node_id, parents);
        }
        parents.add(fromNode.type);
      }
    }

    // Skip pre-boss row because every node there is guaranteed NODE_BIVOUAC
    if (r + 1 === regularRows - 1) {
      continue;
    }

    // Avoid back-to-back SETTLEMENT / BIVOUAC / ELITE along consecutive edges
    for (const child of nextRow) {
      const parentTypes = incomingParentTypes.get(child.id);
      if (!parentTypes) {
        continue;
      }
      let attempts = 0;
      while (
        ANTI_REPEAT_NODE_TYPES.has(child.type) &&
        parentTypes.has(child.type) &&
        attempts < 6
      ) {
        child.type = rollNodeType(child.row, rng);
        attempts += 1;
      }
    }

    // Encourage distinct sibling choices when a parent forks into 2 targets
    for (const fromNode of currentRow) {
      if (fromNode.outgoing_edges.length !== 2) {
        continue;
      }
      const firstEdge = fromNode.outgoing_edges[0];
      const secondEdge = fromNode.outgoing_edges[1];
      if (!firstEdge || !secondEdge) {
        continue;
      }
      const leftChild = nextRow.find((n) => n.id === firstEdge.to_node_id);
      const rightChild = nextRow.find((n) => n.id === secondEdge.to_node_id);
      if (
        leftChild &&
        rightChild &&
        leftChild.type === rightChild.type &&
        ANTI_SIBLING_DUPLICATE_TYPES.has(rightChild.type)
      ) {
        const rightParentTypes = incomingParentTypes.get(rightChild.id);
        for (let attempt = 0; attempt < 4; attempt += 1) {
          const candidate = rollNodeType(rightChild.row, rng);
          const clashesParent =
            ANTI_REPEAT_NODE_TYPES.has(candidate) &&
            (rightParentTypes?.has(candidate) ?? false);
          if (candidate !== leftChild.type && !clashesParent) {
            rightChild.type = candidate;
            break;
          }
        }
      }
    }
  }

  // 5. Enforce hard structural guarantees from docs/map_architecture_encounter_catalog.md
  // Guarantee at least 1 SETTLEMENT in rows 3-5
  const earlyWindow = getRowNodesByRange(rows, 3, 5);
  if (!earlyWindow.some((n) => n.type === 'NODE_SETTLEMENT') && earlyWindow.length > 0) {
    const chosen = earlyWindow[Math.floor(rng.next() * earlyWindow.length)];
    if (chosen) {
      chosen.type = 'NODE_SETTLEMENT';
    }
  }

  // Guarantee at least 1 SETTLEMENT in rows 7-9
  const lateWindow = getRowNodesByRange(rows, 7, 9);
  if (!lateWindow.some((n) => n.type === 'NODE_SETTLEMENT') && lateWindow.length > 0) {
    const chosen = lateWindow[Math.floor(rng.next() * lateWindow.length)];
    if (chosen) {
      chosen.type = 'NODE_SETTLEMENT';
    }
  }

  // Guarantee BIVOUAC on the row immediately preceding the Boss
  const preBossRow = rows[regularRows - 1];
  if (preBossRow) {
    for (const node of preBossRow) {
      node.type = 'NODE_BIVOUAC';
    }
  }

  // 6. Connect all nodes on pre-boss row directly to Boss node
  if (preBossRow) {
    for (const fromNode of preBossRow) {
      const edge: MapEdge = {
        id: `${fromNode.id}__${bossNode.id}`,
        from_node_id: fromNode.id,
        to_node_id: bossNode.id,
        terrain: rollTerrain(rng),
        curve_offset: rollCurveOffset(rng),
      };
      fromNode.outgoing_edges.push(edge);
      allEdges.push(edge);
    }
  }

  // 7. Build deterministic entry edges from Staging Outpost (s{sector}_start) into Row 1
  const firstRow = rows[0] ?? [];
  const startNodeId = `s${sector}_start`;
  const entryEdges: MapEdge[] = firstRow.map((node, idx) => ({
    id: `entry_${node.id}`,
    from_node_id: startNodeId,
    to_node_id: node.id,
    terrain: idx % 2 === 0 ? 'HARDPACK_ROAD' : rollTerrain(rng),
    curve_offset: rollCurveOffset(rng),
  }));

  const allNodes: MapNode[] = [...rows.flat(), bossNode];
  const startNodeIds = firstRow.map((n) => n.id);

  return {
    sector,
    name: config.name,
    seed,
    regular_rows: regularRows,
    boss_row: bossRow,
    nodes: allNodes,
    edges: allEdges,
    entry_edges: entryEdges,
    start_node_ids: startNodeIds,
    boss_node_id: bossNode.id,
  };
}

export function getMapNode(map: SectorMap, nodeId: string): MapNode | undefined {
  return map.nodes.find((n) => n.id === nodeId);
}

export function getOutgoingEdges(map: SectorMap, nodeId: string): MapEdge[] {
  if (nodeId === `s${map.sector}_start`) {
    return map.entry_edges;
  }
  return getMapNode(map, nodeId)?.outgoing_edges ?? [];
}
