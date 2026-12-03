import { soundManager } from '../../audio/soundManager';
import { calculateTravelUpkeep } from '../../engine/economy';
import {
  calculateBountyAmbushChance,
  TERRAIN_CONFIGS,
  type MapEdge,
  type SectorMap,
} from '../../engine/map';
import type { NodeType, RunState, TerrainType } from '../../types';
import { FuelIcon, SuppliesIcon } from '../icons/DieselIcons';
import { MapNodeIcon, TerrainRouteIcon } from './MapIcons';
import {
  formatGridRef,
  NODE_VISUAL_META,
  SECTOR_INTEL_META,
  TERRAIN_VISUAL_META,
} from './mapVisualConfig';

const LEGEND_ORDER: readonly NodeType[] = [
  'NODE_SKIRMISH',
  'NODE_ELITE',
  'NODE_SETTLEMENT',
  'NODE_UNKNOWN',
  'NODE_BIVOUAC',
  'NODE_BOSS',
];

const TERRAIN_ORDER: readonly TerrainType[] = [
  'HARDPACK_ROAD',
  'SALT_FLATS',
  'DEEP_DUNES',
  'RAIDER_PASS',
];

interface MapLegendPanelProps {
  run: RunState;
  sectorMap: SectorMap;
  availableEdges: MapEdge[];
  remainingCounts: Record<NodeType, number>;
  highlightedLegendType: NodeType | null;
  hoveredEdgeId: string | null;
  onHoverLegendType: (type: NodeType | null) => void;
  onHoverEdge: (edgeId: string | null) => void;
  onTravel: (edge: MapEdge) => void;
  onCenterConvoy: () => void;
  onInspectBoss: () => void;
  onRerollSeed?: () => void;
}

