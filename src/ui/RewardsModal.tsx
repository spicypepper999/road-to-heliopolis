import { CARD_BY_ID, RELIC_BY_ID } from '../data';
import { CARD_DRAFT_SKIP_SCRAP } from '../engine/economy';
import { useGameStore } from '../store/useGameStore';

export function RewardsModal() {
  const run = useGameStore((s) => s.run);
  const pendingRewards = useGameStore((s) => s.pendingRewards);
  const claimCombatRewards = useGameStore((s) => s.claimCombatRewards);

  if (run.phase !== 'POST_NODE_REWARDS' || !pendingRewards) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-2xl rounded-lg border border-amber-600/80 bg-stone-900 p-5 shadow-2xl space-y-4">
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
            <div className="grid gap-2 sm:grid-cols-3">
              {pendingRewards.card_draft_ids.map((cardId) => {
                const card = CARD_BY_ID.get(cardId);
                if (!card) {
                  return null;
                }
                return (
                  <button
                    key={cardId}
                    type="button"
                    onClick={() => claimCombatRewards(cardId)}
                    className="flex flex-col justify-between rounded border border-stone-700 bg-stone-950 p-3 text-left hover:border-amber-400 cursor-pointer"
                  >
                    <div>
                      <div className="text-sm font-bold text-stone-100">
                        {card.name}
                      </div>
                      <div className="font-mono text-[10px] text-amber-300">
                        {card.rarity} · {card.unit_tag} · {card.cp_cost} CP
                      </div>
                      <p className="mt-1 text-xs text-stone-300">
                        {card.description}
                      </p>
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
