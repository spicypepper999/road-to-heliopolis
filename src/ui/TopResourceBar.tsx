import { useGameStore } from '../store/useGameStore';

export function TopResourceBar() {
  const run = useGameStore((s) => s.run);
  const combat = useGameStore((s) => s.combat);
  const sectorMap = useGameStore((s) => s.sectorMap);
  const statusBanner = useGameStore((s) => s.statusBanner);
  const resetRun = useGameStore((s) => s.resetRun);

  const activeResources =
    run.phase === 'COMBAT_STATE' && combat ? combat.resources : run.resources;
  const { scrap, fuel, supplies, ammo, cargo, max_cargo, bounty } =
    activeResources;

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
          <span className="hidden text-xs text-stone-400 sm:inline">
            Deck: {run.deck.length} · Units:{' '}
            {run.roster.filter((u) => u.current_hull > 0).length}/6
          </span>
          <button
            type="button"
            onClick={() => resetRun()}
            className="rounded border border-stone-700 bg-stone-900 px-2.5 py-1 text-xs font-medium text-stone-200 hover:border-amber-600 hover:text-amber-300"
          >
            New Run
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="border-t border-stone-800 bg-stone-900/90 px-4 py-1 text-center text-xs text-amber-200">
          {statusBanner}
        </div>
      )}
    </header>
  );
}