export function MapLegendPanel({
  run,
  sectorMap,
  availableEdges,
  remainingCounts,
  highlightedLegendType,
  hoveredEdgeId,
  onHoverLegendType,
  onHoverEdge,
  onTravel,
  onCenterConvoy,
  onInspectBoss,
  onRerollSeed,
}: MapLegendPanelProps) {
  const sectorMeta = SECTOR_INTEL_META[sectorMap.sector];
  const currentNode = sectorMap.nodes.find((n) => n.id === run.current_node_id);
  const currentRow = currentNode?.row ?? 0;
  const progressPct = Math.min(
    100,
    Math.round((currentRow / sectorMap.boss_row) * 100),
  );
  const canReroll =
    run.current_node_id === `s${sectorMap.sector}_start` &&
    sectorMap.sector === 1 &&
    Boolean(onRerollSeed);

  return (
    <aside
      aria-label="Tactical Command Dossier"
      className="flex flex-col gap-3 lg:w-[312px] lg:shrink-0"
    >
      {/* Sector Operational Brief & Camera Controls */}
      <section className="panel-riveted rounded-lg p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="map-stencil-stamp text-[10px] font-bold text-amber-400/90">
              {sectorMeta.code}
            </div>
            <h2 className="stencil-heading mt-0.5 text-base font-bold text-stone-100">
              Sector {sectorMap.sector}: {sectorMap.name}
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-stone-400">
              Target: <span className="text-rose-300">{sectorMeta.bossTitle}</span>
            </p>
          </div>
          <span className="rounded border border-amber-700/60 bg-stone-950/90 px-2 py-0.5 font-mono text-[10px] text-amber-300">
            #{sectorMap.seed}
          </span>
        </div>

        {/* Advance Progress Bar */}
        <div className="mt-3 space-y-1">
          <div className="flex justify-between font-mono text-[10px] text-stone-400">
            <span>ADVANCE PROGRESS</span>
            <span className="text-amber-200">
              {currentRow === 0
                ? 'STAGING HQ'
                : currentRow === sectorMap.boss_row
                  ? 'BLOCKADE'
                  : `ROW ${currentRow} / ${sectorMap.regular_rows}`}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded bg-stone-950 border border-stone-800">
            <div
              className="h-full bg-gradient-to-r from-amber-700 via-amber-500 to-yellow-300 transition-all duration-500"
              style={{ width: `${Math.max(4, progressPct)}%` }}
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              soundManager.play('ui_click');
              onCenterConvoy();
            }}
            className="flex-1 rounded border border-amber-700/70 bg-stone-900/90 px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-200 transition hover:border-amber-400 hover:bg-stone-800 cursor-pointer"
          >
            Center Convoy
          </button>
          <button
            type="button"
            onClick={() => {
              soundManager.play('ui_click');
              onInspectBoss();
            }}
            className="flex-1 rounded border border-rose-800/70 bg-rose-950/40 px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-rose-200 transition hover:border-rose-500 hover:bg-rose-900/50 cursor-pointer"
          >
            View Blockade
          </button>
          {canReroll && onRerollSeed && (
            <button
              type="button"
              data-testid="reroll-map-seed-btn"
              onClick={() => {
                soundManager.play('ui_click');
                onRerollSeed();
              }}
              className="w-full rounded border border-stone-700 bg-stone-950/80 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-stone-300 transition hover:border-amber-500 hover:text-amber-200 cursor-pointer"
            >
              Generate New Chart Seed
            </button>
          )}
        </div>
      </section>

      {/* Immediate Available Next Waypoints */}
      {availableEdges.length > 0 && (
        <section className="panel-riveted rounded-lg p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="stencil-heading text-xs font-bold text-amber-300">
              Plotted Next Waypoints
            </h3>
            <span className="font-mono text-[10px] text-stone-400">
              {availableEdges.length} {availableEdges.length === 1 ? 'ROUTE' : 'ROUTES'}
            </span>
          </div>

          <div className="space-y-2">
            {availableEdges.map((edge) => {
              const target = sectorMap.nodes.find((n) => n.id === edge.to_node_id);
              if (!target) {
                return null;
              }
              const meta = NODE_VISUAL_META[target.type];
              const terrain = TERRAIN_CONFIGS[edge.terrain];
              const terrainVisual = TERRAIN_VISUAL_META[edge.terrain];
              const upkeep = calculateTravelUpkeep(run.roster, edge.terrain);
              const fuelShort = run.resources.fuel < upkeep.fuel_cost;
              const supplyShort = run.resources.supplies < upkeep.supply_cost;
              const ambushChance =
                target.type === 'NODE_UNKNOWN'
                  ? calculateBountyAmbushChance(run.resources.bounty, edge)
                  : 0;
              const isHighlighted = hoveredEdgeId === edge.id;
              const gridRef = formatGridRef(
                target.row,
                target.col,
                target.type === 'NODE_BOSS',
              );

              return (
                <button
                  key={edge.id}
                  type="button"
                  data-testid={`route-card-${target.type}`}
                  onMouseEnter={() => {
                    soundManager.play('card_hover');
                    onHoverEdge(edge.id);
                  }}
                  onMouseLeave={() => onHoverEdge(null)}
                  onClick={() => {
                    soundManager.play('engine_move');
                    onTravel(edge);
                  }}
                  className={`w-full rounded border p-2.5 text-left transition cursor-pointer ${
                    isHighlighted
                      ? 'border-amber-400 bg-amber-950/40 shadow-[0_0_16px_rgba(242,192,99,0.22)]'
                      : 'border-amber-700/55 bg-stone-950/75 hover:border-amber-400 hover:bg-stone-900/90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MapNodeIcon type={target.type} className="h-6 w-6 shrink-0" />
                      <div>
                        <div className="text-xs font-bold text-stone-100 leading-tight">
                          {target.type === 'NODE_BOSS'
                            ? sectorMeta.bossTitle
                            : meta.label}
                        </div>
                        <div className="font-mono text-[10px] text-stone-400">
                          GRID {gridRef}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${terrainVisual.pillClass}`}
                    >
                      {terrain.name}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-stone-800/80 pt-1.5 font-mono text-[10px]">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          fuelShort ? 'font-bold text-red-400' : 'text-orange-200'
                        }`}
                      >
                        <FuelIcon className="h-3 w-3" />-{upkeep.fuel_cost}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          supplyShort
                            ? 'font-bold text-red-400'
                            : 'text-emerald-200'
                        }`}
                      >
                        <SuppliesIcon className="h-3 w-3" />-{upkeep.supply_cost}
                      </span>
                    </div>

                    <span className="text-stone-400">
                      {terrain.fuel_mult}x Fuel
                    </span>
                  </div>

                  {(fuelShort || supplyShort || ambushChance > 0) && (
                    <div className="mt-1.5 flex flex-wrap gap-1 font-mono text-[9px]">
                      {fuelShort && (
                        <span className="rounded border border-red-600/80 bg-red-950/80 px-1.5 py-0.5 text-red-200">
                          FUEL DEFICIT (-2 HP VEH)
                        </span>
                      )}
                      {supplyShort && (
                        <span className="rounded border border-red-600/80 bg-red-950/80 px-1.5 py-0.5 text-red-200">
                          SUPPLY DEFICIT (-2 HP INF)
                        </span>
                      )}
                      {ambushChance > 0 && (
                        <span className="rounded border border-rose-600/80 bg-rose-950/80 px-1.5 py-0.5 text-rose-200">
                          AMBUSH {Math.round(ambushChance * 100)}%
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Interactive Tactical Legend (Hover to Spotlight on Chart) */}
      <section className="panel-riveted rounded-lg p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="stencil-heading text-xs font-bold text-stone-200">
            Chart Symbology
          </h3>
          <span className="font-mono text-[10px] text-stone-400">
            Hover to highlight
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
          {LEGEND_ORDER.map((type) => {
            const meta = NODE_VISUAL_META[type];
            const count = remainingCounts[type];
            const isSelected = highlightedLegendType === type;

            return (
              <div
                key={type}
                data-testid={`legend-item-${type}`}
                onMouseEnter={() => onHoverLegendType(type)}
                onMouseLeave={() => onHoverLegendType(null)}
                className={`flex items-center justify-between gap-2 rounded border px-2 py-1.5 text-xs transition cursor-default ${
                  isSelected
                    ? 'border-amber-400 bg-amber-950/45 text-amber-100'
                    : 'border-stone-800 bg-stone-950/60 text-stone-300 hover:border-amber-700/70'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MapNodeIcon type={type} className="h-5 w-5 shrink-0" />
                  <span className="truncate font-semibold">{meta.label}</span>
                </div>
                <span className="shrink-0 rounded bg-stone-900 px-1.5 py-0.5 font-mono text-[10px] text-stone-400">
                  {count}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Terrain Route Key */}
      <section className="panel-riveted rounded-lg p-3.5 space-y-2">
        <h3 className="stencil-heading text-xs font-bold text-stone-200">
          Terrain Route Key
        </h3>
        <div className="space-y-1.5">
          {TERRAIN_ORDER.map((terrainId) => {
            const config = TERRAIN_CONFIGS[terrainId];
            const visual = TERRAIN_VISUAL_META[terrainId];
            return (
              <div
                key={terrainId}
                className="flex flex-col gap-0.5 rounded border border-stone-800/90 bg-stone-950/60 px-2.5 py-1.5 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <TerrainRouteIcon terrain={terrainId} className="h-3.5 w-7 shrink-0" />
                    <span className="font-semibold text-stone-200">
                      {config.name}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] font-semibold text-amber-200/90 whitespace-nowrap">
                    {config.fuel_mult}x Fuel
                  </span>
                </div>
                {visual.shortEffect.includes('·') && (
                  <div className="pl-9 font-mono text-[9.5px] text-stone-400">
                    {visual.shortEffect.split('·').slice(1).join('·').trim()}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </aside>
  );
}
