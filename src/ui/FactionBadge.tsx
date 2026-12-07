import { CARD_BY_ID, FACTION_BY_ID } from '../data';
import { useGameStore } from '../store/useGameStore';

interface FactionBadgeProps {
  onOpenFactionTab: () => void;
}

export function FactionBadge({ onOpenFactionTab }: FactionBadgeProps) {
  const run = useGameStore((s) => s.run);
  const combat = useGameStore((s) => s.combat);

  const faction = FACTION_BY_ID.get(run.faction_id);
  if (!faction) {
    return null;
  }

  const inCombat = run.phase === 'COMBAT_STATE' && combat !== null;
  const activePowers = inCombat && combat ? combat.active_powers : [];
  const spotterDiscount =
    inCombat && combat ? combat.next_artillery_discount : null;
  const activeBuffCount = activePowers.length + (spotterDiscount ? 1 : 0);

  return (
    <div className="group relative inline-flex items-center">
      <button
        type="button"
        data-testid="faction-badge"
        onClick={onOpenFactionTab}
        className="inline-flex items-center gap-1.5 rounded border border-amber-700/70 bg-amber-950/40 px-2.5 py-1 text-xs font-bold text-amber-200 transition hover:border-amber-400 hover:bg-amber-900/50 cursor-pointer"
      >
        <span>⚑ {faction.name}</span>
        {activeBuffCount > 0 && (
          <span className="rounded bg-emerald-600/80 px-1 font-mono text-[10px] text-stone-950">
            +{activeBuffCount}
          </span>
        )}
      </button>

      {/* Rich Hover Tooltip Explaining All Faction Passives & Active Combat Buffs */}
      <div
        role="tooltip"
        data-testid="faction-tooltip"
        className="rth-hover-only pointer-events-none invisible absolute left-0 top-full z-50 mt-2 w-80 rounded-lg border border-amber-700/80 bg-stone-950 p-3 text-left opacity-0 shadow-2xl transition-opacity group-hover:visible group-hover:opacity-100"
      >
        <div className="border-b border-stone-800 pb-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-amber-300">
              ⚑ {faction.name}
            </span>
            <span className="font-mono text-[10px] text-stone-400">
              Click to inspect
            </span>
          </div>
          <p className="mt-0.5 text-[11px] leading-snug text-stone-400">
            {faction.theme}
          </p>
        </div>

        <div className="mt-2 space-y-2">
          {faction.passives.map((passive) => (
            <div
              key={passive.id}
              className={`rounded border p-2 ${
                passive.kind === 'STRENGTH'
                  ? 'border-emerald-800/60 bg-emerald-950/30'
                  : 'border-rose-800/60 bg-rose-950/30'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold text-stone-100">
                  {passive.name}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                    passive.kind === 'STRENGTH'
                      ? 'bg-emerald-900/80 text-emerald-200'
                      : 'bg-rose-900/80 text-rose-200'
                  }`}
                >
                  {passive.kind}
                </span>
              </div>
              <ul className="mt-1 list-disc space-y-0.5 pl-3.5 text-[11px] leading-snug text-stone-300">
                {passive.details.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {(activePowers.length > 0 || spotterDiscount) && (
          <div className="mt-2 border-t border-stone-800 pt-2 space-y-1">
            <div className="font-mono text-[10px] font-bold uppercase text-amber-400">
              Active Combat Buffs
            </div>
            {spotterDiscount && (
              <div className="rounded bg-orange-950/50 px-2 py-1 text-[11px] text-orange-200">
                <strong>Forward Observer:</strong> Next ARTILLERY card costs -
                {spotterDiscount.cp} CP and -{spotterDiscount.ammo} Ammo.
              </div>
            )}
            {activePowers.map((powerId) => {
              const card = CARD_BY_ID.get(powerId);
              return (
                <div
                  key={powerId}
                  className="rounded bg-amber-950/40 px-2 py-1 text-[11px] text-amber-200"
                >
                  <strong>{card?.name ?? powerId}:</strong>{' '}
                  {card?.description ?? 'Active combat power.'}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
