import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type RefObject,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import { soundManager } from '../../audio/soundManager';
import {
  TERRAIN_CONFIGS,
  type MapEdge,
  type MapNode,
  type MapSubgraph,
  type SectorMap,
} from '../../engine/map';
import type { NodeType } from '../../types';
import { useMobileLayout } from '../useMobileLayout';
import {
  BossEmblemIcon,
  CaravanMarkerIcon,
  MapNodeIcon,
  StagingOutpostIcon,
} from './MapIcons';
import type { HoveredMapTarget } from './MapNodeTooltip';
import {
  formatGridRef,
  NODE_VISUAL_META,
  SECTOR_INTEL_META,
  TERRAIN_VISUAL_META,
} from './mapVisualConfig';

export interface MapCanvasHandle {
  scrollToCurrent: () => void;
  scrollToBoss: () => void;
}

interface MapCanvasProps {
  canvasRef?: RefObject<MapCanvasHandle | null>;
  sectorMap: SectorMap;
  currentNodeId: string;
  visitedNodeIds: readonly string[];
  visitedEdgeIds: readonly string[];
  availableEdges: MapEdge[];
  reachable: MapSubgraph;
  hoveredSubpath: MapSubgraph;
  highlightedLegendType: NodeType | null;
  hoveredEdgeId: string | null;
  selectedNodeId?: string | null;
  onHoverTarget: (target: HoveredMapTarget | null) => void;
  onHoverEdge: (edgeId: string | null) => void;
  onInspectNode?: (node: MapNode, edge?: MapEdge) => void;
  onOpenLegendDrawer?: () => void;
  onTravel: (edge: MapEdge) => void;
}

const CHART_WIDTH = 660;
const TOP_HEADER_SPACE = 165;
const BOSS_BAND_HEIGHT = 135;
const ROW_SPACING = 114;
const STAGING_BAND_HEIGHT = 122;
const BOTTOM_FOOTER_SPACE = 88;
const CLAMP_EXTRA_HEIGHT = 48;
const CLAMP_SIDE_OVERHANG = 10;
const LEFT_MARGIN = 46;
const RIGHT_MARGIN = 46;
const PLOT_WIDTH = CHART_WIDTH - LEFT_MARGIN - RIGHT_MARGIN;

const DEFAULT_TACTICAL_ZOOM = 1.5;
const MAX_OVERVIEW_ZOOM = 0.75;
const MIN_OVERVIEW_ZOOM = 0.44;

const COL_LABELS = ['A', 'B', 'C', 'D'] as const;

interface Point {
  x: number;
  y: number;
}

/**
 * Computes pixel coordinates on the bottom-to-top tactical chart for any node
 * (including virtual Staging Outpost `s{sector}_start` at row 0).
 */
function computeNodeCoords(
  node: { x?: number; y_jitter?: number; row: number; col: number },
  regularRows: number,
  totalHeight: number,
): Point {
  const stagingY = totalHeight - BOTTOM_FOOTER_SPACE - STAGING_BAND_HEIGHT * 0.42;
  const row1Y = stagingY - STAGING_BAND_HEIGHT * 0.86;
  const bossY = TOP_HEADER_SPACE + BOSS_BAND_HEIGHT * 0.48;

  const normX = node.x ?? 0.5;
  const px = LEFT_MARGIN + normX * PLOT_WIDTH;

  if (node.row === 0) {
    return { x: LEFT_MARGIN + 0.5 * PLOT_WIDTH, y: stagingY };
  }
  if (node.row > regularRows) {
    return { x: LEFT_MARGIN + 0.5 * PLOT_WIDTH, y: bossY };
  }

  const baseY = row1Y - (node.row - 1) * ROW_SPACING;
  const jitterPx = (node.y_jitter ?? 0) * ROW_SPACING;
  return { x: px, y: baseY + jitterPx };
}

function buildQuadraticCurve(
  from: Point,
  to: Point,
  curveOffset: number,
): { d: string; mid: Point; angleDeg: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  // Unit normal perpendicular to segment
  const nx = -dy / len;
  const ny = dx / len;
  const bend = curveOffset * PLOT_WIDTH * 1.45;
  const cx = (from.x + to.x) * 0.5 + nx * bend;
  const cy = (from.y + to.y) * 0.5 + ny * bend;

  // Point at t = 0.5 on quadratic Bezier: 0.25*P0 + 0.5*C + 0.25*P1
  const midX = 0.25 * from.x + 0.5 * cx + 0.25 * to.x;
  const midY = 0.25 * from.y + 0.5 * cy + 0.25 * to.y;
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

  return {
    d: `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`,
    mid: { x: midX, y: midY },
    angleDeg,
  };
}

