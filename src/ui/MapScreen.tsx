import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundManager } from '../audio/soundManager';
import { calculateTravelUpkeep } from '../engine/economy';
import {
  calculateBountyAmbushChance,
  getForwardSubpathsToNode,
  getReachableGraph,
  getRemainingNodeTypeCounts,
  TERRAIN_CONFIGS,
  type MapEdge,
  type MapNode,
} from '../engine/map';
import { useGameStore } from '../store/useGameStore';
import type { NodeType } from '../types';
import { FuelIcon, SuppliesIcon } from './icons/DieselIcons';
import { MapCanvas, type MapCanvasHandle } from './map/MapCanvas';
import { MapNodeIcon, TerrainRouteIcon } from './map/MapIcons';
import { MapLegendPanel } from './map/MapLegendPanel';
import { MapNodeTooltip, type HoveredMapTarget } from './map/MapNodeTooltip';
import {
  formatGridRef,
  NODE_VISUAL_META,
  SECTOR_INTEL_META,
  TERRAIN_VISUAL_META,
} from './map/mapVisualConfig';
import { useMobileLayout } from './useMobileLayout';

export function MapScreen() {
  const run = useGameStore((s) => s.run);
  const activeEventId = useGameStore((s) => s.activeEventId);
  const sectorMap = useGameStore((s) => s.sectorMap);
  const visitedNodeIds = useGameStore((s) => s.visitedNodeIds);
  const visitedEdgeIds = useGameStore((s) => s.visitedEdgeIds);
  const getAvailableEdges = useGameStore((s) => s.getAvailableEdges);
  const travelToNode = useGameStore((s) => s.travelToNode);

  const mobile = useMobileLayout();
  const canvasRef = useRef<MapCanvasHandle | null>(null);
  const [hoveredTarget, setHoveredTarget] = useState<HoveredMapTarget | null>(
    null,
  );
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [highlightedLegendType, setHighlightedLegendType] =
    useState<NodeType | null>(null);
  const [selectedMobileNode, setSelectedMobileNode] = useState<{
    node: MapNode;
    edge?: MapEdge;
  } | null>(null);
  const [legendDrawerOpen, setLegendDrawerOpen] = useState(false);

  const isMapInteractive = run.phase === 'MAP_NAVIGATION' && activeEventId === null;

  useEffect(() => {
    if (!isMapInteractive) {
      setHoveredTarget(null);
      setHoveredEdgeId(null);
      setSelectedMobileNode(null);
      setLegendDrawerOpen(false);
    }
  }, [isMapInteractive, run.current_node_id]);

  // Android hardware Back button dismissal for map overlays
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleBack = (evt: Event) => {
      if (legendDrawerOpen) {
        evt.preventDefault();
        setLegendDrawerOpen(false);
      } else if (selectedMobileNode) {
        evt.preventDefault();
        setSelectedMobileNode(null);
      }
    };
    window.addEventListener('rth:back-button', handleBack);
    return () => window.removeEventListener('rth:back-button', handleBack);
  }, [legendDrawerOpen, selectedMobileNode]);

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

  const focusedNodeId =
    hoveredTarget?.node.id ?? selectedMobileNode?.node.id ?? null;
  const hoveredSubpath = useMemo(() => {
    if (!focusedNodeId) {
      return { nodeIds: new Set<string>(), edgeIds: new Set<string>() };
    }
    return getForwardSubpathsToNode(
      sectorMap,
      run.current_node_id,
      focusedNodeId,
    );
  }, [sectorMap, run.current_node_id, focusedNodeId]);

  const handleCenterConvoy = useCallback(() => {
    canvasRef.current?.scrollToCurrent();
    setLegendDrawerOpen(false);
  }, []);

  const handleInspectBoss = useCallback(() => {
    canvasRef.current?.scrollToBoss();
    setLegendDrawerOpen(false);
  }, []);

  const handleInspectMobileNode = useCallback(
    (node: MapNode, edge?: MapEdge) => {
      setSelectedMobileNode((prev) =>
        prev?.node.id === node.id ? null : { node, edge },
      );
      setHoveredEdgeId(edge?.id ?? null);
    },
    [],
  );

  const handleTravel = useCallback(
    (edge: MapEdge) => {
      setSelectedMobileNode(null);
      setLegendDrawerOpen(false);
      travelToNode(edge);
    },
    [travelToNode],
  );

  const mobilePreview =
    isMapInteractive && selectedMobileNode ? selectedMobileNode : null;

  return (
    <main
      className={`mx-auto flex w-full max-w-[1520px] flex-col ${
        mobile.isMobile
          ? 'min-h-0 flex-1 overflow-hidden gap-1 px-1.5 py-1'
          : 'gap-3.5 px-3 py-3 sm:px-4 lg:flex-row lg:items-start'
      }`}
    >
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
        selectedNodeId={selectedMobileNode?.node.id ?? null}
        onHoverTarget={setHoveredTarget}
        onHoverEdge={setHoveredEdgeId}
        onInspectNode={handleInspectMobileNode}
        onOpenLegendDrawer={() => setLegendDrawerOpen(true)}
        onTravel={handleTravel}
      />

      {!mobile.isMobile && (
        <MapLegendPanel
          run={run}
          sectorMap={sectorMap}
          availableEdges={availableEdges}
          remainingCounts={remainingCounts}
          highlightedLegendType={highlightedLegendType}
          hoveredEdgeId={hoveredEdgeId}
          onHoverLegendType={setHighlightedLegendType}
          onHoverEdge={setHoveredEdgeId}
          onTravel={handleTravel}
          onCenterConvoy={handleCenterConvoy}
          onInspectBoss={handleInspectBoss}
        />
      )}

      {/* Mobile Collapsible Intel & Legend Drawer */}
      {mobile.isMobile && legendDrawerOpen && (
        <div
          className="fixed inset-0 z-[65] flex justify-end bg-black/75"
          onClick={() => setLegendDrawerOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Sector Intel and Legend"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="rth-touch-scroll safe-area-top safe-area-bottom h-full w-[min(320px,88vw)] overflow-y-auto border-l border-amber-800/70 bg-stone-950 p-3 shadow-2xl space-y-2"
          >
            <div className="flex items-center justify-between border-b border-stone-800 pb-2">
              <span className="stencil-heading text-xs font-bold text-amber-300">
                Sector Intel &amp; Routes
              </span>
              <button
                type="button"
                data-testid="close-map-intel-btn"
                onClick={() => setLegendDrawerOpen(false)}
                className="rounded border border-stone-700 bg-stone-900 px-2 py-0.5 font-mono text-xs text-stone-300"
              >
                ✕
              </button>
            </div>
            <MapLegendPanel
              run={run}
              sectorMap={sectorMap}
              availableEdges={availableEdges}
              remainingCounts={remainingCounts}
              highlightedLegendType={highlightedLegendType}
              hoveredEdgeId={hoveredEdgeId}
              onHoverLegendType={setHighlightedLegendType}
              onHoverEdge={setHoveredEdgeId}
              onTravel={handleTravel}
              onCenterConvoy={handleCenterConvoy}
              onInspectBoss={handleInspectBoss}
            />
          </div>
        </div>
      )}

      {/* Mobile Two-Tap Tactical Route Preview Card */}
      {mobilePreview && (() => {
        const { node } = mobilePreview;
        const edge =
          mobilePreview.edge ?? availableEdgeByTarget.get(node.id);
        const meta = NODE_VISUAL_META[node.type];
        const isBoss = node.type === 'NODE_BOSS';
        const gridRef = formatGridRef(node.row, node.col, isBoss);
        const sectorMeta = SECTOR_INTEL_META[node.sector];
        const upkeep = edge
          ? calculateTravelUpkeep(run.roster, edge.terrain)
          : null;
        const fuelShort = upkeep ? run.resources.fuel < upkeep.fuel_cost : false;
        const supplyShort = upkeep
          ? run.resources.supplies < upkeep.supply_cost
          : false;
        const terrainConfig = edge ? TERRAIN_CONFIGS[edge.terrain] : null;
        const terrainVisual = edge ? TERRAIN_VISUAL_META[edge.terrain] : null;
        const ambushChance =
          node.type === 'NODE_UNKNOWN' ||
          (node.type === 'NODE_SKIRMISH' && edge?.terrain === 'RAIDER_PASS')
            ? calculateBountyAmbushChance(run.resources.bounty, edge)
            : 0;

        return (
          <div
            data-testid="mobile-map-route-preview"
            className="panel-riveted safe-area-bottom fixed bottom-2 left-1/2 z-40 w-[min(420px,95vw)] -translate-x-1/2 rounded-lg border-2 border-amber-500/85 p-2.5 text-xs text-stone-100 shadow-2xl space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MapNodeIcon type={node.type} className="h-7 w-7 shrink-0" />
                <div className="min-w-0">
                  <div className="stencil-heading truncate text-xs font-extrabold text-amber-200">
                    {isBoss ? sectorMeta.bossTitle : meta.label}
                  </div>
                  <div className="font-mono text-[10px] text-stone-400">
                    GRID {gridRef} · {isBoss ? 'SECTOR BOSS' : `ROW ${node.row}`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedMobileNode(null);
                  setHoveredEdgeId(null);
                }}
                className="rounded border border-stone-700 bg-stone-900 px-2 py-0.5 font-mono text-xs text-stone-300"
              >
                ✕
              </button>
            </div>

            <p className="text-[11px] leading-snug text-stone-300">
              {meta.description}
            </p>

            {edge && terrainConfig && terrainVisual && upkeep && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-stone-700/80 bg-stone-950/85 px-2 py-1.5 font-mono text-[10.5px]">
                <span className="flex items-center gap-1.5 font-semibold text-stone-200">
                  <TerrainRouteIcon terrain={edge.terrain} className="h-3.5 w-6" />
                  {terrainConfig.name} ({terrainConfig.fuel_mult}x)
                </span>
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex items-center gap-1 ${
                      fuelShort ? 'font-bold text-red-400' : 'text-orange-200'
                    }`}
                  >
                    <FuelIcon className="h-3.5 w-3.5" />-{upkeep.fuel_cost}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      supplyShort
                        ? 'font-bold text-red-400'
                        : 'text-emerald-200'
                    }`}
                  >
                    <SuppliesIcon className="h-3.5 w-3.5" />-{upkeep.supply_cost}
                  </span>
                  {ambushChance > 0 && (
                    <span className="rounded bg-red-950/90 px-1.5 py-0.5 text-[9.5px] font-bold text-red-200">
                      AMBUSH {Math.round(ambushChance * 100)}%
                    </span>
                  )}
                </div>
              </div>
            )}

            {edge && (fuelShort || supplyShort) && (
              <div className="rounded border border-red-600/80 bg-red-950/75 px-2 py-1 font-mono text-[10px] text-red-200">
                {fuelShort && <span>FUEL DEFICIT (-2 HP VEH) </span>}
                {supplyShort && <span>SUPPLY DEFICIT (-2 HP INF)</span>}
              </div>
            )}

            {edge && (
              <button
                type="button"
                data-testid="mobile-dispatch-convoy-btn"
                onClick={() => {
                  soundManager.play('engine_move');
                  handleTravel(edge);
                }}
                className="w-full rounded border border-amber-300 bg-gradient-to-b from-amber-500 to-amber-700 py-1.5 font-mono text-xs font-black uppercase tracking-wider text-stone-950 shadow active:scale-[0.99]"
              >
                Dispatch Convoy →
              </button>
            )}
          </div>
        );
      })()}

      {!mobile.isMobile && (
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
      )}
    </main>
  );
}
