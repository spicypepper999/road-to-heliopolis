import type { NodeType } from '../../types';
import { getOutgoingEdges } from './mapGenerator';
import type { MapEdge, MapSubgraph, SectorMap } from './types';

/**
 * Returns all future nodes and edges reachable via forward traversal
 * from `currentNodeId` (including `s{sector}_start` entry edges).
 * Note: `currentNodeId` itself is NOT included in `nodeIds` when it is the virtual start id,
 * and for actual map nodes `nodeIds` contains `currentNodeId` plus all forward descendants.
 */
export function getReachableGraph(
  map: SectorMap,
  currentNodeId: string,
): MapSubgraph {
  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();
  const queue: string[] = [];

  const isVirtualStart = currentNodeId === `s${map.sector}_start`;
  if (isVirtualStart) {
    for (const edge of map.entry_edges) {
      edgeIds.add(edge.id);
      if (!nodeIds.has(edge.to_node_id)) {
        nodeIds.add(edge.to_node_id);
        queue.push(edge.to_node_id);
      }
    }
  } else {
    const startNode = map.nodes.find((n) => n.id === currentNodeId);
    if (!startNode) {
      return { nodeIds, edgeIds };
    }
    nodeIds.add(currentNodeId);
    queue.push(currentNodeId);
  }

  let head = 0;
  while (head < queue.length) {
    const currId = queue[head];
    head += 1;
    if (!currId) {
      continue;
    }
    const outgoing = getOutgoingEdges(map, currId);
    for (const edge of outgoing) {
      edgeIds.add(edge.id);
      if (!nodeIds.has(edge.to_node_id)) {
        nodeIds.add(edge.to_node_id);
        queue.push(edge.to_node_id);
      }
    }
  }

  return { nodeIds, edgeIds };
}

/**
 * Computes the union of all valid forward routes from `currentNodeId` to `targetNodeId`.
 * Returns empty sets if `targetNodeId` is not reachable from `currentNodeId`.
 */
export function getForwardSubpathsToNode(
  map: SectorMap,
  currentNodeId: string,
  targetNodeId: string,
): MapSubgraph {
  const reachable = getReachableGraph(map, currentNodeId);
  if (!reachable.nodeIds.has(targetNodeId)) {
    return { nodeIds: new Set<string>(), edgeIds: new Set<string>() };
  }

  // Build reverse adjacency restricted to reachable edges
  const reverseEdges = new Map<string, MapEdge[]>();
  const addReverseEdge = (edge: MapEdge) => {
    if (!reachable.edgeIds.has(edge.id)) {
      return;
    }
    let list = reverseEdges.get(edge.to_node_id);
    if (!list) {
      list = [];
      reverseEdges.set(edge.to_node_id, list);
    }
    list.push(edge);
  };

  for (const edge of map.entry_edges) {
    addReverseEdge(edge);
  }
  for (const edge of map.edges) {
    addReverseEdge(edge);
  }

  const nodeIds = new Set<string>([targetNodeId]);
  const edgeIds = new Set<string>();
  const queue: string[] = [targetNodeId];

  let head = 0;
  while (head < queue.length) {
    const curr = queue[head];
    head += 1;
    if (!curr || curr === currentNodeId) {
      continue;
    }
    const incoming = reverseEdges.get(curr) ?? [];
    for (const edge of incoming) {
      edgeIds.add(edge.id);
      if (!nodeIds.has(edge.from_node_id)) {
        nodeIds.add(edge.from_node_id);
        queue.push(edge.from_node_id);
      }
    }
  }

  return { nodeIds, edgeIds };
}

/**
 * Counts how many reachable future nodes of each `NodeType` remain in the sector
 * (excluding the player's current node).
 */
export function getRemainingNodeTypeCounts(
  map: SectorMap,
  currentNodeId: string,
): Record<NodeType, number> {
  const counts: Record<NodeType, number> = {
    NODE_SKIRMISH: 0,
    NODE_ELITE: 0,
    NODE_BOSS: 0,
    NODE_SETTLEMENT: 0,
    NODE_UNKNOWN: 0,
    NODE_BIVOUAC: 0,
  };

  const { nodeIds } = getReachableGraph(map, currentNodeId);
  for (const node of map.nodes) {
    if (node.id === currentNodeId) {
      continue;
    }
    if (nodeIds.has(node.id)) {
      counts[node.type] += 1;
    }
  }

  return counts;
}
