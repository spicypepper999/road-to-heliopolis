import { calculateTravelUpkeep } from '../engine/economy';
import { TERRAIN_CONFIGS, type MapEdge, type MapNode } from '../engine/map';
import { useGameStore } from '../store/useGameStore';
import type { NodeType } from '../types';

const NODE_STYLES: Record<
  NodeType,
  { label: string; badgeClass: string; icon: string }
> = {
  NODE_SKIRMISH: {
    label: 'Skirmish',
    badgeClass: 'border-orange-700/70 bg-orange-950/40 text-orange-200',
    icon: '⚔',
  },
  NODE_ELITE: {
    label: 'Elite',
    badgeClass: 'border-red-700/80 bg-red-950/50 text-red-200',
    icon: '☠',
  },
  NODE_BOSS: {
    label: 'Sector Boss',
    badgeClass: 'border-rose-500 bg-rose-950/70 text-rose-100',
    icon: '★',
  },
  NODE_SETTLEMENT: {
    label: 'Settlement',
    badgeClass: 'border-amber-600/70 bg-amber-950/40 text-amber-200',
    icon: '⌂',
  },
  NODE_UNKNOWN: {
    label: 'Unknown',
    badgeClass: 'border-purple-700/70 bg-purple-950/40 text-purple-200',
    icon: '?',
  },
  NODE_BIVOUAC: {
    label: 'Bivouac',
    badgeClass: 'border-emerald-700/70 bg-emerald-950/40 text-emerald-200',
    icon: '⛺',
  },
};

export function MapScreen() {
  const run = useGameStore((s) => s.run);
  const sectorMap = useGameStore((s) => s.sectorMap);
  const visitedNodeIds = useGameStore((s) => s.visitedNodeIds);
  const getAvailableEdges = useGameStore((s) => s.getAvailableEdges);
  const travelToNode = useGameStore((s) => s.travelToNode);

  const availableEdges = getAvailableEdges();
  const edgeByTargetId = new Map<string, MapEdge>(
    availableEdges.map((edge) => [edge.to_node_id, edge]),
  );

  // Group nodes by row (1..boss_row)
  const rows: MapNode[][] = [];
  for (let r = 1; r <= sectorMap.boss_row; r += 1) {
    rows.push(sectorMap.nodes.filter((n) => n.row === r));
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-stone-800 bg-stone-900/80 p-4">
        <div>
          <h2 className="text-lg font-bold text-stone-100">
            Sector {sectorMap.sector} Route Map — {sectorMap.name}
          </h2>
          <p className="text-xs text-stone-400">
            Select a highlighted destination node below. Terrain multipliers scale
            Vehicle Fuel upkeep.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {Object.values(TERRAIN_CONFIGS).map((t) => (
            <span
              key={t.id}
              className="rounded border border-stone-700 bg-stone-950 px-2 py-1 font-mono text-stone-300"
            >
              {t.name} ({t.fuel_mult}x Fuel)
            </span>
          ))}
        </div>
      </section>

      {availableEdges.length > 0 && (
        <section className="rounded-lg border border-amber-700/50 bg-amber-950/20 p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
            Available Next Routes
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {availableEdges.map((edge) => {
              const target = sectorMap.nodes.find((n) => n.id === edge.to_node_id);
              if (!target) {
                return null;
              }
              const style = NODE_STYLES[target.type];
              const upkeep = calculateTravelUpkeep(run.roster, edge.terrain);
              const terrain = TERRAIN_CONFIGS[edge.terrain];

              return (
                <button
                  key={edge.id}
                  type="button"
                  data-testid={`route-node-${target.type}`}
                  onClick={() => travelToNode(edge)}
                  className="flex flex-col items-start gap-1.5 rounded-lg border border-amber-500/70 bg-stone-900 p-3 text-left transition hover:bg-stone-800 hover:border-amber-400 cursor-pointer"
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="text-sm font-bold text-stone-100">
                      {style.icon} {style.label}
                    </span>
                    <span className="font-mono text-[11px] text-stone-400">
                      Row {target.row}
                    </span>
                  </div>
                  <span className="rounded bg-stone-950 px-1.5 py-0.5 font-mono text-[11px] text-amber-300">
                    {terrain.name} ({terrain.fuel_mult}x)
                  </span>
                  <span className="font-mono text-[11px] text-stone-300">
                    Upkeep: -{upkeep.fuel_cost} Fuel, -{upkeep.supply_cost} Sup
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-2.5" aria-label="Sector DAG">
        {rows.map((rowNodes, idx) => {
          const rowNum = idx + 1;
          return (
            <div
              key={rowNum}
              className="flex items-center gap-3 rounded-lg border border-stone-800/80 bg-stone-900/40 px-3 py-2"
            >
              <div className="w-16 shrink-0 font-mono text-xs text-stone-500">
                {rowNum === sectorMap.boss_row ? 'BOSS' : `ROW ${rowNum}`}
              </div>
              <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {rowNodes.map((node) => {
                  const style = NODE_STYLES[node.type];
                  const incomingAvailableEdge = edgeByTargetId.get(node.id);
                  const isCurrent = run.current_node_id === node.id;
                  const isVisited = visitedNodeIds.includes(node.id);

                  const cardClasses = incomingAvailableEdge
                    ? 'border-amber-400 ring-1 ring-amber-400/50 bg-stone-900 hover:bg-stone-800 cursor-pointer'
                    : isCurrent
                      ? 'border-sky-400 bg-sky-950/40'
                      : isVisited
                        ? 'border-stone-800 bg-stone-950/60 opacity-50'
                        : `${style.badgeClass} opacity-80`;

                  const terrainTag = incomingAvailableEdge
                    ? TERRAIN_CONFIGS[incomingAvailableEdge.terrain].name
                    : node.outgoing_edges[0]
                      ? TERRAIN_CONFIGS[node.outgoing_edges[0].terrain].name
                      : null;

                  return (
                    <button
                      key={node.id}
                      type="button"
                      disabled={!incomingAvailableEdge}
                      onClick={() => {
                        if (incomingAvailableEdge) {
                          travelToNode(incomingAvailableEdge);
                        }
                      }}
                      className={`flex flex-col items-start rounded border px-3 py-2 text-left text-xs transition ${cardClasses}`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="font-semibold">
                          {style.icon} {style.label}
                        </span>
                        {isCurrent && (
                          <span className="rounded bg-sky-500/30 px-1.5 text-[10px] font-mono text-sky-200">
                            HERE
                          </span>
                        )}
                      </div>
                      {terrainTag && (
                        <span className="mt-1 font-mono text-[10px] text-stone-400">
                          {incomingAvailableEdge ? 'Via: ' : 'Next: '}
                          {terrainTag}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>
    </main>
  );
}
