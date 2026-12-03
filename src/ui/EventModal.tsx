import { EVENT_BY_ID } from '../data';
import { canSelectEventChoice } from '../engine/economy';
import { useGameStore } from '../store/useGameStore';

export function EventModal() {
  const run = useGameStore((s) => s.run);
  const activeEventId = useGameStore((s) => s.activeEventId);
  const lastEventSummary = useGameStore((s) => s.lastEventSummary);
  const pendingRewards = useGameStore((s) => s.pendingRewards);
  const chooseEventOption = useGameStore((s) => s.chooseEventOption);
  const dismissEventSummary = useGameStore((s) => s.dismissEventSummary);

  if (!activeEventId) {
    return null;
  }

  const event = EVENT_BY_ID.get(activeEventId);
  if (!event) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 pt-16">
      <div className="w-full max-w-xl rounded-lg border border-purple-700/70 bg-stone-900 p-5 shadow-2xl space-y-4">
        <header className="border-b border-stone-800 pb-3">
          <p className="font-mono text-[11px] uppercase text-purple-300">
            Unknown Sector Event
          </p>
          <h2 className="text-lg font-bold text-stone-100">{event.name}</h2>
          <p className="mt-1 text-sm text-stone-300">{event.description}</p>
        </header>

        {lastEventSummary ? (
          <div className="space-y-4">
            <div className="rounded border border-stone-700 bg-stone-950 p-3 text-sm text-amber-200">
              {lastEventSummary}
            </div>
            <button
              type="button"
              onClick={() => dismissEventSummary()}
              className="w-full rounded bg-amber-600 py-2 text-sm font-bold text-stone-950 hover:bg-amber-500 cursor-pointer"
            >
              {pendingRewards ? 'Proceed to Card Draft' : 'Continue on Map'}
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {event.choices.map((choice) => {
              const check = canSelectEventChoice(run, event, choice.id);
              return (
                <button
                  key={choice.id}
                  type="button"
                  disabled={!check.valid}
                  onClick={() => chooseEventOption(choice.id)}
                  className="flex w-full flex-col items-start gap-0.5 rounded border border-stone-700 bg-stone-950 p-3 text-left transition hover:border-amber-500 disabled:opacity-40 cursor-pointer"
                >
                  <span className="text-sm font-bold text-stone-100">
                    {choice.label}
                  </span>
                  <span className="text-xs text-stone-300">
                    {choice.description}
                  </span>
                  {!check.valid && check.reason && (
                    <span className="font-mono text-[10px] text-red-400">
                      {check.reason}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
