import { RELIC_BY_ID } from '../data';
import { useGameStore } from '../store/useGameStore';
import { AudioControls } from './AudioControls';
import type { InspectorTab } from './CaravanDrawer';
import { FactionBadge } from './FactionBadge';

interface TopResourceBarProps {
  onOpenInspector: (tab: InspectorTab) => void;
}

export function TopResourceBar({ onOpenInspector }: TopResourceBarProps) {
  const run = useGameStore((s) => s.run);
  const combat = useGameStore((s) => s.combat);
  const sectorMap = useGameStore((s) => s.sectorMap);
  const statusBanner = useGameStore((s) => s.statusBanner);
  const resetRun = useGameStore((s) => s.resetRun);

  const activeResources =
    run.phase === 'COMBAT_STATE' && combat ? combat.resources : run.resources;
  const { scrap, fuel, supplies, ammo, cargo, max_cargo, bounty } =
    activeResources;

  const activeUnits =
    run.phase === 'COMBAT_STATE' && combat ? combat.player_units : run.roster;
  const aliveUnitCount = activeUnits.filter((u) => u.current_hull > 0).length;

  return (
    <header className="sticky top-0 z-30 border-b border-amber-900/50 bg-stone-950/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="text-sm font-bold uppercase tracking-widest text-amber-400">
              Road to Heliopolis
            </h1>
            <p className="text-xs text-stone-400">
              Sector {run.sector}: {sectorMap.name} ·{' '}
              <span className="font-mono text-stone-300">{run.phase}</span>
            </p>
          </div>
          <FactionBadge
            onOpenFactionTab={() => onOpenInspector('FACTION')}
          />
        </div>

        <div
          className="flex flex-wrap items-center gap-2 text-xs font-mono"
          aria-label="Caravan Resources"
        >
          <span className="rounded border border-stone-700 bg-stone-900 px-2.5 py-1 text-amber-300">
            SCRAP: <strong>{scrap}</strong>
          </span>
          <span
            className={`rounded border px-2.5 py-1 ${
              fuel === 0
                ? 'border-red-600 bg-red-950/70 text-red-200'
                : 'border-stone-700 bg-stone-900 text-orange-300'
            }`}
          >
            FUEL: <strong>{fuel}</strong>
          </span>
          <span
            className={`rounded border px-2.5 py-1 ${
              supplies === 0
                ? 'border-red-600 bg-red-950/70 text-red-200'
                : 'border-stone-700 bg-stone-900 text-emerald-300'
            }`}
          >
            SUPPLIES: <strong>{supplies}</strong>
          </span>
          <span className="rounded border border-stone-700 bg-stone-900 px-2.5 py-1 text-sky-300">
            AMMO: <strong>{ammo}</strong>
          </span>
          <span className="rounded border border-amber-700/70 bg-amber-950/40 px-2.5 py-1 text-amber-200">
            CARGO:{' '}
            <strong>
              {cargo}/{max_cargo}
            </strong>
          </span>
          <span
            className={`rounded border px-2.5 py-1 ${
              bounty >= 2
                ? 'border-red-500 bg-red-950/80 text-red-200'
                : 'border-stone-700 bg-stone-900 text-rose-300'
            }`}
          >
            BOUNTY: <strong>{bounty}/3</strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="open-units-btn"
            onClick={() => onOpenInspector('UNITS')}
            className="rounded border border-sky-700/70 bg-sky-950/40 px-2.5 py-1 text-xs font-semibold text-sky-200 transition hover:border-sky-400 hover:bg-sky-900/50 cursor-pointer"
          >
            Units ({aliveUnitCount}/6)
          </button>
          <button
            type="button"
            data-testid="open-deck-btn"
            onClick={() => onOpenInspector('DECK')}
            className="rounded border border-amber-700/70 bg-amber-950/40 px-2.5 py-1 text-xs font-semibold text-amber-200 transition hover:border-amber-400 hover:bg-amber-900/50 cursor-pointer"
          >
            Deck ({run.deck.length})
          </button>
          <button
            type="button"
            data-testid="open-relics-btn"
            title={
              run.relics
                .map((id) => RELIC_BY_ID.get(id)?.name ?? id)
                .join(', ') || 'No relics'
            }
            onClick={() => onOpenInspector('RELICS')}
            className="rounded border border-purple-700/70 bg-purple-950/40 px-2.5 py-1 text-xs font-semibold text-purple-200 transition hover:border-purple-400 hover:bg-purple-900/50 cursor-pointer"
          >
            Relics ({run.relics.length})
          </button>
          <AudioControls />
          <button
            type="button"
            onClick={() => resetRun()}
            className="rounded border border-stone-700 bg-stone-900 px-2.5 py-1 text-xs font-medium text-stone-200 hover:border-amber-600 hover:text-amber-300 cursor-pointer"
          >
            New Run
          </button>
        </div>
      </div>

      {run.relics.length > 0 && (
        <div
          data-testid="relics-bar"
          className="border-t border-stone-800/80 bg-stone-950/90 px-4 py-1"
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-mono uppercase tracking-wider text-purple-400">
              Relics:
            </span>
            {run.relics.map((relicId) => {
              const relic = RELIC_BY_ID.get(relicId);
              if (!relic) {
                return null;
              }
              return (
                <button
                  key={relic.id}
                  type="button"
                  title={relic.description}
                  onClick={() => onOpenInspector('RELICS')}
                  className="rounded border border-purple-800/60 bg-purple-950/40 px-2 py-0.5 font-medium text-purple-200 transition hover:border-purple-400 hover:bg-purple-900/50 cursor-pointer"
                >
                  ✦ {relic.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {statusBanner && (
        <div className="border-t border-stone-800 bg-stone-900/90 px-4 py-1 text-center text-xs text-amber-200">
          {statusBanner}
        </div>
      )}
    </header>
  );
}
