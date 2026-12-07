import { useEffect, useState } from 'react';
import { CARD_BY_ID, EVENT_BY_ID, MOD_BY_ID, UNIT_BY_ID } from '../data';
import { canSelectEventChoice } from '../engine/economy';
import { useGameStore } from '../store/useGameStore';
import { getEventBackgroundPath } from './assets';
import { CardDescription } from './CardDescription';
import { UnitSprite } from './UnitSprite';

export function EventModal() {
  const run = useGameStore((s) => s.run);
  const activeEventId = useGameStore((s) => s.activeEventId);
  const lastEventSummary = useGameStore((s) => s.lastEventSummary);
  const pendingRewards = useGameStore((s) => s.pendingRewards);
  const pendingModDraftIds = useGameStore((s) => s.pendingModDraftIds);
  const chooseEventOption = useGameStore((s) => s.chooseEventOption);
  const claimEventMod = useGameStore((s) => s.claimEventMod);
  const skipEventMod = useGameStore((s) => s.skipEventMod);
  const dismissEventSummary = useGameStore((s) => s.dismissEventSummary);

  const [selectedModId, setSelectedModId] = useState<string | null>(null);
  const [removingChoiceId, setRemovingChoiceId] = useState<string | null>(null);

  useEffect(() => {
    if (pendingModDraftIds && pendingModDraftIds.length === 1) {
      setSelectedModId(pendingModDraftIds[0] ?? null);
    } else {
      setSelectedModId(null);
    }
    setRemovingChoiceId(null);
  }, [activeEventId, pendingModDraftIds]);

  if (!activeEventId) {
    return null;
  }

  const event = EVENT_BY_ID.get(activeEventId);
  if (!event) {
    return null;
  }

  const eventBgPath = getEventBackgroundPath(event.id);

  const selectedMod = selectedModId ? MOD_BY_ID.get(selectedModId) ?? null : null;
  const compatibleUnits = selectedMod
    ? run.roster.filter((u) => {
        if (u.current_hull <= 0) {
          return false;
        }
        const def = UNIT_BY_ID.get(u.unit_id);
        return Boolean(
          def && def.tags.some((t) => selectedMod.allowed_tags.includes(t)),
        );
      })
    : [];

  return (
    <div className="fixed inset-0 z-40 flex items-center lg:items-start justify-center overflow-y-auto px-3 pt-12 pb-3 lg:px-4 lg:pt-32 lg:pb-6">
      {/* Full-bleed atmospheric Event background */}
      {eventBgPath && (
        <img
          src={eventBgPath}
          alt=""
          aria-hidden="true"
          data-testid={`event-bg-backdrop-${event.id}`}
          className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center opacity-45 blur-[1.5px] select-none"
        />
      )}
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-stone-950/80 via-stone-950/65 to-stone-950/90" />

      <div className="rth-touch-scroll relative z-10 w-full max-w-xl max-h-[calc(100dvh-3.75rem)] lg:max-h-[calc(100vh-10rem)] overflow-y-auto rounded-lg border border-purple-700/75 bg-stone-900/95 p-4 sm:p-5 shadow-2xl space-y-3 sm:space-y-4 backdrop-blur-sm">
        {eventBgPath && (
          <div className="relative -mx-4 -mt-4 sm:-mx-5 sm:-mt-5 h-28 sm:h-40 lg:h-52 overflow-hidden rounded-t-lg border-b border-purple-700/50">
            <img
              src={eventBgPath}
              alt={event.name}
              data-testid={`event-bg-banner-${event.id}`}
              className="h-full w-full object-cover object-center select-none"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/35 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 px-5 pb-3">
              <p className="font-mono text-[11px] uppercase tracking-wider text-purple-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                Unknown Sector Event
              </p>
              <h2 className="text-xl font-extrabold text-stone-100 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                {event.name}
              </h2>
            </div>
          </div>
        )}

        <header className="border-b border-stone-800 pb-3">
          {!eventBgPath && (
            <>
              <p className="font-mono text-[11px] uppercase text-purple-300">
                Unknown Sector Event
              </p>
              <h2 className="text-lg font-bold text-stone-100">{event.name}</h2>
            </>
          )}
          <p className="text-sm text-stone-200">{event.description}</p>
        </header>

        {pendingModDraftIds && pendingModDraftIds.length > 0 ? (
          <div className="space-y-4" data-testid="event-mod-draft-panel">
            {lastEventSummary && (
              <div className="rounded border border-stone-700 bg-stone-950 p-3 text-sm text-amber-200">
                {lastEventSummary}
              </div>
            )}

            <div className="space-y-2">
              <p className="font-mono text-[11px] uppercase text-amber-300">
                {pendingModDraftIds.length === 1
                  ? 'Unit Mod Acquired — Select Target Unit'
                  : 'Choose 1 of 3 Unit Mods'}
              </p>
              <div className="grid grid-cols-1 gap-2">
                {pendingModDraftIds.map((modId) => {
                  const mod = MOD_BY_ID.get(modId);
                  if (!mod) {
                    return null;
                  }
                  const isSelected = selectedModId === mod.id;
                  const compatCount = run.roster.filter((u) => {
                    if (u.current_hull <= 0) return false;
                    const def = UNIT_BY_ID.get(u.unit_id);
                    return Boolean(
                      def && def.tags.some((t) => mod.allowed_tags.includes(t)),
                    );
                  }).length;

                  return (
                    <button
                      key={mod.id}
                      type="button"
                      data-testid={`event-mod-option-${mod.id}`}
                      onClick={() => setSelectedModId(mod.id)}
                      className={`flex w-full flex-col items-start gap-1 rounded border p-3 text-left transition cursor-pointer ${
                        isSelected
                          ? 'border-amber-400 bg-amber-950/30 ring-1 ring-amber-400/60'
                          : 'border-stone-700 bg-stone-950 hover:border-amber-500/70'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-sm font-bold text-stone-100">
                          {mod.name}
                        </span>
                        <span className="font-mono text-[10px] uppercase text-stone-400">
                          {mod.allowed_tags.join(' / ')}
                        </span>
                      </div>
                      <div className="text-xs text-stone-300">
                        <CardDescription text={mod.description} />
                      </div>
                      <span className="font-mono text-[10px] text-amber-300/80">
                        {compatCount > 0
                          ? `${compatCount} compatible unit${compatCount === 1 ? '' : 's'}`
                          : 'No compatible alive units'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedMod && (
              <div className="space-y-2 border-t border-stone-800 pt-3">
                <p className="font-mono text-[11px] uppercase text-emerald-300">
                  Install {selectedMod.name} On:
                </p>
                {compatibleUnits.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {compatibleUnits.map((unit) => {
                      const def = UNIT_BY_ID.get(unit.unit_id);
                      const currentMod = unit.mod_id
                        ? MOD_BY_ID.get(unit.mod_id)
                        : null;
                      return (
                        <button
                          key={unit.instance_id}
                          type="button"
                          data-testid={`event-mod-unit-${unit.instance_id}`}
                          onClick={() =>
                            claimEventMod(selectedMod.id, unit.instance_id)
                          }
                          className="flex items-center gap-2.5 rounded border border-emerald-700/70 bg-stone-950 p-2.5 text-left transition hover:border-emerald-400 hover:bg-emerald-950/30 cursor-pointer"
                        >
                          <UnitSprite id={unit.unit_id} side="PLAYER" size="sm" />
                          <div className="flex min-w-0 flex-col items-start gap-0.5">
                            <span className="truncate text-xs font-bold text-stone-100">
                              {def?.name ?? unit.unit_id}
                            </span>
                            <span className="font-mono text-[10px] text-stone-400">
                              HP {unit.current_hull}/{unit.max_hull}
                              {currentMod ? ` · Replaces ${currentMod.name}` : ' · Empty Mod Slot'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-red-400">
                    No compatible alive units in your caravan can equip this mod.
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              data-testid="skip-event-mod-btn"
              onClick={() => skipEventMod()}
              className="w-full rounded border border-stone-700 bg-stone-800 py-2 text-xs font-bold text-stone-300 hover:bg-stone-700 cursor-pointer"
            >
              Skip Mod &amp; Continue on Map
            </button>
          </div>
        ) : lastEventSummary ? (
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
        ) : removingChoiceId ? (
          <div className="space-y-3" data-testid="event-remove-card-panel">
            <p className="font-mono text-[11px] uppercase text-amber-300">
              Select 1 Card to Permanently Remove
            </p>
            <div className="grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto pr-1">
              {run.deck.map((cardInst) => {
                const def = CARD_BY_ID.get(cardInst.card_id);
                return (
                  <button
                    key={cardInst.instance_id}
                    type="button"
                    onClick={() => {
                      const cid = removingChoiceId;
                      setRemovingChoiceId(null);
                      chooseEventOption(cid, {
                        removeCardInstanceId: cardInst.instance_id,
                      });
                    }}
                    className="flex items-center justify-between rounded border border-stone-700 bg-stone-950 px-3 py-2 text-left text-xs hover:border-red-400 cursor-pointer"
                  >
                    <span className="font-bold text-stone-100">
                      {def?.name ?? cardInst.card_id}
                      {cardInst.upgraded ? '+' : ''}
                    </span>
                    <span className="font-mono text-[10px] text-stone-400">
                      {def?.rarity ?? ''} · {def?.cp_cost ?? '—'} CP
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setRemovingChoiceId(null)}
              className="w-full rounded border border-stone-700 bg-stone-800 py-1.5 text-xs font-semibold text-stone-300 hover:bg-stone-700 cursor-pointer"
            >
              Back to Event Choices
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {event.choices.map((choice) => {
              const check = canSelectEventChoice(run, event, choice.id);
              const requiresCardRemoval = choice.outcomes.some(
                (o) => o.remove_card,
              );
              return (
                <button
                  key={choice.id}
                  type="button"
                  disabled={!check.valid}
                  onClick={() => {
                    if (requiresCardRemoval && run.deck.length > 0) {
                      setRemovingChoiceId(choice.id);
                    } else {
                      chooseEventOption(choice.id);
                    }
                  }}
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
            {event.choices.every(
              (c) => !canSelectEventChoice(run, event, c.id).valid,
            ) && (
              <button
                type="button"
                onClick={() => dismissEventSummary()}
                className="w-full rounded border border-stone-600 bg-stone-800 py-2 text-xs font-bold text-stone-200 hover:bg-stone-700 cursor-pointer"
              >
                Move On (No affordable options)
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
