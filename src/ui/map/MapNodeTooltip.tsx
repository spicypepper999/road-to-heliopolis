import { memo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { calculateTravelUpkeep } from '../../engine/economy';
import {
  calculateBountyAmbushChance,
  TERRAIN_CONFIGS,
  type MapEdge,
  type MapNode,
} from '../../engine/map';
import type { RunState } from '../../types';
import { FuelIcon, SuppliesIcon } from '../icons/DieselIcons';
import { MapNodeIcon, TerrainRouteIcon } from './MapIcons';
import {
  formatGridRef,
  NODE_VISUAL_META,
  SECTOR_INTEL_META,
  TERRAIN_VISUAL_META,
} from './mapVisualConfig';

export interface HoveredMapTarget {
  node: MapNode;
  edge?: MapEdge;
  anchorX: number;
  anchorY: number;
}

interface MapNodeTooltipProps {
  target: HoveredMapTarget | null;
  run: RunState;
  isCurrent: boolean;
  isVisited: boolean;
  isReachable: boolean;
  availableEdge?: MapEdge;
}

const TOOLTIP_WIDTH = 280;

function computeClampedTooltipCoords(
  anchorX: number,
  anchorY: number,
): { left: number; top: number } {
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const placeLeft = anchorX + 24 + TOOLTIP_WIDTH > viewportW - 12;
  const left = placeLeft
    ? Math.max(12, anchorX - TOOLTIP_WIDTH - 18)
    : Math.min(viewportW - TOOLTIP_WIDTH - 12, anchorX + 20);
  const top = Math.max(14, Math.min(viewportH - 230, anchorY - 40));
  return { left, top };
}

export const MapNodeTooltip = memo(function MapNodeTooltip({
  target,
  run,
  isCurrent,
  isVisited,
  isReachable,
  availableEdge,
}: MapNodeTooltipProps) {
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const isOpen = target !== null;

  // Update tooltip position smoothly on pointer movement directly via DOM transform
  // without triggering any React state updates or MapScreen/MapCanvas re-renders.
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') {
      return;
    }

    let rafId = 0;
    let latestX = 0;
    let latestY = 0;

    const handleMove = (e: MouseEvent) => {
      latestX = e.clientX;
      latestY = e.clientY;
      if (rafId !== 0) {
        return;
      }
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const el = tooltipRef.current;
        if (!el) {
          return;
        }
        const { left, top } = computeClampedTooltipCoords(latestX, latestY);
        el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
      });
    };

    window.addEventListener('mousemove', handleMove, { passive: true });
    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('mousemove', handleMove);
    };
  }, [isOpen]);

  if (!target || typeof document === 'undefined') {
    return null;
  }

  const { node, anchorX, anchorY } = target;
  const edge = target.edge ?? availableEdge;
  const meta = NODE_VISUAL_META[node.type];
  const isBoss = node.type === 'NODE_BOSS';
  const gridRef = formatGridRef(node.row, node.col, isBoss);
  const sectorMeta = SECTOR_INTEL_META[node.sector];

  const statusTag = availableEdge
    ? { label: 'PLOT ROUTE NOW', cls: 'border-amber-500/80 bg-amber-950/70 text-amber-200' }
    : isCurrent
      ? { label: 'CONVOY POSITION', cls: 'border-emerald-500/80 bg-emerald-950/70 text-emerald-200' }
      : isVisited
        ? { label: 'CLEARED', cls: 'border-stone-600 bg-stone-900 text-stone-400' }
        : isReachable
          ? { label: 'REACHABLE AHEAD', cls: 'border-sky-700/70 bg-sky-950/60 text-sky-200' }
          : { label: 'BYPASSED', cls: 'border-stone-700 bg-stone-950 text-stone-500' };

  const upkeep = edge ? calculateTravelUpkeep(run.roster, edge.terrain) : null;
  const fuelShort = upkeep ? run.resources.fuel < upkeep.fuel_cost : false;
  const supplyShort = upkeep ? run.resources.supplies < upkeep.supply_cost : false;
  const terrainConfig = edge ? TERRAIN_CONFIGS[edge.terrain] : null;
  const terrainVisual = edge ? TERRAIN_VISUAL_META[edge.terrain] : null;
  const ambushChance =
    node.type === 'NODE_UNKNOWN' ||
    (node.type === 'NODE_SKIRMISH' && edge?.terrain === 'RAIDER_PASS')
      ? calculateBountyAmbushChance(run.resources.bounty, edge)
      : 0;

  const { left, top } = computeClampedTooltipCoords(anchorX, anchorY);

  return createPortal(
    <div
      ref={tooltipRef}
      role="tooltip"
      className="pointer-events-none z-50 w-[280px] rounded-md panel-riveted p-3 text-xs text-stone-100 shadow-2xl"
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        transform: `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`,
      }}
    >
      <div className="flex items-start justify-between gap-2 border-b border-stone-700/80 pb-2">
        <div className="flex items-center gap-2">
          <MapNodeIcon type={node.type} className="h-7 w-7 shrink-0" />
          <div>
            <div className="stencil-heading text-[13px] font-bold text-amber-200 leading-tight">
              {isBoss ? sectorMeta.bossTitle : meta.label}
            </div>
            <div className="font-mono text-[10px] text-stone-400">
              GRID {gridRef} · {isBoss ? 'SECTOR BOSS' : `ROW ${node.row}`}
            </div>
          </div>
        </div>
        <span
          className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider ${statusTag.cls}`}
        >
          {statusTag.label}
        </span>
      </div>

      <p className="mt-2 text-[11px] leading-snug text-stone-300">
        {meta.description}
      </p>

      {edge && terrainConfig && terrainVisual && upkeep && (
        <div className="mt-2.5 space-y-1.5 rounded border border-stone-700/80 bg-stone-950/85 p-2">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-stone-200">
              <TerrainRouteIcon terrain={edge.terrain} className="h-3.5 w-6" />
              {terrainConfig.name}
            </span>
            <span
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${terrainVisual.pillClass}`}
            >
              {terrainConfig.fuel_mult}x Fuel
            </span>
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px]">
            <span
              className={`inline-flex items-center gap-1 ${
                fuelShort ? 'font-bold text-red-400' : 'text-orange-200'
              }`}
            >
              <FuelIcon className="h-3.5 w-3.5" />-{upkeep.fuel_cost} Fuel
            </span>
            <span
              className={`inline-flex items-center gap-1 ${
                supplyShort ? 'font-bold text-red-400' : 'text-emerald-200'
              }`}
            >
              <SuppliesIcon className="h-3.5 w-3.5" />-{upkeep.supply_cost} Sup
            </span>
          </div>

          {terrainConfig.scrap_mult > 1 && (
            <div className="font-mono text-[10px] text-amber-300">
              +20% Scrap reward if destination is combat
            </div>
          )}

          {ambushChance > 0 && (
            <div className="rounded border border-red-700/70 bg-red-950/60 px-1.5 py-1 font-mono text-[10px] text-red-200">
              BOUNTY AMBUSH RISK: {Math.round(ambushChance * 100)}%
            </div>
          )}

          {(fuelShort || supplyShort) && (
            <div className="rounded border border-red-600/80 bg-red-950/75 px-1.5 py-1 font-mono text-[10px] text-red-200">
              {fuelShort && <div>FUEL DEFICIT: -2 Health to all VEHICLES</div>}
              {supplyShort && (
                <div>SUPPLY DEFICIT: -2 Health to all INFANTRY/CREW</div>
              )}
            </div>
          )}
        </div>
      )}

      {availableEdge && (
        <div className="mt-2 text-center font-mono text-[10px] uppercase tracking-widest text-amber-300">
          Click objective to dispatch convoy
        </div>
      )}
    </div>,
    document.body,
  );
});
