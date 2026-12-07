import { useEffect, useState } from 'react';
import { CARD_BY_ID, MOD_BY_ID, RELIC_BY_ID, UNIT_BY_ID } from '../data';
import { CARD_DRAFT_SKIP_SCRAP } from '../engine/economy';
import { useGameStore } from '../store/useGameStore';
import { getCardArtPath } from './assets';
import {
  CARD_UNIT_TAG_STYLES,
  CardDescription,
  getMatchingUnitNames,
} from './CardDescription';
import { formatTargetingMode } from './formatters';
import { RelicIcon } from './icons/DieselIcons';

export function RewardsModal() {
  const run = useGameStore((s) => s.run);
  const pendingRewards = useGameStore((s) => s.pendingRewards);
  const claimCombatRewards = useGameStore((s) => s.claimCombatRewards);

  const rewardMod = pendingRewards?.mod_id
    ? MOD_BY_ID.get(pendingRewards.mod_id) ?? null
    : null;
  const compatibleModUnits = rewardMod
    ? run.roster.filter((u) => {
        if (u.current_hull <= 0) return false;
        const def = UNIT_BY_ID.get(u.unit_id);
        return Boolean(
          def && def.tags.some((t) => rewardMod.allowed_tags.includes(t)),
        );
      })
    : [];

  const [modTargetUnitId, setModTargetUnitId] = useState<string>('SKIP');

  useEffect(() => {
    if (!rewardMod) {
      setModTargetUnitId('SKIP');
      return;
    }
    const preferred =
      compatibleModUnits.find((u) => !u.mod_id) ?? compatibleModUnits[0];
    setModTargetUnitId(preferred?.instance_id ?? 'SKIP');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRewards?.mod_id, run.roster]);

  if (run.phase !== 'POST_NODE_REWARDS' || !pendingRewards) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center lg:items-start justify-center overflow-y-auto bg-black/80 px-3 pt-12 pb-3 lg:px-4 lg:pt-32 lg:pb-6">
      <div className="rth-touch-scroll max-h-[calc(100dvh-3.75rem)] lg:max-h-[calc(100vh-10rem)] w-full max-w-3xl overflow-y-auto rounded-lg border border-amber-600/80 bg-stone-900 p-3.5 sm:p-5 shadow-2xl space-y-3 sm:space-y-4">
        <header className="border-b border-stone-800 pb-3">
          <h2 className="text-lg font-bold text-amber-300">Combat Salvage</h2>
          <p className="font-mono text-xs text-stone-300">
            +{pendingRewards.scrap} Scrap · +{pendingRewards.fuel} Fuel · +
            {pendingRewards.supplies} Supplies · +{pendingRewards.ammo} Ammo
          </p>
          {pendingRewards.relic_id && (
            <div className="mt-1.5 flex items-center gap-2 rounded border border-amber-700/60 bg-amber-950/30 px-2.5 py-1.5 text-xs text-amber-200">
              <RelicIcon relicId={pendingRewards.relic_id} className="h-7 w-7 shrink-0" />
              <span>
                Relic Acquired:{' '}
                <strong>
                  {RELIC_BY_ID.get(pendingRewards.relic_id)?.name ??
                    pendingRewards.relic_id}
                </strong>
              </span>
            </div>
          )}
          {rewardMod && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded border border-emerald-700/60 bg-emerald-950/30 px-2.5 py-2 text-xs text-emerald-200">
              <span>
                Unit Mod Salvaged: <strong>{rewardMod.name}</strong> —{' '}
                {rewardMod.description}
              </span>
              {compatibleModUnits.length > 0 ? (
                <select
                  aria-label="Install salvaged mod on unit"
                  value={modTargetUnitId}
                  onChange={(e) => setModTargetUnitId(e.target.value)}
                  className="ml-auto rounded border border-emerald-700 bg-stone-950 px-2 py-1 text-[11px] text-stone-100"
                >
                  {compatibleModUnits.map((u) => {
                    const def = UNIT_BY_ID.get(u.unit_id);
                    const curMod = u.mod_id ? MOD_BY_ID.get(u.mod_id)?.name : null;
                    return (
                      <option key={u.instance_id} value={u.instance_id}>
                        Install on {def?.name ?? u.unit_id}
                        {curMod ? ` (replaces ${curMod})` : ''}
                      </option>
                    );
                  })}
                  <option value="SKIP">Skip Mod Install</option>
                </select>
              ) : (
                <span className="ml-auto font-mono text-[10px] text-stone-400">
                  No compatible alive units
                </span>
              )}
            </div>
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

                const artPath = getCardArtPath(card.id, card.unit_tag);

                return (
                  <button
                    key={cardId}
                    type="button"
                    onClick={() =>
                      claimCombatRewards(
                        cardId,
                        rewardMod ? modTargetUnitId : undefined,
                      )
                    }
                    className={`flex flex-col justify-between rounded-lg border border-stone-700 bg-stone-950 p-3 text-left transition hover:border-amber-400 cursor-pointer ${tagStyle.accentBorderClass}`}
                  >
                    <div className="space-y-1.5">
                      {artPath && (
                        <div className="h-24 w-full overflow-hidden rounded border border-stone-800 bg-stone-900">
                          <img
                            src={artPath}
                            alt=""
                            aria-hidden="true"
                            className="h-full w-full object-cover object-center select-none"
                          />
                        </div>
                      )}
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
                      {formatTargetingMode(card.targeting)}
                    </div>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() =>
                claimCombatRewards(
                  'SKIP',
                  rewardMod ? modTargetUnitId : undefined,
                )
              }
              className="w-full rounded border border-stone-700 py-2 text-xs font-semibold text-stone-200 hover:border-amber-500 cursor-pointer"
            >
              Skip Card Draft (+{CARD_DRAFT_SKIP_SCRAP} Scrap)
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() =>
              claimCombatRewards(
                'SKIP',
                rewardMod ? modTargetUnitId : undefined,
              )
            }
            className="w-full rounded bg-amber-600 py-2 text-sm font-bold text-stone-950 hover:bg-amber-500 cursor-pointer"
          >
            Continue on Map
          </button>
        )}
      </div>
    </div>
  );
}
