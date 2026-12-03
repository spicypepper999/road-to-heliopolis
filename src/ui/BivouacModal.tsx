import { useState } from 'react';
import { CARD_BY_ID } from '../data';
import { useGameStore } from '../store/useGameStore';

export function BivouacModal() {
  const run = useGameStore((s) => s.run);
  const chooseBivouacAction = useGameStore((s) => s.chooseBivouacAction);
  const [selectedCardId, setSelectedCardId] = useState<string>(
    run.deck[0]?.instance_id ?? '',
  );

  if (run.phase !== 'BIVOUAC_STATE') {
    return null;
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 pt-16">
      <div className="w-full max-w-lg rounded-lg border border-emerald-700/70 bg-stone-900 p-5 shadow-2xl space-y-4">
        <header className="border-b border-stone-800 pb-3">
          <p className="font-mono text-[11px] uppercase text-emerald-300">
            Oasis / Bivouac
          </p>
          <h2 className="text-lg font-bold text-stone-100">Make Camp</h2>
          <p className="text-xs text-stone-400">
            Safe rest node. Choose one action for the caravan.
          </p>
        </header>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => chooseBivouacAction({ type: 'REPAIR_VEHICLES' })}
            className="w-full rounded border border-stone-700 bg-stone-950 p-3 text-left text-sm hover:border-emerald-500 cursor-pointer"
          >
            <strong className="text-stone-100">(A) Repair All Vehicles</strong>
            <p className="text-xs text-stone-400">+8 Health to every alive VEHICLE.</p>
          </button>

          <button
            type="button"
            onClick={() => chooseBivouacAction({ type: 'REST_CREW' })}
            className="w-full rounded border border-stone-700 bg-stone-950 p-3 text-left text-sm hover:border-emerald-500 cursor-pointer"
          >
            <strong className="text-stone-100">(B) Rest &amp; Tend Crew</strong>
            <p className="text-xs text-stone-400">
              +8 Health to every alive INFANTRY / CREW unit.
            </p>
          </button>

          <div className="rounded border border-stone-700 bg-stone-950 p-3 space-y-2">
            <strong className="text-sm text-stone-100">
              (C) Upgrade or Remove 1 Card
            </strong>
            <select
              value={selectedCardId}
              onChange={(e) => setSelectedCardId(e.target.value)}
              className="w-full rounded border border-stone-700 bg-stone-900 p-1.5 text-xs text-stone-200"
            >
              {run.deck.map((c) => {
                const def = CARD_BY_ID.get(c.card_id);
                return (
                  <option key={c.instance_id} value={c.instance_id}>
                    {def?.name ?? c.card_id} {c.upgraded ? '(Upgraded)' : ''}
                  </option>
                );
              })}
            </select>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!selectedCardId}
                onClick={() =>
                  chooseBivouacAction({
                    type: 'UPGRADE_CARD',
                    cardInstanceId: selectedCardId,
                  })
                }
                className="flex-1 rounded bg-emerald-700 py-1.5 text-xs font-bold text-stone-950 hover:bg-emerald-600 cursor-pointer"
              >
                Upgrade Card
              </button>
              <button
                type="button"
                disabled={!selectedCardId}
                onClick={() =>
                  chooseBivouacAction({
                    type: 'REMOVE_CARD',
                    cardInstanceId: selectedCardId,
                  })
                }
                className="flex-1 rounded border border-red-700 bg-red-950/60 py-1.5 text-xs font-bold text-red-200 hover:bg-red-900/60 cursor-pointer"
              >
                Remove Card
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