export const MapCanvas = memo(function MapCanvas({
  canvasRef,
  sectorMap,
  currentNodeId,
  visitedNodeIds,
  visitedEdgeIds,
  availableEdges,
  reachable,
  hoveredSubpath,
  highlightedLegendType,
  hoveredEdgeId,
  selectedNodeId = null,
  onHoverTarget,
  onHoverEdge,
  onInspectNode,
  onOpenLegendDrawer,
  onTravel,
}: MapCanvasProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [isOverview, setIsOverview] = useState<boolean>(false);
  const [pinchZoom, setPinchZoom] = useState<number | null>(null);
  const pinchStateRef = useRef<{ startDist: number; startZoom: number } | null>(
    null,
  );
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 1050,
    height: 750,
  });
  const mobile = useMobileLayout();
  const sectorMeta = SECTOR_INTEL_META[sectorMap.sector];

  const totalHeight =
    TOP_HEADER_SPACE +
    BOSS_BAND_HEIGHT +
    (sectorMap.regular_rows - 1) * ROW_SPACING +
    STAGING_BAND_HEIGHT * 1.35 +
    BOTTOM_FOOTER_SPACE;

  const startNodeId = `s${sectorMap.sector}_start`;

  const nodePositions = useMemo(() => {
    const map = new Map<string, Point>();
    map.set(
      startNodeId,
      computeNodeCoords(
        { row: 0, col: 0, x: 0.5, y_jitter: 0 },
        sectorMap.regular_rows,
        totalHeight,
      ),
    );
    for (const node of sectorMap.nodes) {
      map.set(
        node.id,
        computeNodeCoords(node, sectorMap.regular_rows, totalHeight),
      );
    }
    return map;
  }, [sectorMap, startNodeId, totalHeight]);

  const availableEdgeByTarget = useMemo(
    () => new Map(availableEdges.map((e) => [e.to_node_id, e])),
    [availableEdges],
  );
  const availableEdgeIds = useMemo(
    () => new Set(availableEdges.map((e) => e.id)),
    [availableEdges],
  );
  const visitedNodeSet = useMemo(() => new Set(visitedNodeIds), [visitedNodeIds]);
  const visitedEdgeSet = useMemo(() => new Set(visitedEdgeIds), [visitedEdgeIds]);

  const allRenderEdges = useMemo(
    () => [...sectorMap.entry_edges, ...sectorMap.edges],
    [sectorMap.entry_edges, sectorMap.edges],
  );

  const nodeById = useMemo(
    () => new Map(sectorMap.nodes.map((n) => [n.id, n])),
    [sectorMap.nodes],
  );

  // Precompute quadratic Bezier curves once per sector map instead of on every render
  const edgeRenderData = useMemo(() => {
    return allRenderEdges.flatMap((edge) => {
      const fromPt = nodePositions.get(edge.from_node_id);
      const toPt = nodePositions.get(edge.to_node_id);
      if (!fromPt || !toPt) {
        return [];
      }
      const { d, mid, angleDeg } = buildQuadraticCurve(
        fromPt,
        toPt,
        edge.curve_offset ?? 0,
      );
      return [
        {
          edge,
          d,
          mid,
          angleDeg,
          targetNode: nodeById.get(edge.to_node_id),
        },
      ];
    });
  }, [allRenderEdges, nodePositions, nodeById]);

  // Observe scroll viewport dimensions so tactical zoom (~150%) always fits width-wise
  // and full-map overview (~75% max) fits the entire sector cleanly in view.
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) {
      return;
    }
    const updateSize = () => {
      setViewportSize({
        width: container.clientWidth,
        height: container.clientHeight,
      });
    };
    updateSize();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const unscaledFullWidth = CHART_WIDTH + CLAMP_SIDE_OVERHANG * 2;
  const unscaledFullHeight = totalHeight + CLAMP_EXTRA_HEIGHT;

  // Default tactical zoom: ~150%, clamped to fit width-wise with zero horizontal overflow
  const tacticalZoom = useMemo(() => {
    const usableW = Math.max(320, viewportSize.width - 28);
    return Math.min(DEFAULT_TACTICAL_ZOOM, usableW / unscaledFullWidth);
  }, [viewportSize.width, unscaledFullWidth]);

  // Overview zoom: fits the entire map height in view (capped at ~75%)
  const overviewZoom = useMemo(() => {
    const usableW = Math.max(320, viewportSize.width - 28);
    const usableH = Math.max(360, viewportSize.height - 24);
    const fitW = usableW / unscaledFullWidth;
    const fitH = usableH / unscaledFullHeight;
    return Math.max(
      MIN_OVERVIEW_ZOOM,
      Math.min(MAX_OVERVIEW_ZOOM, fitW, fitH),
    );
  }, [viewportSize.width, viewportSize.height, unscaledFullWidth, unscaledFullHeight]);

  const baseZoom = isOverview ? overviewZoom : tacticalZoom;
  const zoom = pinchZoom ?? baseZoom;
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;

  const handleTouchStart = useCallback(
    (e: ReactTouchEvent<HTMLDivElement>) => {
      if (e.touches.length === 2) {
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        if (t0 && t1) {
          pinchStateRef.current = {
            startDist: Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY),
            startZoom: zoomRef.current,
          };
        }
      }
    },
    [],
  );

  const handleTouchMove = useCallback(
    (e: ReactTouchEvent<HTMLDivElement>) => {
      const pinch = pinchStateRef.current;
      if (!pinch || e.touches.length !== 2) {
        return;
      }
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      if (!t0 || !t1 || pinch.startDist <= 0) {
        return;
      }
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const ratio = dist / pinch.startDist;
      const minZ = Math.min(overviewZoom, MIN_OVERVIEW_ZOOM);
      const maxZ = Math.max(tacticalZoom * 1.15, 0.9);
      const nextZoom = Math.max(minZ, Math.min(maxZ, pinch.startZoom * ratio));
      setPinchZoom(nextZoom);
    },
    [overviewZoom, tacticalZoom],
  );

  const handleTouchEnd = useCallback(() => {
    pinchStateRef.current = null;
  }, []);

  const scrollToPoint = useCallback(
    (
      pt: Point,
      targetZoom: number,
      behavior: ScrollBehavior = 'smooth',
      verticalRatio = 0.62,
    ) => {
      const container = scrollContainerRef.current;
      if (!container) {
        return;
      }
      const scaledY = (pt.y + 26) * targetZoom;
      const desiredTop = Math.max(
        0,
        scaledY - container.clientHeight * verticalRatio,
      );
      container.scrollTo({ top: desiredTop, left: 0, behavior });
    },
    [],
  );

  const toggleOverview = useCallback(() => {
    setPinchZoom(null);
    setIsOverview((prev) => {
      const next = !prev;
      const container = scrollContainerRef.current;
      if (container) {
        window.requestAnimationFrame(() => {
          if (next) {
            container.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
          } else {
            const pt = nodePositions.get(currentNodeId);
            if (pt) {
              scrollToPoint(pt, tacticalZoom, 'smooth', 0.62);
            }
          }
        });
      }
      return next;
    });
  }, [currentNodeId, nodePositions, scrollToPoint, tacticalZoom]);

  useImperativeHandle(
    canvasRef,
    () => ({
      scrollToCurrent: () => {
        setIsOverview(false);
        const pt = nodePositions.get(currentNodeId);
        if (pt) {
          window.requestAnimationFrame(() => {
            scrollToPoint(pt, tacticalZoom, 'smooth', 0.62);
          });
        }
      },
      scrollToBoss: () => {
        setIsOverview(false);
        const bossPt = nodePositions.get(sectorMap.boss_node_id);
        window.requestAnimationFrame(() => {
          if (bossPt) {
            scrollToPoint(bossPt, tacticalZoom, 'smooth', 0.35);
          } else {
            scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
          }
        });
      },
    }),
    [currentNodeId, nodePositions, sectorMap.boss_node_id, scrollToPoint, tacticalZoom],
  );

  // Auto-center active frontier on load, sector change, or node movement
  useEffect(() => {
    if (isOverview) {
      return;
    }
    const pt = nodePositions.get(currentNodeId);
    if (!pt) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      scrollToPoint(pt, zoomRef.current, 'smooth', 0.62);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [currentNodeId, sectorMap.sector, sectorMap.seed, nodePositions, scrollToPoint, isOverview]);

  // Row guide Y coordinates for left/right elevation tick ruler
  const rowGuideYs = useMemo(() => {
    const guides: Array<{ row: number; label: string; y: number }> = [];
    for (let r = 1; r <= sectorMap.regular_rows; r += 1) {
      const pt = computeNodeCoords(
        { row: r, col: 0, x: 0.5, y_jitter: 0 },
        sectorMap.regular_rows,
        totalHeight,
      );
      guides.push({ row: r, label: String(r).padStart(2, '0'), y: pt.y });
    }
    const bossPt = nodePositions.get(sectorMap.boss_node_id);
    if (bossPt) {
      guides.push({ row: sectorMap.boss_row, label: 'OBJ', y: bossPt.y });
    }
    return guides;
  }, [sectorMap, totalHeight, nodePositions]);

  const stagingPt = nodePositions.get(startNodeId) ?? {
    x: CHART_WIDTH / 2,
    y: totalHeight - 120,
  };

  const scaledWrapperWidth = Math.round(
    (CHART_WIDTH + CLAMP_SIDE_OVERHANG * 2) * zoom,
  );
  const scaledWrapperHeight = Math.round(
    (totalHeight + CLAMP_EXTRA_HEIGHT) * zoom,
  );

  return (
    <div
      className={`relative flex-1 min-w-0 flex flex-col overflow-hidden rounded-lg border-2 border-stone-800/90 map-command-table shadow-2xl ${
        mobile.isMobile ? 'h-full min-h-0' : ''
      }`}
    >
      {/* Floating Mobile Intel & Legend Drawer Trigger */}
      {mobile.isMobile && onOpenLegendDrawer && (
        <button
          type="button"
          data-testid="mobile-map-intel-btn"
          onClick={() => {
            soundManager.play('ui_click');
            onOpenLegendDrawer();
          }}
          className="panel-riveted left-2.5 top-2.5 z-30 flex items-center gap-1.5 rounded-md px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200 shadow-xl"
          style={{ position: 'absolute' }}
        >
          <span>☰ Intel ({availableEdges.length})</span>
        </button>
      )}

      {/* Floating Zoom Out / Full-Map Toggle Button */}
      <button
        type="button"
        data-testid="map-zoom-toggle"
        aria-label={isOverview ? 'Zoom in to tactical view' : 'Zoom out to full map'}
        onClick={() => {
          soundManager.play('ui_click');
          toggleOverview();
        }}
        className={`panel-riveted z-30 flex items-center gap-1.5 rounded-md font-mono font-bold uppercase tracking-wider text-amber-200 shadow-xl transition hover:border-amber-400 hover:text-amber-100 cursor-pointer ${
          mobile.isMobile
            ? 'right-2.5 top-2.5 px-2.5 py-1 text-[10px]'
            : 'right-4 top-3 gap-2 px-3 py-1.5 text-[11px]'
        }`}
        style={{ position: 'absolute' }}
      >
        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" strokeWidth="1.8" />
          <path d="M12.8 12.8L17 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M6 8.5H11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          {isOverview && (
            <path d="M8.5 6V11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          )}
        </svg>
        <span>{isOverview ? 'Zoom In' : 'Full Map'}</span>
      </button>

      {/* Scrollable Chart Viewport (Supports touch pan & two-finger pinch zoom) */}
      <div
        ref={scrollContainerRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        className="rth-scroll rth-touch-scroll relative flex-1 min-h-0 overflow-y-auto overflow-x-auto px-2 py-2 sm:px-3 sm:py-3"
        style={
          mobile.isMobile ? undefined : { maxHeight: 'calc(100vh - 140px)' }
        }
      >
        <div
          className="relative mx-auto"
          style={{ width: scaledWrapperWidth, height: scaledWrapperHeight }}
        >
          <div
            className="relative"
            style={{
              width: CHART_WIDTH,
              marginLeft: Math.round(CLAMP_SIDE_OVERHANG * zoom),
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
            }}
          >
          {/* Top Riveted Brass/Gunmetal Map-Board Clamping Bar */}
          <div className="map-board-clamp relative z-20 mx-[-10px] mb-[-6px] flex h-8 items-center justify-between rounded-sm px-10">
            <span className="map-stencil-stamp text-[10px] font-bold text-amber-200/85">
              LEAGUE TOPOGRAPHIC CORPS
            </span>
            <span className="font-mono text-[10px] text-stone-400">
              MAG. NORTH ↑ 000°
            </span>
          </div>

          {/* Main Weathered Tactical Military Linen Chart */}
          <div
            data-testid="tactical-map-chart"
            className={`rth-contain-chart relative select-none overflow-hidden ${sectorMeta.chartClass}`}
            style={{ width: CHART_WIDTH, height: totalHeight }}
          >
            {/* Stamped Military Header Block */}
            <div className="pointer-events-none absolute inset-x-7 top-4 z-10 flex items-start justify-between border-b-2 border-[#362b1f]/55 pb-3">
              <div>
                <div className="inline-block border-2 border-[#8c1d18]/75 px-2 py-0.5 map-stencil-stamp text-[9px] font-extrabold text-[#8c1d18]/90 -rotate-1">
                  RESTRICTED // CONVOY OPS
                </div>
                <h3 className="map-stencil-stamp mt-1.5 text-lg font-extrabold text-[#211a13]">
                  SECTOR 0{sectorMap.sector} — {sectorMap.name.toUpperCase()}
                </h3>
                <p className="font-mono text-[10px] font-semibold text-[#473828]">
                  PRIMARY BLOCKADE: {sectorMeta.bossTitle.toUpperCase()}
                </p>
              </div>

              {/* Bearing Compass Rose SVG */}
              <div className="flex flex-col items-end">
                <svg
                  viewBox="0 0 64 64"
                  className="h-14 w-14 text-[#2b2117]/80"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle cx="32" cy="32" r="26" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 2" />
                  <circle cx="32" cy="32" r="20" stroke="currentColor" strokeWidth="0.9" />
                  <path d="M32 3V13M32 51V61M3 32H13M51 32H61" stroke="currentColor" strokeWidth="1.3" />
                  <polygon points="32,8 36,32 32,27 28,32" fill="#8c1d18" />
                  <polygon points="32,56 36,32 32,37 28,32" fill="currentColor" fillOpacity="0.65" />
                  <text x="32" y="21" textAnchor="middle" fontSize="6" fontWeight="bold" fill="#211a13">
                    N
                  </text>
                </svg>
                <span className="font-mono text-[9px] font-semibold text-[#473828]">
                  SCALE 1:50,000
                </span>
              </div>
            </div>

            {/* Top Alphanumeric Column Strip (A - D) */}
            <div className="pointer-events-none absolute inset-x-[46px] top-[118px] z-10 grid grid-cols-4 border-b border-[#362b1f]/30 pb-1 text-center font-mono text-[10px] font-bold tracking-widest text-[#3b2f21]/75">
              {COL_LABELS.map((col) => (
                <span key={col}>GRID {col}</span>
              ))}
            </div>

            {/* SVG Layer: Gridlines, Topographic Contours, Margin Callouts, and All Curved Trails */}
            <svg
              width={CHART_WIDTH}
              height={totalHeight}
              viewBox={`0 0 ${CHART_WIDTH} ${totalHeight}`}
              className="absolute inset-0 z-0"
              aria-label="Tactical operational routes"
            >
              {/* Inner military map neatline frame */}
              <rect
                x={20}
                y={114}
                width={CHART_WIDTH - 40}
                height={totalHeight - 186}
                fill="none"
                stroke="#2e2419"
                strokeOpacity="0.45"
                strokeWidth="1.4"
              />
              <rect
                x={24}
                y={118}
                width={CHART_WIDTH - 48}
                height={totalHeight - 194}
                fill="none"
                stroke="#2e2419"
                strokeOpacity="0.22"
                strokeWidth="0.8"
              />

              {/* Vertical gridlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const gx = LEFT_MARGIN + t * PLOT_WIDTH;
                return (
                  <line
                    key={`vg_${t}`}
                    x1={gx}
                    y1={120}
                    x2={gx}
                    y2={totalHeight - 78}
                    stroke="#362b1f"
                    strokeOpacity="0.14"
                    strokeWidth="1"
                  />
                );
              })}

              {/* Horizontal row gridlines & left/right margin tick stamps */}
              {rowGuideYs.map((guide) => (
                <g key={`hg_${guide.row}`}>
                  <line
                    x1={24}
                    y1={guide.y}
                    x2={CHART_WIDTH - 24}
                    y2={guide.y}
                    stroke="#362b1f"
                    strokeOpacity="0.13"
                    strokeWidth="1"
                    strokeDasharray="4 6"
                  />
                  {/* Left & Right marginal tick marks */}
                  <line
                    x1={20}
                    y1={guide.y}
                    x2={30}
                    y2={guide.y}
                    stroke="#2e2419"
                    strokeOpacity="0.55"
                    strokeWidth="1.2"
                  />
                  <line
                    x1={CHART_WIDTH - 30}
                    y1={guide.y}
                    x2={CHART_WIDTH - 20}
                    y2={guide.y}
                    stroke="#2e2419"
                    strokeOpacity="0.55"
                    strokeWidth="1.2"
                  />
                  <text
                    x={33}
                    y={guide.y + 3}
                    fontSize="9"
                    fontFamily="ui-monospace, monospace"
                    fontWeight="700"
                    fill="#3a2d1f"
                    fillOpacity="0.68"
                  >
                    {guide.label}
                  </text>
                  <text
                    x={CHART_WIDTH - 33}
                    y={guide.y + 3}
                    textAnchor="end"
                    fontSize="9"
                    fontFamily="ui-monospace, monospace"
                    fontWeight="700"
                    fill="#3a2d1f"
                    fillOpacity="0.68"
                  >
                    {guide.label}
                  </text>
                </g>
              ))}

              {/* Subtle Topographic Elevation Contour Rings */}
              <g stroke="#5a452d" strokeOpacity="0.22" fill="none" strokeWidth="1">
                <ellipse cx={126} cy={totalHeight * 0.28} rx={92} ry={58} transform={`rotate(-14 126 ${totalHeight * 0.28})`} />
                <ellipse cx={126} cy={totalHeight * 0.28} rx={62} ry={36} transform={`rotate(-14 126 ${totalHeight * 0.28})`} />
                <ellipse cx={538} cy={totalHeight * 0.48} rx={104} ry={66} transform={`rotate(18 538 ${totalHeight * 0.48})`} />
                <ellipse cx={538} cy={totalHeight * 0.48} rx={70} ry={40} transform={`rotate(18 538 ${totalHeight * 0.48})`} />
                <ellipse cx={142} cy={totalHeight * 0.72} rx={96} ry={54} transform={`rotate(10 142 ${totalHeight * 0.72})`} />
                <ellipse cx={142} cy={totalHeight * 0.72} rx={60} ry={32} transform={`rotate(10 142 ${totalHeight * 0.72})`} />
                <ellipse cx={520} cy={totalHeight * 0.84} rx={88} ry={48} transform={`rotate(-12 520 ${totalHeight * 0.84})`} />
              </g>

              {/* Spot Elevation & Sector Intelligence Margin Annotations */}
              {sectorMeta.elevations.map((el) => (
                <g key={el.label}>
                  <circle
                    cx={el.x * CHART_WIDTH}
                    cy={TOP_HEADER_SPACE + el.yRatio * (totalHeight - TOP_HEADER_SPACE - BOTTOM_FOOTER_SPACE)}
                    r={1.8}
                    fill="#473623"
                    fillOpacity="0.45"
                  />
                  <text
                    x={el.x * CHART_WIDTH + 4}
                    y={TOP_HEADER_SPACE + el.yRatio * (totalHeight - TOP_HEADER_SPACE - BOTTOM_FOOTER_SPACE) + 3}
                    fontSize="8.5"
                    fontFamily="ui-monospace, monospace"
                    fill="#473623"
                    fillOpacity="0.52"
                  >
                    {el.label}
                  </text>
                </g>
              ))}

              {sectorMeta.marginCallouts.map((callout) => {
                const cy =
                  totalHeight -
                  BOTTOM_FOOTER_SPACE -
                  callout.rowRatio * (totalHeight - TOP_HEADER_SPACE - BOTTOM_FOOTER_SPACE);
                const cx = callout.side === 'left' ? 35 : CHART_WIDTH - 35;
                return (
                  <text
                    key={callout.text}
                    x={cx}
                    y={cy}
                    transform={`rotate(${callout.side === 'left' ? -90 : 90} ${cx} ${cy})`}
                    textAnchor="middle"
                    fontSize="8.5"
                    fontFamily="ui-monospace, monospace"
                    fontWeight="700"
                    letterSpacing="2"
                    fill="#5c3d22"
                    fillOpacity="0.42"
                  >
                    {callout.text}
                  </text>
                );
              })}

              {/* Convoy Route Vectors (Edges) */}
              {edgeRenderData.map(({ edge, d, mid, angleDeg, targetNode }) => {
                const terrainVisual = TERRAIN_VISUAL_META[edge.terrain];
                const isTraversed = visitedEdgeSet.has(edge.id);
                const isAvailable = availableEdgeIds.has(edge.id);
                const isHoveredEdge = hoveredEdgeId === edge.id;
                const isOnHoveredSubpath = hoveredSubpath.edgeIds.has(edge.id);
                const isReachable = reachable.edgeIds.has(edge.id);

                return (
                  <g key={edge.id}>
                    {/* Traversed grease-pencil solid vector */}
                    {isTraversed && (
                      <>
                        <path
                          d={d}
                          fill="none"
                          stroke="#8c1d18"
                          strokeWidth="6"
                          strokeOpacity="0.24"
                          strokeLinecap="round"
                        />
                        <path
                          d={d}
                          fill="none"
                          stroke="#221b14"
                          strokeWidth="3.2"
                          strokeLinecap="round"
                        />
                        {/* Directional advance chevron at midpoint */}
                        <g
                          transform={`translate(${mid.x.toFixed(1)}, ${mid.y.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`}
                        >
                          <path
                            d="M -4 -4 L 4 0 L -4 4"
                            fill="none"
                            stroke="#8c1d18"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </g>
                      </>
                    )}

                    {/* Available Next Route: glowing tactical plot vector */}
                    {!isTraversed && isAvailable && (
                      <>
                        <path
                          d={d}
                          fill="none"
                          stroke={isHoveredEdge ? '#f59e0b' : '#d97706'}
                          strokeWidth={isHoveredEdge ? '9' : '6.5'}
                          strokeOpacity={isHoveredEdge ? '0.45' : '0.26'}
                          strokeLinecap="round"
                        />
                        <path
                          d={d}
                          fill="none"
                          stroke={terrainVisual.activeStrokeHex}
                          strokeWidth={isHoveredEdge ? '3.4' : '2.8'}
                          strokeDasharray={terrainVisual.dashArray}
                          strokeLinecap="round"
                          className="map-trail-active"
                        />
                        {/* Compact terrain label on available edge (staggered on entry edges to prevent HQ overlap) */}
                        <g
                          transform={(() => {
                            const isEntry = edge.from_node_id.endsWith('_start');
                            const lx = mid.x;
                            const ly = isEntry
                              ? (targetNode?.col ?? 0) % 2 === 0
                                ? mid.y - 22
                                : mid.y - 4
                              : mid.y + 4;
                            return `translate(${lx.toFixed(1)}, ${ly.toFixed(1)})`;
                          })()}
                          className="pointer-events-none"
                        >
                          <rect
                            x={-31}
                            y={-8}
                            width={62}
                            height={15}
                            rx={3}
                            fill={isHoveredEdge ? '#1f1812' : '#261e16'}
                            fillOpacity={isHoveredEdge ? '0.96' : '0.86'}
                            stroke={isHoveredEdge ? '#f2c063' : terrainVisual.activeStrokeHex}
                            strokeWidth={isHoveredEdge ? '1.3' : '1'}
                          />
                          <text
                            x={0}
                            y={2.5}
                            textAnchor="middle"
                            fontSize="7.5"
                            fontFamily="ui-monospace, monospace"
                            fontWeight="700"
                            fill="#f6e7c8"
                          >
                            {TERRAIN_CONFIGS[edge.terrain].fuel_mult}x{' '}
                            {edge.terrain === 'HARDPACK_ROAD'
                              ? 'ROAD'
                              : edge.terrain === 'SALT_FLATS'
                                ? 'SALT'
                                : edge.terrain === 'DEEP_DUNES'
                                  ? 'DUNE'
                                  : 'PASS'}
                          </text>
                        </g>

                        {/* Wide interactive hit-target on the route line itself */}
                        <path
                          d={d}
                          fill="none"
                          stroke="transparent"
                          strokeWidth="18"
                          className="cursor-pointer"
                          onMouseEnter={(evt) => {
                            soundManager.play('card_hover');
                            onHoverEdge(edge.id);
                            if (targetNode) {
                              onHoverTarget({
                                node: targetNode,
                                edge,
                                anchorX: evt.clientX,
                                anchorY: evt.clientY,
                              });
                            }
                          }}
                          onMouseLeave={() => {
                            onHoverEdge(null);
                            onHoverTarget(null);
                          }}
                          onClick={() => {
                            soundManager.play('engine_move');
                            onTravel(edge);
                          }}
                        />
                      </>
                    )}

                    {/* Future Reachable or Bypassed Edge */}
                    {!isTraversed && !isAvailable && (
                      <>
                        {isOnHoveredSubpath && (
                          <path
                            d={d}
                            fill="none"
                            stroke="#d97706"
                            strokeWidth="6.5"
                            strokeOpacity="0.35"
                            strokeLinecap="round"
                          />
                        )}
                        {terrainVisual.doubleLine && (
                          <path
                            d={d}
                            fill="none"
                            stroke={
                              isOnHoveredSubpath
                                ? terrainVisual.activeStrokeHex
                                : terrainVisual.strokeHex
                            }
                            strokeWidth="4.4"
                            strokeOpacity={
                              isOnHoveredSubpath
                                ? 0.35
                                : isReachable
                                  ? 0.26
                                  : 0.08
                            }
                            strokeLinecap="round"
                          />
                        )}
                        <path
                          d={d}
                          fill="none"
                          stroke={
                            isOnHoveredSubpath
                              ? terrainVisual.activeStrokeHex
                              : terrainVisual.strokeHex
                          }
                          strokeWidth={isOnHoveredSubpath ? '2.8' : '2'}
                          strokeDasharray={terrainVisual.dashArray}
                          strokeLinecap="round"
                          strokeOpacity={
                            isOnHoveredSubpath
                              ? 0.95
                              : isReachable
                                ? 0.72
                                : 0.18
                          }
                        />
                      </>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Staging Outpost HQ Anchor (Bottom of Chart) */}
            <div
              className="absolute z-10 flex flex-col items-center -translate-x-1/2 -translate-y-1/2"
              style={{ left: stagingPt.x, top: stagingPt.y }}
            >
              <div className="relative flex items-center justify-center">
                {currentNodeId === startNodeId && (
                  <span
                    className="map-reticle-spin pointer-events-none absolute -inset-3 rounded-full border-2 border-dashed border-[#8c1d18]/80"
                    aria-hidden="true"
                  />
                )}
                <StagingOutpostIcon className="h-11 w-11" />
                {currentNodeId === startNodeId && (
                  <div className="absolute -right-3 -top-2.5">
                    <CaravanMarkerIcon className="h-6 w-6" />
                  </div>
                )}
              </div>
              <span className="mt-1 rounded border border-[#3a2d1f]/70 bg-[#231c15]/90 px-2 py-0.5 map-stencil-stamp text-[9px] font-bold text-amber-200 shadow">
                STAGING OUTPOST · HQ
              </span>
            </div>

            {/* Interactive Map Objective Nodes */}
            {sectorMap.nodes.map((node) => {
              const pt = nodePositions.get(node.id);
              if (!pt) {
                return null;
              }

              const isBoss = node.type === 'NODE_BOSS';
              const availableEdge = availableEdgeByTarget.get(node.id);
              const isAvailable = Boolean(availableEdge);
              const isCurrent = currentNodeId === node.id;
              const isVisited = visitedNodeSet.has(node.id);
              const isReachable = reachable.nodeIds.has(node.id);
              const isLegendMatch = highlightedLegendType === node.type;
              const isOnHoveredSubpath = hoveredSubpath.nodeIds.has(node.id);
              const isHoveredViaEdge =
                availableEdge !== undefined && hoveredEdgeId === availableEdge.id;

              const gridRef = formatGridRef(node.row, node.col, isBoss);
              const meta = NODE_VISUAL_META[node.type];

              const handleEnter = (evt: React.MouseEvent<HTMLButtonElement>) => {
                if (isAvailable) {
                  soundManager.play('card_hover');
                }
                if (availableEdge) {
                  onHoverEdge(availableEdge.id);
                }
                onHoverTarget({
                  node,
                  edge: availableEdge,
                  anchorX: evt.clientX,
                  anchorY: evt.clientY,
                });
              };

              const handleLeave = () => {
                if (availableEdge) {
                  onHoverEdge(null);
                }
                onHoverTarget(null);
              };

              const handleClick = () => {
                if ((mobile.isMobile || mobile.isTouchDevice) && onInspectNode) {
                  if (availableEdge && selectedNodeId === node.id) {
                    soundManager.play('engine_move');
                    onTravel(availableEdge);
                    return;
                  }
                  soundManager.play('ui_click');
                  onInspectNode(node, availableEdge);
                  return;
                }
                if (!availableEdge) {
                  return;
                }
                soundManager.play('engine_move');
                onTravel(availableEdge);
              };

              if (isBoss) {
                return (
                  <button
                    key={node.id}
                    type="button"
                    data-testid={isAvailable ? 'route-node-NODE_BOSS' : 'map-node-boss'}
                    aria-disabled={!isAvailable}
                    tabIndex={isAvailable ? 0 : -1}
                    onMouseEnter={handleEnter}
                    onMouseLeave={handleLeave}
                    onClick={handleClick}
                    className={`absolute z-10 flex flex-col items-center -translate-x-1/2 -translate-y-1/2 transition-transform duration-150 focus:outline-none ${
                      isAvailable
                        ? 'cursor-pointer hover:scale-[1.07] active:scale-[0.97]'
                        : 'cursor-default hover:scale-[1.03]'
                    }`}
                    style={{ left: pt.x, top: pt.y }}
                    aria-label={`${sectorMeta.bossTitle} (${gridRef})`}
                  >
                    <div className="relative flex items-center justify-center">
                      {(isAvailable || isLegendMatch || isHoveredViaEdge) && (
                        <span
                          className="map-node-beacon pointer-events-none absolute -inset-3 rounded-full border-2 border-[#b91c1c] bg-amber-400/20"
                          aria-hidden="true"
                        />
                      )}
                      {isCurrent && (
                        <span
                          className="map-reticle-spin pointer-events-none absolute -inset-4 rounded-full border-2 border-dashed border-[#8c1d18]"
                          aria-hidden="true"
                        />
                      )}
                      <BossEmblemIcon
                        sector={sectorMap.sector}
                        className="h-24 w-24"
                      />
                      {isCurrent && (
                        <div className="absolute -right-2 -top-1">
                          <CaravanMarkerIcon className="h-7 w-7" />
                        </div>
                      )}
                    </div>
                    <span className="mt-1 rounded border border-[#8c1d18]/80 bg-[#241914]/92 px-2.5 py-0.5 map-stencil-stamp text-[10px] font-bold text-amber-200 shadow-md">
                      {sectorMeta.bossTitle}
                    </span>
                  </button>
                );
              }

              return (
                <button
                  key={node.id}
                  type="button"
                  data-testid={
                    isAvailable
                      ? `route-node-${node.type}`
                      : `map-node-${node.id}`
                  }
                  aria-disabled={!isAvailable}
                  tabIndex={isAvailable ? 0 : -1}
                  onMouseEnter={handleEnter}
                  onMouseLeave={handleLeave}
                  onClick={handleClick}
                  className={`group absolute z-10 flex flex-col items-center -translate-x-1/2 -translate-y-1/2 transition-transform duration-150 focus:outline-none ${
                    isAvailable
                      ? 'cursor-pointer hover:scale-[1.15] active:scale-[0.94]'
                      : 'cursor-default hover:scale-[1.06]'
                  } ${
                    !isReachable && !isVisited && !isCurrent && !isLegendMatch
                      ? 'opacity-35'
                      : ''
                  }`}
                  style={{ left: pt.x, top: pt.y }}
                  aria-label={`${meta.label} at Grid ${gridRef}`}
                >
                  <div className="relative flex h-11 w-11 items-center justify-center">
                    {/* Reachable objective halo */}
                    {isAvailable && (
                      <span
                        className={`map-node-beacon pointer-events-none absolute -inset-1.5 rounded-full border-2 ${
                          isHoveredViaEdge
                            ? 'border-amber-500 bg-amber-400/35'
                            : 'border-[#9a5514] bg-amber-300/25'
                        }`}
                        aria-hidden="true"
                      />
                    )}

                    {/* Legend spotlight brackets */}
                    {isLegendMatch && (
                      <span
                        className="pointer-events-none absolute -inset-2 rounded-sm border-2 border-amber-500 bg-amber-400/25 shadow-[0_0_12px_rgba(245,158,11,0.55)]"
                        aria-hidden="true"
                      />
                    )}

                    {/* Hovered future path halo */}
                    {!isAvailable && isOnHoveredSubpath && (
                      <span
                        className="pointer-events-none absolute -inset-1 rounded-full border-2 border-amber-600/85 bg-amber-300/25"
                        aria-hidden="true"
                      />
                    )}

                    {/* Visited grease-pencil ring */}
                    {isVisited && !isCurrent && (
                      <svg
                        viewBox="0 0 48 48"
                        className="pointer-events-none absolute -inset-1.5 h-14 w-14"
                        fill="none"
                        aria-hidden="true"
                      >
                        <circle
                          cx="24"
                          cy="24"
                          r="20"
                          stroke="#8c1d18"
                          strokeWidth="2.4"
                          strokeDasharray="108 14"
                          strokeLinecap="round"
                        />
                      </svg>
                    )}

                    {/* Current position brass bearing reticle */}
                    {isCurrent && (
                      <span
                        className="map-reticle-spin pointer-events-none absolute -inset-2.5 rounded-full border-2 border-dashed border-[#8c1d18]"
                        aria-hidden="true"
                      />
                    )}

                    <MapNodeIcon
                      type={node.type}
                      className={`h-10 w-10 transition-transform ${
                        isHoveredViaEdge ? 'scale-110' : ''
                      }`}
                    />

                    {/* Current Convoy Token Overlay */}
                    {isCurrent && (
                      <div className="absolute -right-2.5 -top-2.5">
                        <CaravanMarkerIcon className="h-6 w-6" />
                      </div>
                    )}

                    {/* Cleared micro-check stamp */}
                    {isVisited && !isCurrent && (
                      <span className="absolute -right-2 -top-1.5 rounded bg-[#8c1d18] px-1 py-0.2 font-mono text-[8px] font-extrabold text-amber-100 shadow">
                        CLR
                      </span>
                    )}
                  </div>

                  {/* Military Grid Reference Tag */}
                  <span
                    className={`mt-0.5 rounded px-1 font-mono text-[9px] font-bold tracking-wider ${
                      isCurrent
                        ? 'bg-[#1f2c1f] text-amber-200 shadow'
                        : isAvailable
                          ? 'bg-[#261d14]/90 text-amber-200 shadow'
                          : 'bg-[#d5c4a6]/75 text-[#2d2318]'
                    }`}
                  >
                    {isCurrent ? 'CONVOY' : gridRef}
                  </span>
                </button>
              );
            })}

            {/* Bottom Survey Scale Bar & Seed Footer */}
            <div className="pointer-events-none absolute inset-x-7 bottom-4 z-10 flex items-end justify-between border-t-2 border-[#362b1f]/45 pt-2.5 font-mono text-[9px] font-bold text-[#3a2d1f]/85">
              {/* Tactical KM Scale Bar */}
              <div className="flex flex-col gap-0.5">
                <div className="flex justify-between w-28 text-[8px]">
                  <span>0</span>
                  <span>10</span>
                  <span>20 KM</span>
                </div>
                <div className="flex h-1.5 w-28 border border-[#2e2419]">
                  <div className="w-1/4 bg-[#2e2419]" />
                  <div className="w-1/4 bg-transparent" />
                  <div className="w-1/4 bg-[#2e2419]" />
                  <div className="w-1/4 bg-transparent" />
                </div>
              </div>

              <span className="hidden sm:inline tracking-widest opacity-75">
                MAG. DECLINATION +04°E
              </span>

              <span className="border border-[#3a2d1f]/60 bg-[#dfd1b7]/70 px-1.5 py-0.5">
                SEED #{sectorMap.seed}
              </span>
            </div>
          </div>

          {/* Bottom Riveted Brass/Gunmetal Map-Board Clamping Bar */}
          <div className="map-board-clamp relative z-20 mx-[-10px] mt-[-6px] flex h-7 items-center justify-between rounded-sm px-10">
            <span className="font-mono text-[9px] text-stone-400">
              CLICK HIGHLIGHTED OBJECTIVE TO PLOT ADVANCE
            </span>
            <span className="map-stencil-stamp text-[9px] font-bold text-amber-300/80">
              GRID {sectorMap.regular_rows}×4 + BLOCKADE
            </span>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
});
