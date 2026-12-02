import { useMemo, useRef, useState } from 'react';
import {
  getForwardSubpathsToNode,
  getReachableGraph,
  getRemainingNodeTypeCounts,
} from '../engine/map';
import { useGameStore } from '../store/useGameStore';
import type { NodeType } from '../types';
import { MapCanvas, type MapCanvasHandle } from './map/MapCanvas';
import { MapLegendPanel } from './map/MapLegendPanel';
import { MapNodeTooltip, type HoveredMapTarget } from './map/MapNodeTooltip';

export function MapScreen() {
  const run = useGameStore((s) => s.run);
  const sectorMap = useGameStore((s) => s.sectorMap);
  const visitedNodeIds = useGameStore((s) => s.visitedNodeIds);
  const visitedEdgeIds = useGameStore((s) => s.visitedEdgeIds);
  const getAvailableEdges = useGameStore((s) => s.getAvailableEdges);
  const travelToNode = useGameStore((s) => s.travelToNode);
  const resetRun = useGameStore((s) => s.resetRun);

  const canvasRef = useRef<MapCanvasHandle | null>(null);
  const [hoveredTarget, setHoveredTarget] = useState<HoveredMapTarget | null>(
    null,
  );
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [highlightedLegendType, setHighlightedLegendType] =
    useState<NodeType | null>(null);

  const availableEdges = getAvailableEdges();
  const availableEdgeByTarget = useMemo(
    () => new Map(availableEdges.map((edge) => [edge.to_node_id, edge])),
    [availableEdges],
  );

  const reachable = useMemo(
    () => getReachableGraph(sectorMap, run.current_node_id),
    [sectorMap, run.current_node_id],
  );

  const remainingCounts = useMemo(
    () => getRemainingNodeTypeCounts(sectorMap, run.current_node_id),
    [sectorMap, run.current_node_id],
  );

  const hoveredSubpath = useMemo(() => {
    if (!hoveredTarget) {
      return { nodeIds: new Set<string>(), edgeIds: new Set<string>() };
    }
    return getForwardSubpathsToNode(
      sectorMap,
      run.current_node_id,
      hoveredTarget.node.id,
    );
  }, [sectorMap, run.current_node_id, hoveredTarget]);

  const handleRerollSeed = () => {
    const nextSeed = ((sectorMap.seed * 1103515245 + 12345) >>> 0) % 90000 + 1000;
    setHoveredTarget(null);
    setHoveredEdgeId(null);
    resetRun(nextSeed);
  };

  return (
    <main className="mx-auto flex max-w-[1400px] flex-col gap-4 px-3 py-3 sm:px-4 lg:flex-row lg:items-start">
      <MapCanvas
        canvasRef={canvasRef}
        sectorMap={sectorMap}
        currentNodeId={run.current_node_id}
        visitedNodeIds={visitedNodeIds}
        visitedEdgeIds={visitedEdgeIds}
        availableEdges={availableEdges}
        reachable={reachable}
        hoveredSubpath={hoveredSubpath}
        highlightedLegendType={highlightedLegendType}
        hoveredEdgeId={hoveredEdgeId}
        onHoverTarget={setHoveredTarget}
        onHoverEdge={setHoveredEdgeId}
        onTravel={travelToNode}
      />

      <MapLegendPanel
        run={run}
        sectorMap={sectorMap}
        availableEdges={availableEdges}
        remainingCounts={remainingCounts}
        highlightedLegendType={highlightedLegendType}
        hoveredEdgeId={hoveredEdgeId}
        onHoverLegendType={setHighlightedLegendType}
        onHoverEdge={setHoveredEdgeId}
        onTravel={travelToNode}
        onCenterConvoy={() => canvasRef.current?.scrollToCurrent()}
        onInspectBoss={() => canvasRef.current?.scrollToBoss()}
        onRerollSeed={handleRerollSeed}
      />

      <MapNodeTooltip
        target={hoveredTarget}
        run={run}
        isCurrent={
          hoveredTarget !== null &&
          hoveredTarget.node.id === run.current_node_id
        }
        isVisited={
          hoveredTarget !== null &&
          visitedNodeIds.includes(hoveredTarget.node.id)
        }
        isReachable={
          hoveredTarget !== null &&
          reachable.nodeIds.has(hoveredTarget.node.id)
        }
        availableEdge={
          hoveredTarget
            ? availableEdgeByTarget.get(hoveredTarget.node.id)
            : undefined
        }
      />
    </main>
  );
}
