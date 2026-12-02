import { describe, expect, it } from 'vitest';
import {
  generateSectorMap,
  getForwardSubpathsToNode,
  getReachableGraph,
  getRemainingNodeTypeCounts,
} from '../index';

describe('Headless Map Graph Queries (Reachability & Subpath Planning)', () => {
  it('marks every node and edge reachable from Staging Outpost s{sector}_start', () => {
    const map = generateSectorMap(1, 2026);
    const reachable = getReachableGraph(map, 's1_start');

    expect(reachable.nodeIds.size).toBe(map.nodes.length);
    expect(reachable.edgeIds.size).toBe(
      map.edges.length + map.entry_edges.length,
    );
    expect(reachable.nodeIds.has(map.boss_node_id)).toBe(true);
  });

  it('prunes bypassed branches when advancing into a mid-sector node', () => {
    const map = generateSectorMap(1, 2026);
    const firstNodeId = map.start_node_ids[0];
    expect(firstNodeId).toBeDefined();
    if (!firstNodeId) return;

    const reachable = getReachableGraph(map, firstNodeId);
    // Current node is included, sibling Row 1 nodes are excluded (bypassed)
    expect(reachable.nodeIds.has(firstNodeId)).toBe(true);
    for (const siblingId of map.start_node_ids.slice(1)) {
      expect(reachable.nodeIds.has(siblingId)).toBe(false);
    }
    // Boss must always remain reachable from every node
    expect(reachable.nodeIds.has(map.boss_node_id)).toBe(true);
  });

  it('traces exact forward subpaths from current position to a hovered future objective', () => {
    const map = generateSectorMap(2, 4242);
    const startId = 's2_start';

    // Target Boss: every node on at least one route to boss (all nodes in our 100%-connected DAG)
    const toBoss = getForwardSubpathsToNode(map, startId, map.boss_node_id);
    expect(toBoss.nodeIds.has(map.boss_node_id)).toBe(true);
    expect(toBoss.edgeIds.size).toBeGreaterThan(map.regular_rows);

    // Pick a Row 1 node, advance to it, and verify unreachable sibling returns empty subgraph
    const chosenRow1 = map.start_node_ids[0];
    const bypassedRow1 = map.start_node_ids[1];
    expect(chosenRow1).toBeDefined();
    expect(bypassedRow1).toBeDefined();
    if (!chosenRow1 || !bypassedRow1) return;

    const unreachableSubpath = getForwardSubpathsToNode(
      map,
      chosenRow1,
      bypassedRow1,
    );
    expect(unreachableSubpath.nodeIds.size).toBe(0);
    expect(unreachableSubpath.edgeIds.size).toBe(0);

    // Tracing from chosenRow1 to Boss must start at chosenRow1 and never traverse entry_edges
    const midToBoss = getForwardSubpathsToNode(
      map,
      chosenRow1,
      map.boss_node_id,
    );
    expect(midToBoss.nodeIds.has(chosenRow1)).toBe(true);
    expect(midToBoss.nodeIds.has(map.boss_node_id)).toBe(true);
    for (const entryEdge of map.entry_edges) {
      expect(midToBoss.edgeIds.has(entryEdge.id)).toBe(false);
    }
  });

  it('computes accurate remaining node type counts for the tactical legend', () => {
    const map = generateSectorMap(3, 7777);
    const fromStart = getRemainingNodeTypeCounts(map, 's3_start');
    const totalFromStart = Object.values(fromStart).reduce((a, b) => a + b, 0);

    expect(totalFromStart).toBe(map.nodes.length);
    expect(fromStart.NODE_BOSS).toBe(1);
    expect(fromStart.NODE_BIVOUAC).toBeGreaterThanOrEqual(3);
    expect(fromStart.NODE_SETTLEMENT).toBeGreaterThanOrEqual(2);

    // Advancing to a Row 1 node strictly reduces remaining count (at least Row 1 nodes excluded)
    const row1NodeId = map.start_node_ids[0];
    expect(row1NodeId).toBeDefined();
    if (!row1NodeId) return;

    const fromRow1 = getRemainingNodeTypeCounts(map, row1NodeId);
    const totalFromRow1 = Object.values(fromRow1).reduce((a, b) => a + b, 0);
    expect(totalFromRow1).toBeLessThan(totalFromStart);
    expect(fromRow1.NODE_BOSS).toBe(1);
  });
});
