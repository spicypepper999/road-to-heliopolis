import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  const activeEventId = useGameStore((s) => s.activeEventId);
  const sectorMap = useGameStore((s) => s.sectorMap);
  const visitedNodeIds = useGameStore((s) => s.visitedNodeIds);
  const visitedEdgeIds = useGameStore((s) => s.visitedEdgeIds);
  const getAvailableEdges = useGameStore((s) => s.getAvailableEdges);
  const travelToNode = useGameStore((s) => s.travelToNode);

  const canvasRef = useRef<MapCanvasHandle | null>(null);
  const [hoveredTarget, setHoveredTarget] = useState<HoveredMapTarget | null>(
    null,
  );
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [highlightedLegendType, setHighlightedLegendType] =
    useState<NodeType | null>(null);

  const isMapInteractive = run.phase === 'MAP_NAVIGATION' && activeEventId === null;

  useEffect(() => {
    if (!isMapInteractive) {
      setHoveredTarget(null);
      setHoveredEdgeId(null);
    }
  }, [isMapInteractive, run.current_node_id]);

  const availableEdges = useMemo(
    () => getAvailableEdges(),
    // Recompute only when sectorMap or current node changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sectorMap, run.current_node_id, run.sector],
  );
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

  const hoveredNodeId = hoveredTarget?.node.id ?? null;
  const hoveredSubpath = useMemo(() => {
    if (!hoveredNodeId) {
      return { nodeIds: new Set<string>(), edgeIds: new Set<string>() };
    }
    return getForwardSubpathsToNode(
      sectorMap,
      run.current_node_id,
      hoveredNodeId,
    );
  }, [sectorMap, run.current_node_id, hoveredNodeId]);

  const handleCenterConvoy = useCallback(() => {
    canvasRef.current?.scrollToCurrent();
  }, []);

  const handleInspectBoss = useCallback(() => {
    canvasRef.current?.scrollToBoss();
  }, []);

  return (
    <main className="mx-auto flex max-w-[1520px] flex-col gap-3.5 px-3 py-3 sm:px-4 lg:flex-row lg:items-start">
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
        onCenterConvoy={handleCenterConvoy}
        onInspectBoss={handleInspectBoss}
      />

      <MapNodeTooltip
        target={isMapInteractive ? hoveredTarget : null}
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
