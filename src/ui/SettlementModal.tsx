import { useEffect, useState } from 'react';
import { CARD_BY_ID, MOD_BY_ID, UNIT_BY_ID } from '../data';
import {
  SETTLEMENT_EMERGENCY_CARGO_SCRAP,
  SETTLEMENT_REPAIR_SCRAP_PER_2_HULL,
  SETTLEMENT_SUPPLY_PRICES,
} from '../engine/economy';
import { useGameStore } from '../store/useGameStore';
import { getCardArtPath, SETTLEMENT_BACKGROUND_PATH } from './assets';
import {
  CARD_UNIT_TAG_STYLES,
  CardDescription,
  getMatchingUnitNames,
} from './CardDescription';
import { UnitSprite } from './UnitSprite';

export function SettlementModal() {
  const run = useGameStore((s) => s.run);
  const settlement = useGameStore((s) => s.settlement);
  const buySupply = useGameStore((s) => s.buySupply);
  const repairUnit = useGameStore((s) => s.repairUnit);
  const buyCard = useGameStore((s) => s.buyCard);
  const buyMod = useGameStore((s) => s.buyMod);
  const hireUnit = useGameStore((s) => s.hireUnit);
  const sellCargo = useGameStore((s) => s.sellCargo);
  const raidCurrentSettlement = useGameStore((s) => s.raidCurrentSettlement);
  const leaveSettlement = useGameStore((s) => s.leaveSettlement);

  const aliveUnits = run.roster.filter((u) => u.current_hull > 0);
  const [selectedUnitId, setSelectedUnitId] = useState<string>(
    aliveUnits[0]?.instance_id ?? '',
  );

  useEffect(() => {
    const stillAlive = aliveUnits.some((u) => u.instance_id === selectedUnitId);
    if (!stillAlive) {
      setSelectedUnitId(aliveUnits[0]?.instance_id ?? '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.roster, run.phase, selectedUnitId]);

  if (run.phase !== 'SETTLEMENT_STATE' || !settlement) {
    return null;
  }

  function findEmptyTile(): { lane: 0 | 1 | 2; row: 0 | 1 } | null {
    for (const row of [0, 1] as const) {
      for (const lane of [0, 1, 2] as const) {
        const occupied = run.roster.some(
          (u) =>
            u.current_hull > 0 &&
            u.position.lane === lane &&
            u.position.row === row,
        );
        if (!occupied) {
          return { lane, row };
        }
      }
    }
    return null;
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center lg:items-start justify-center overflow-y-auto px-3 pt-12 pb-3 lg:px-4 lg:pt-32 lg:pb-6">
      {/* Full-bleed atmospheric Settlement background */}
      <img
        src={SETTLEMENT_BACKGROUND_PATH}
        alt=""
        aria-hidden="true"
        data-testid="settlement-bg-backdrop"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center opacity-45 blur-[1.5px] select-none"
      />
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-stone-950/80 via-stone-950/60 to-stone-950/90" />

      <div className="rth-touch-scroll relative z-10 max-h-[calc(100dvh-3.75rem)] lg:max-h-[calc(100vh-10rem)] w-full max-w-3xl overflow-y-auto rounded-lg border border-amber-700/80 bg-stone-900/95 p-3.5 sm:p-4 shadow-2xl space-y-3 backdrop-blur-sm">
        {/* Panoramic Settlement Header Art Banner */}
        <div className="relative -mx-3.5 -mt-3.5 sm:-mx-4 sm:-mt-4 h-24 sm:h-36 lg:h-44 overflow-hidden rounded-t-lg border-b border-amber-700/50">
          <img
            src={SETTLEMENT_BACKGROUND_PATH}
            alt="Desert Settlement Outpost"
            data-testid="settlement-bg-banner"
            className="h-full w-full object-cover object-center select-none"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/45 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 px-4 pb-3">
            <div>
              <h2 className="text-xl font-extrabold text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                Desert Settlement
              </h2>
              <p className="text-xs text-stone-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                Trade scrap for supplies, repairs, and upgrades — or raid the town
                at the risk of Bounty.
              </p>
            </div>
            <button
              type="button"
              onClick={() => leaveSettlement()}
              className="shrink-0 rounded border border-amber-600/80 bg-stone-950/85 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:border-amber-400 hover:bg-stone-900 cursor-pointer"
            >
              Depart
            </button>
          </div>
        </div>

        {settlement.trade_locked ? (
          <div className="rounded border border-red-700 bg-red-950/50 p-3 text-xs text-red-200">
            Trade Menu Locked: Your Bounty ({run.resources.bounty}/3) is 2 or
            higher. Merchants refuse service.
          </div>
        ) : (
          <div className="space-y-4">
            {/* Supplies & Emergency Sale */}
            <div className="grid gap-2 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => buySupply('fuel', 1)}
                className="rounded border border-stone-700 bg-stone-950 p-2 text-xs hover:border-amber-500 cursor-pointer"
              >
                +1 Fuel ({SETTLEMENT_SUPPLY_PRICES.fuel} Scrap)
              </button>
              <button
                type="button"
                onClick={() => buySupply('supplies', 1)}
                className="rounded border border-stone-700 bg-stone-950 p-2 text-xs hover:border-amber-500 cursor-pointer"
              >
                +1 Supply ({SETTLEMENT_SUPPLY_PRICES.supplies} Scrap)
              </button>
              <button
                type="button"
                onClick={() => buySupply('ammo', 1)}
                className="rounded border border-stone-700 bg-stone-950 p-2 text-xs hover:border-amber-500 cursor-pointer"
              >
                +1 Ammo ({SETTLEMENT_SUPPLY_PRICES.ammo} Scrap)
              </button>
              <button
                type="button"
                onClick={() => sellCargo()}
                className="rounded border border-amber-800 bg-amber-950/30 p-2 text-xs text-amber-200 hover:border-amber-500 cursor-pointer"
              >
                Sell 1 Cargo (+{SETTLEMENT_EMERGENCY_CARGO_SCRAP} Scrap)
              </button>
            </div>

            {/* Field Repairs */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase text-stone-400">
                Field Repairs ({SETTLEMENT_REPAIR_SCRAP_PER_2_HULL} Scrap / 2 Health)
              </h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {run.roster.map((unit) => {
                  const def = UNIT_BY_ID.get(unit.unit_id);
                  const needsRepair =
                    unit.current_hull > 0 && unit.current_hull < unit.max_hull;
                  return (
                    <button
                      key={unit.instance_id}
                      type="button"
                      disabled={!needsRepair}
                      onClick={() => repairUnit(unit.instance_id, 1)}
                      className="flex items-center justify-between gap-2 rounded border border-stone-800 bg-stone-950 px-3 py-1.5 text-xs disabled:opacity-40 hover:border-emerald-500"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <UnitSprite id={unit.unit_id} side="PLAYER" size="sm" />
                        <span className="truncate">{def?.name ?? unit.unit_id}</span>
                      </span>
                      <span className="shrink-0 font-mono text-stone-300">
                        {unit.current_hull}/{unit.max_hull} Health (+2)
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cards & Mods */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <h3 className="text-xs font-bold uppercase text-stone-400">
                  Faction Cards
                </h3>
                {settlement.cards.map((offer) => {
                  const card = CARD_BY_ID.get(offer.card_id);
                  const tagStyle = card
                    ? CARD_UNIT_TAG_STYLES[card.unit_tag]
                    : null;
                  const matching = card
                    ? getMatchingUnitNames(
                        card.unit_tag,
                        run.roster,
                        card.unit_id,
                      )
                    : [];
                  const artPath = card
                    ? getCardArtPath(card.id, card.unit_tag)
                    : null;
                  return (
                    <button
                      key={offer.card_id}
                      type="button"
                      disabled={offer.sold || run.resources.scrap < offer.price}
                      onClick={() => buyCard(offer.card_id)}
                      className={`flex w-full flex-col gap-1.5 rounded border border-stone-800 bg-stone-950 p-2.5 text-left text-xs disabled:opacity-40 hover:border-amber-500 ${
                        tagStyle?.accentBorderClass ?? ''
                      }`}
                    >
                      <div className="flex w-full items-center gap-2.5">
                        {artPath && (
                          <img
                            src={artPath}
                            alt=""
                            aria-hidden="true"
                            className="h-11 w-16 shrink-0 rounded border border-stone-700/80 object-cover select-none"
                          />
                        )}
                        <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate font-bold text-stone-100">
                              {card?.name ?? offer.card_id}
                            </span>
                            {card && (
                              <span
                                data-testid={`shop-card-cp-${card.id}`}
                                className="shrink-0 rounded bg-amber-600/30 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200"
                              >
                                {card.cp_cost === null ? '—' : `${card.cp_cost} CP`}
                              </span>
                            )}
                          </div>
                          <span className="shrink-0 font-mono text-amber-300">
                            {offer.sold ? 'SOLD' : `${offer.price} Scrap`}
                          </span>
                        </div>
                      </div>
                      {card && tagStyle && (
                        <>
                          <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
                            <span
                              className={`rounded px-1.5 py-0.5 font-bold ${tagStyle.badgeClass}`}
                            >
                              {tagStyle.icon} {tagStyle.label}
                            </span>
                            <span
                              data-testid={`shop-card-rarity-${card.id}`}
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
                            <span className="text-stone-400">
                              {matching.length > 0
                                ? `For: ${matching.join(', ')}`
                                : 'No matching unit'}
                            </span>
                          </div>
                          <CardDescription text={card.description} />
                        </>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase text-stone-400">
                    Unit Mods
                  </h3>
                  <select
                    value={selectedUnitId}
                    onChange={(e) => setSelectedUnitId(e.target.value)}
                    className="rounded border border-stone-700 bg-stone-950 px-1.5 py-0.5 text-[11px] text-stone-200"
                  >
                    {aliveUnits.map((u) => (
                      <option key={u.instance_id} value={u.instance_id}>
                        {UNIT_BY_ID.get(u.unit_id)?.name ?? u.unit_id}
                      </option>
                    ))}
                  </select>
                </div>
                {settlement.mods.map((offer) => {
                  const mod = MOD_BY_ID.get(offer.mod_id);
                  const compatibleUnits = mod
                    ? run.roster
                        .filter((u) => {
                          if (u.current_hull <= 0) return false;
                          const def = UNIT_BY_ID.get(u.unit_id);
                          return (
                            def?.tags.some((t) =>
                              mod.allowed_tags.includes(t),
                            ) ?? false
                          );
                        })
                        .map((u) => UNIT_BY_ID.get(u.unit_id)?.name ?? u.unit_id)
                    : [];
                  return (
                    <div
                      key={offer.mod_id}
                      data-testid={`shop-mod-offer-${offer.mod_id}`}
                      className="group/mod relative"
                    >
                      <button
                        type="button"
                        disabled={offer.sold || run.resources.scrap < offer.price}
                        onClick={() => buyMod(offer.mod_id, selectedUnitId)}
                        className="flex w-full flex-col gap-1 rounded border border-stone-800 bg-stone-950 px-3 py-2 text-left text-xs disabled:opacity-40 hover:border-amber-500 cursor-pointer"
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="font-bold text-emerald-200">
                            {mod?.name ?? offer.mod_id}
                          </span>
                          <span className="font-mono text-amber-300">
                            {offer.sold ? 'SOLD' : `${offer.price} Scrap`}
                          </span>
                        </div>
                        {mod && (
                          <>
                            <div className="font-mono text-[10px] text-stone-400">
                              Tags: {mod.allowed_tags.join(' / ')} · Compatible:{' '}
                              <span className="text-emerald-300/90">
                                {compatibleUnits.length > 0
                                  ? compatibleUnits.join(', ')
                                  : 'None'}
                              </span>
                            </div>
                            <CardDescription text={mod.description} />
                          </>
                        )}
                      </button>

                      {mod && (
                        <div
                          role="tooltip"
                          data-testid={`shop-mod-tooltip-${offer.mod_id}`}
                          className="rth-hover-only pointer-events-none invisible absolute bottom-full right-0 z-50 mb-1.5 w-64 rounded-md border border-amber-700/80 bg-stone-950 p-2.5 text-left font-sans text-[11px] leading-snug text-stone-200 opacity-0 shadow-2xl transition-opacity group-hover/mod:visible group-hover/mod:opacity-100"
                        >
                          <div className="font-bold text-amber-300">
                            Mod: {mod.name} ({offer.price} Scrap)
                          </div>
                          <div className="mt-1 text-stone-200">
                            {mod.description}
                          </div>
                          <div className="mt-1.5 border-t border-stone-800 pt-1 font-mono text-[10px] text-stone-400">
                            <div>Allowed: {mod.allowed_tags.join(', ')}</div>
                            <div>
                              Compatible:{' '}
                              {compatibleUnits.length > 0
                                ? compatibleUnits.join(', ')
                                : 'None in roster'}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Hire Unit */}
            {settlement.recruitable_unit && (() => {
              const recruitDef = UNIT_BY_ID.get(settlement.recruitable_unit.unit_id);
              return (
                <div className="flex items-center justify-between gap-3 rounded border border-stone-800 bg-stone-950 p-3 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="shrink-0 rounded border border-stone-800 bg-stone-900/80 p-1.5">
                      <UnitSprite
                        id={settlement.recruitable_unit.unit_id}
                        side="PLAYER"
                        size="sm"
                        className="h-11 w-20 object-contain select-none pointer-events-none"
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-stone-100">
                        Recruit: {recruitDef?.name ?? settlement.recruitable_unit.unit_id}
                      </span>
                      {recruitDef && (
                        <>
                          <span className="rounded border border-stone-700 bg-stone-900 px-1.5 py-0.5 font-mono text-[10px] text-stone-300">
                            HP {recruitDef.max_hull} · Arm {recruitDef.armor}
                          </span>
                          {recruitDef.fuel_upkeep > 0 && (
                            <span
                              data-testid="recruit-fuel-upkeep"
                              className="rounded border border-orange-700/70 bg-orange-950/60 px-1.5 py-0.5 font-mono text-[10px] text-orange-200"
                            >
                              -{recruitDef.fuel_upkeep} Fuel/node
                            </span>
                          )}
                          {recruitDef.supply_upkeep > 0 && (
                            <span
                              data-testid="recruit-supply-upkeep"
                              className="rounded border border-emerald-700/70 bg-emerald-950/60 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200"
                            >
                              -{recruitDef.supply_upkeep} Sup/node
                            </span>
                          )}
                        </>
                      )}
                    </div>
                    <p className="text-stone-400">
                      {recruitDef?.passive_description}
                    </p>
                  </div>
                  </div>
                  <button
                    type="button"
                    disabled={
                      settlement.recruitable_unit.sold ||
                      run.resources.scrap < settlement.recruitable_unit.price ||
                      findEmptyTile() === null
                    }
                    onClick={() => {
                      const tile = findEmptyTile();
                      if (tile) {
                        hireUnit(tile);
                      }
                    }}
                    className="shrink-0 rounded bg-amber-600 px-3 py-1.5 font-bold text-stone-950 disabled:opacity-40 cursor-pointer"
                  >
                    {settlement.recruitable_unit.sold
                      ? 'HIRED'
                      : `Hire (${settlement.recruitable_unit.price} Scrap)`}
                  </button>
                </div>
              );
            })()}
          </div>
        )}

        {/* Raid Action */}
        <footer className="flex items-center justify-between border-t border-stone-800 pt-3">
          <button
            type="button"
            onClick={() => raidCurrentSettlement()}
            className="rounded border border-red-600 bg-red-950/60 px-3 py-1.5 text-xs font-bold text-red-200 hover:bg-red-900/70 cursor-pointer"
          >
            Raid Settlement (+5 Fuel, +5 Sup, +4 Ammo, +60 Scrap | 50% Militia
            +2 Bounty / 50% Escape +1 Bounty)
          </button>
        </footer>
      </div>
    </div>
  );
}
