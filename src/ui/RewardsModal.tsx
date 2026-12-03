import { CARD_BY_ID, RELIC_BY_ID } from '../data';
import { CARD_DRAFT_SKIP_SCRAP } from '../engine/economy';
import { useGameStore } from '../store/useGameStore';
import {
  CARD_UNIT_TAG_STYLES,
  CardDescription,
  getMatchingUnitNames,
} from './CardDescription';

export function RewardsModal() {
  const run = useGameStore((s) => s.run);
  const pendingRewards = useGameStore((s) => s.pendingRewards);
  const claimCombatRewards = useGameStore((s) => s.claimCombatRewards);

  if (run.phase !== 'POST_NODE_REWARDS' || !pendingRewards) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 pt-16">
      <div className="w-full max-w-3xl rounded-lg border border-amber-600/80 bg-stone-900 p-5 shadow-2xl space-y-4">
        <header className="border-b border-stone-800 pb-3">
          <h2 className="text-lg font-bold text-amber-300">Combat Salvage</h2>
          <p className="font-mono text-xs text-stone-300">
            +{pendingRewards.scrap} Scrap · +{pendingRewards.fuel} Fuel · +
            {pendingRewards.supplies} Supplies · +{pendingRewards.ammo} Ammo
          </p>
          {pendingRewards.relic_id && (
            <p className="mt-1 text-xs text-amber-200">
              Relic Acquired:{' '}
              <strong>
                {RELIC_BY_ID.get(pendingRewards.relic_id)?.name ??
                  pendingRewards.relic_id}
              </strong>
            </p>
          )}
        </header>

        {pendingRewards.card_draft_ids.length > 0 ? (
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase text-stone-400">
              Draft 1 Faction Card
            </h3>
            <div className="grid gap-3 sm:grid-cols-3">
              {pendingRewards.card_draft_ids.map((cardId) => {
                const card = CARD_BY_ID.get(cardId);
                if (!card) {
                  return null;
                }
                const tagStyle = CARD_UNIT_TAG_STYLES[card.unit_tag];
                const matchingUnits = getMatchingUnitNames(
                  card.unit_tag,
                  run.roster,
                  card.unit_id,
                );

                return (
                  <button
                    key={cardId}
                    type="button"
                    onClick={() => claimCombatRewards(cardId)}
                    className={`flex flex-col justify-between rounded-lg border border-stone-700 bg-stone-950 p-3 text-left transition hover:border-amber-400 cursor-pointer ${tagStyle.accentBorderClass}`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-sm font-bold text-stone-100">
                          {card.name}
                        </span>
                        <span
                          data-testid={`reward-card-cp-${card.id}`}
                          className="shrink-0 rounded bg-amber-600/30 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200"
                        >
                          {card.cp_cost === null ? '—' : `${card.cp_cost} CP`}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
                        <span
                          className={`rounded px-1.5 py-0.5 font-bold ${tagStyle.badgeClass}`}
                        >
                          {tagStyle.icon} {tagStyle.label}
                        </span>
                        <span
                          data-testid={`reward-card-rarity-${card.id}`}
                          className={`rounded border px-1.5 py-0.5 font-bold ${
                            card.rarity === 'RARE'
                              ? 'border-amber-500/70 bg-amber-950/60 text-amber-300'
                              : card.rarity === 'UNCOMMON'
                                ? 'border-sky-500/70 bg-sky-950/60 text-sky-300'
                                : 'border-stone-700 bg-stone-900 text-stone-300'
                          }`}
                        >
                          {card.rarity}
                        </span>
                        {card.resource_cost.ammo && (
                          <span className="rounded bg-sky-950 px-1 py-0.5 text-sky-300">
                            {card.resource_cost.ammo} Ammo
                          </span>
                        )}
                        {card.resource_cost.fuel && (
                          <span className="rounded bg-orange-950 px-1 py-0.5 text-orange-300">
                            {card.resource_cost.fuel} Fuel
                          </span>
                        )}
                      </div>

                      <div
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                          matchingUnits.length > 0
                            ? 'bg-stone-900 text-stone-300'
                            : 'bg-red-950/60 text-red-300'
                        }`}
                      >
                        {matchingUnits.length > 0
                          ? `For: ${matchingUnits.join(', ')}`
                          : '⚠ No matching unit in roster'}
                      </div>

                      <CardDescription
                        text={card.description}
                        className="text-xs leading-snug text-stone-300"
                      />
                    </div>

                    <div className="mt-2 border-t border-stone-800 pt-1 font-mono text-[10px] text-stone-500">
                      {card.targeting ?? 'UNPLAYABLE'}
                    </div>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => claimCombatRewards('SKIP')}
              className="w-full rounded border border-stone-700 py-2 text-xs font-semibold text-stone-200 hover:border-amber-500 cursor-pointer"
            >
              Skip Card Draft (+{CARD_DRAFT_SKIP_SCRAP} Scrap)
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => claimCombatRewards('SKIP')}
            className="w-full rounded bg-amber-600 py-2 text-sm font-bold text-stone-950 hover:bg-amber-500 cursor-pointer"
          >
            Continue on Map
          </button>
        )}
      </div>
    </div>
  );
}
