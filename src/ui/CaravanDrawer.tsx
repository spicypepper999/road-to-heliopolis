import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  CARD_BY_ID,
  FACTION_BY_ID,
  MOD_BY_ID,
  RELIC_BY_ID,
  UNIT_BY_ID,
} from '../data';
import {
  getEffectiveCardDef,
  getEffectiveUnitArmor,
  getRosterUnitEffectiveArmor,
} from '../engine/combat';
import { useGameStore } from '../store/useGameStore';
import type { CardInstance } from '../types';
import {
  CARD_UNIT_TAG_STYLES,
  CardDescription,
  getMatchingUnitNames,
} from './CardDescription';
import { getCardArtPath } from './assets';
import { formatRelicTrigger, formatTargetingMode } from './formatters';
import { RelicIcon } from './icons/DieselIcons';
import { StatusBadge } from './StatusBadge';

export type InspectorTab = 'UNITS' | 'DECK' | 'RELICS' | 'FACTION';
type DeckFilter = 'ALL' | 'DRAW' | 'HAND' | 'DISCARD' | 'EXHAUST';

interface CaravanDrawerProps {
  activeTab: InspectorTab | null;
  onChangeTab: (tab: InspectorTab) => void;
  onClose: () => void;
}

export function CaravanDrawer({
  activeTab,
  onChangeTab,
  onClose,
}: CaravanDrawerProps) {
  const run = useGameStore((s) => s.run);
  const combat = useGameStore((s) => s.combat);
  const [deckFilter, setDeckFilter] = useState<DeckFilter>('ALL');
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);

  const inCombat = run.phase === 'COMBAT_STATE' && combat !== null;

  useEffect(() => {
    if (!activeTab) {
      return;
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab, onClose]);

  useEffect(() => {
    if (!inCombat && deckFilter !== 'ALL') {
      setDeckFilter('ALL');
    }
  }, [inCombat, deckFilter]);

  if (!activeTab) {
    return null;
  }

  const displayUnits = inCombat && combat ? combat.player_units : run.roster;

  function getFilteredCards(): { label: string; cards: CardInstance[] } {
    if (!inCombat || !combat || deckFilter === 'ALL') {
      return { label: 'Master Deck', cards: run.deck };
    }
    switch (deckFilter) {
      case 'DRAW': {
        // Sort alphabetically so exact shuffle order is not leaked
        const sorted = [...combat.draw_pile].sort((a, b) =>
          a.card_id.localeCompare(b.card_id),
        );
        return { label: 'Draw Pile (Unordered)', cards: sorted };
      }
      case 'HAND':
        return { label: 'Current Hand', cards: combat.hand };
      case 'DISCARD':
        return { label: 'Discard Pile', cards: combat.discard_pile };
      case 'EXHAUST':
        return { label: 'Exhaust Pile', cards: combat.exhaust_pile };
    }
  }

  const { label: deckSectionLabel, cards: visibleCards } = getFilteredCards();

  const handleDrawerPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'touch') {
      return;
    }
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
    setSwipeOffsetX(0);
  };

  const handleDrawerPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    if (!start) {
      return;
    }
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (dx > 12 && dx > Math.abs(dy) * 1.4) {
      setSwipeOffsetX(dx);
    } else if (Math.abs(dy) > 20 && swipeOffsetX === 0) {
      swipeStartRef.current = null;
    }
  };

  const handleDrawerPointerUp = () => {
    if (swipeOffsetX > 72) {
      setSwipeOffsetX(0);
      swipeStartRef.current = null;
      onClose();
      return;
    }
    setSwipeOffsetX(0);
    swipeStartRef.current = null;
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-black/82"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Caravan Units and Deck Inspector"
    >
      <aside
        data-testid="caravan-drawer"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={handleDrawerPointerDown}
        onPointerMove={handleDrawerPointerMove}
        onPointerUp={handleDrawerPointerUp}
        onPointerCancel={handleDrawerPointerUp}
        style={
          swipeOffsetX > 0
            ? { transform: `translateX(${Math.round(swipeOffsetX)}px)` }
            : undefined
        }
        className="safe-area-top safe-area-bottom flex h-full w-full max-w-xl flex-col border-l border-amber-800/60 bg-stone-950 shadow-2xl transition-transform duration-150"
      >
        {/* Header & Tabs */}
        <header className="flex items-center justify-between gap-2 border-b border-stone-800 px-3 py-2 sm:px-4 sm:py-3">
          <div className="rth-touch-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto sm:gap-2">
            <button
              type="button"
              data-testid="drawer-tab-units"
              onClick={() => onChangeTab('UNITS')}
              className={`shrink-0 rounded px-2.5 py-1.5 text-[11px] sm:px-3 sm:text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
                activeTab === 'UNITS'
                  ? 'bg-amber-600 text-stone-950'
                  : 'border border-stone-700 bg-stone-900 text-stone-300 hover:border-amber-600'
              }`}
            >
              Units ({displayUnits.filter((u) => u.current_hull > 0).length}/6)
            </button>
            <button
              type="button"
              data-testid="drawer-tab-deck"
              onClick={() => onChangeTab('DECK')}
              className={`shrink-0 rounded px-2.5 py-1.5 text-[11px] sm:px-3 sm:text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
                activeTab === 'DECK'
                  ? 'bg-amber-600 text-stone-950'
                  : 'border border-stone-700 bg-stone-900 text-stone-300 hover:border-amber-600'
              }`}
            >
              Deck ({run.deck.length})
            </button>
            <button
              type="button"
              data-testid="drawer-tab-relics"
              onClick={() => onChangeTab('RELICS')}
              className={`shrink-0 rounded px-2.5 py-1.5 text-[11px] sm:px-3 sm:text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
                activeTab === 'RELICS'
                  ? 'bg-amber-600 text-stone-950'
                  : 'border border-stone-700 bg-stone-900 text-stone-300 hover:border-amber-600'
              }`}
            >
              Relics ({run.relics.length})
            </button>
            <button
              type="button"
              data-testid="drawer-tab-faction"
              onClick={() => onChangeTab('FACTION')}
              className={`shrink-0 rounded px-2.5 py-1.5 text-[11px] sm:px-3 sm:text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
                activeTab === 'FACTION'
                  ? 'bg-amber-600 text-stone-950'
                  : 'border border-stone-700 bg-stone-900 text-stone-300 hover:border-amber-600'
              }`}
            >
              Faction
            </button>
          </div>

          <button
            type="button"
            data-testid="drawer-close-btn"
            onClick={onClose}
            className="shrink-0 rounded border border-stone-700 bg-stone-900 px-2.5 py-1 text-xs font-semibold text-stone-300 hover:border-amber-500 hover:text-amber-300 cursor-pointer"
          >
            <span className="hidden sm:inline">Close (Esc)</span>
            <span className="sm:hidden">✕</span>
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {activeTab === 'UNITS' ? (
            <>
              <div className="flex items-center justify-between text-xs text-stone-400">
                <span>
                  {inCombat
                    ? 'Live Combat Caravan Roster'
                    : 'Persistent Caravan Roster'}
                </span>
                <span className="font-mono">
                  Cargo: {run.resources.cargo}/{run.resources.max_cargo}
                </span>
              </div>

              <div className="space-y-2.5">
                {displayUnits.map((unit) => {
                  const def = UNIT_BY_ID.get(unit.unit_id);
                  const mod = unit.mod_id ? MOD_BY_ID.get(unit.mod_id) : null;
                  const combatUnit =
                    inCombat && combat
                      ? combat.player_units.find(
                          (u) => u.instance_id === unit.instance_id,
                        )
                      : undefined;
                  const effectiveArmor =
                    combatUnit && combat
                      ? getEffectiveUnitArmor(combat, combatUnit)
                      : getRosterUnitEffectiveArmor(run.roster, unit);
                  const pct =
                    unit.max_hull > 0
                      ? Math.max(
                          0,
                          Math.min(100, (unit.current_hull / unit.max_hull) * 100),
                        )
                      : 0;
                  const isDestroyed = unit.current_hull <= 0;

                  return (
                    <div
                      key={unit.instance_id}
                      className={`rounded-lg border p-3 space-y-2 ${
                        isDestroyed
                          ? 'border-red-900/50 bg-stone-950/50 opacity-55'
                          : 'border-stone-800 bg-stone-900/80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-stone-100">
                            {def?.name ?? unit.unit_id}
                            {isDestroyed && (
                              <span className="ml-2 rounded bg-red-950 px-1.5 py-0.5 font-mono text-[10px] text-red-300">
                                DESTROYED
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap gap-1 font-mono text-[10px]">
                            {def?.tags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded bg-stone-800 px-1.5 py-0.5 text-stone-300"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                        <span className="rounded border border-stone-700 bg-stone-950 px-2 py-0.5 font-mono text-[10px] text-sky-300">
                          L{unit.position.lane} ·{' '}
                          {unit.position.row === 0 ? 'FRONT' : 'REAR'}
                        </span>
                      </div>

                      {/* Health bar */}
                      <div className="space-y-0.5">
                        <div className="flex justify-between font-mono text-[11px] text-stone-300">
                          <span>HEALTH</span>
                          <span>
                            {unit.current_hull}/{unit.max_hull}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded bg-stone-800">
                          <div
                            className={`h-full ${
                              pct < 50 ? 'bg-red-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      {/* Stats row */}
                      <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                        <span
                          title={
                            effectiveArmor !== unit.armor
                              ? `Effective Armor ${effectiveArmor} (base ${unit.armor})`
                              : `Armor ${effectiveArmor}`
                          }
                          className={`rounded px-1.5 py-0.5 ${
                            effectiveArmor > unit.armor
                              ? 'bg-amber-950/60 text-amber-200 border border-amber-700/60'
                              : effectiveArmor < unit.armor
                                ? 'bg-orange-950/70 text-orange-200 border border-orange-700/60'
                                : 'bg-stone-800 text-stone-200'
                          }`}
                        >
                          ARM {effectiveArmor}
                        </span>
                        {inCombat && (
                          <StatusBadge
                            statusId="SHIELD"
                            value={unit.shield}
                            labelOverride={`SHD ${unit.shield}`}
                          />
                        )}
                        {def && (
                          <span className="rounded bg-stone-950 px-1.5 py-0.5 text-stone-400">
                            Upkeep: {def.fuel_upkeep} Fuel / {def.supply_upkeep}{' '}
                            Sup
                          </span>
                        )}
                        {def?.targeting && (
                          <span className="rounded bg-stone-950 px-1.5 py-0.5 text-amber-300">
                            {formatTargetingMode(def.targeting)}
                          </span>
                        )}
                        {unit.cargo_assigned > 0 && (
                          <span className="rounded bg-amber-900/60 px-1.5 py-0.5 text-amber-200">
                            CARGO {unit.cargo_assigned}
                          </span>
                        )}
                      </div>

                      {mod && (
                        <div className="rounded border border-amber-800/50 bg-amber-950/30 px-2 py-1 text-[11px] text-amber-200">
                          <strong>Mod: {mod.name}</strong> — {mod.description}
                        </div>
                      )}

                      {def?.passive_description && (
                        <p className="text-xs text-stone-400">
                          <span className="font-semibold text-stone-300">
                            Passive:
                          </span>{' '}
                          {def.passive_description}
                        </p>
                      )}

                      {unit.status_effects.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {unit.status_effects.map((st) => (
                            <StatusBadge
                              key={st.id}
                              statusId={st.id}
                              value={st.stacks}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : activeTab === 'DECK' ? (
            <>
              {/* Combat pile sub-filters when in combat */}
              {inCombat && combat && (
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['ALL', `Master (${run.deck.length})`],
                      ['DRAW', `Draw (${combat.draw_pile.length})`],
                      ['HAND', `Hand (${combat.hand.length})`],
                      ['DISCARD', `Discard (${combat.discard_pile.length})`],
                      ['EXHAUST', `Exhaust (${combat.exhaust_pile.length})`],
                    ] as Array<[DeckFilter, string]>
                  ).map(([filterKey, label]) => (
                    <button
                      key={filterKey}
                      type="button"
                      data-testid={`deck-filter-${filterKey}`}
                      onClick={() => setDeckFilter(filterKey)}
                      className={`rounded px-2 py-1 font-mono text-[11px] transition cursor-pointer ${
                        deckFilter === filterKey
                          ? 'bg-amber-500 font-bold text-stone-950'
                          : 'border border-stone-700 bg-stone-900 text-stone-300 hover:border-amber-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-stone-400">
                <span>{deckSectionLabel}</span>
                <span className="font-mono">{visibleCards.length} cards</span>
              </div>

              {visibleCards.length === 0 ? (
                <div className="rounded border border-stone-800 bg-stone-900/50 p-6 text-center text-xs text-stone-500">
                  No cards in this pile.
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {visibleCards.map((cardInst) => {
                    const baseDef = CARD_BY_ID.get(cardInst.card_id);
                    if (!baseDef) {
                      return null;
                    }
                    const def = getEffectiveCardDef(baseDef, cardInst.upgraded);
                    const tagStyle = CARD_UNIT_TAG_STYLES[def.unit_tag];
                    const matchingUnits = getMatchingUnitNames(
                      def.unit_tag,
                      displayUnits,
                      def.unit_id,
                    );
                    const artPath = getCardArtPath(def.id, def.unit_tag);
                    return (
                      <div
                        key={cardInst.instance_id}
                        className={`rounded-lg border border-stone-800 bg-stone-900/80 p-2.5 space-y-1.5 ${tagStyle.accentBorderClass}`}
                      >
                        {artPath && (
                          <div className="h-20 w-full overflow-hidden rounded border border-stone-800 bg-stone-950">
                            <img
                              src={artPath}
                              alt=""
                              aria-hidden="true"
                              className="h-full w-full object-cover object-center select-none"
                            />
                          </div>
                        )}
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-xs font-bold text-stone-100">
                            {def.name}
                            {cardInst.upgraded && (
                              <span className="ml-1 text-emerald-400">+</span>
                            )}
                          </span>
                          <span className="shrink-0 rounded bg-amber-600/30 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                            {def.cp_cost === null ? '—' : `${def.cp_cost} CP`}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                          <span
                            className={`rounded px-1.5 py-0.5 font-bold ${tagStyle.badgeClass}`}
                          >
                            {tagStyle.icon} {tagStyle.label}
                          </span>
                          <span className="rounded bg-stone-950 px-1 text-stone-400">
                            {def.rarity}
                          </span>
                          {def.resource_cost.ammo && (
                            <span className="rounded bg-sky-950 px-1 text-sky-300">
                              {def.resource_cost.ammo} Ammo
                            </span>
                          )}
                          {def.resource_cost.fuel && (
                            <span className="rounded bg-orange-950 px-1 text-orange-300">
                              {def.resource_cost.fuel} Fuel
                            </span>
                          )}
                        </div>
                        <div className="truncate font-mono text-[10px] text-stone-400">
                          {matchingUnits.length > 0
                            ? `Unit: ${matchingUnits.join(', ')}`
                            : 'No matching unit'}
                        </div>
                        <CardDescription text={def.description} />
                        <div className="border-t border-stone-800 pt-1 font-mono text-[10px] text-stone-500">
                          {formatTargetingMode(def.targeting)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : activeTab === 'RELICS' ? (
            <>
              <div className="flex items-center justify-between text-xs text-stone-400">
                <span>Equipped Caravan Relics</span>
                <span className="font-mono">{run.relics.length} active</span>
              </div>

              {run.relics.length === 0 ? (
                <div className="rounded border border-stone-800 bg-stone-900/50 p-6 text-center text-xs text-stone-500">
                  No relics equipped yet.
                </div>
              ) : (
                <div className="space-y-2.5" data-testid="relics-list">
                  {run.relics.map((relicId) => {
                    const relic = RELIC_BY_ID.get(relicId);
                    if (!relic) {
                      return null;
                    }
                    return (
                      <div
                        key={relic.id}
                        data-testid={`relic-item-${relic.id}`}
                        className="rounded-lg border border-purple-800/60 bg-stone-900/80 p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 text-sm font-bold text-purple-200">
                            <RelicIcon relicId={relic.id} className="h-7 w-7 shrink-0" />
                            <span>{relic.name}</span>
                          </span>
                          <span className="rounded bg-purple-950/80 px-2 py-0.5 font-mono text-[10px] text-purple-300">
                            {relic.is_starter ? 'STARTER RELIC' : 'RELIC'}
                          </span>
                        </div>
                        <p className="text-xs text-stone-200">
                          {relic.description}
                        </p>
                        <div className="font-mono text-[10px] text-stone-500">
                          Trigger: {formatRelicTrigger(relic.trigger)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            (() => {
              const faction = FACTION_BY_ID.get(run.faction_id);
              const aliveUnitsWithPassives = displayUnits
                .filter((u) => u.current_hull > 0)
                .map((u) => ({ unit: u, def: UNIT_BY_ID.get(u.unit_id) }))
                .filter((item) => Boolean(item.def?.passive_description));

              return (
                <div className="space-y-4" data-testid="faction-drawer-panel">
                  {faction && (
                    <div className="rounded-lg border border-amber-800/60 bg-stone-900/80 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-amber-300">
                          ⚑ {faction.name}
                        </h3>
                        <span className="font-mono text-[10px] text-stone-400">
                          Cargo: {faction.thematic_cargo} · Base CP:{' '}
                          {faction.max_cp}
                        </span>
                      </div>
                      <p className="text-xs text-stone-300">{faction.theme}</p>
                    </div>
                  )}

                  {faction && (
                    <div className="space-y-2">
                      <h4 className="font-mono text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Faction Passives &amp; Doctrine
                      </h4>
                      {faction.passives.map((passive) => (
                        <div
                          key={passive.id}
                          data-testid={`faction-passive-${passive.id}`}
                          className={`rounded-lg border p-3 space-y-1.5 ${
                            passive.kind === 'STRENGTH'
                              ? 'border-emerald-800/70 bg-emerald-950/25'
                              : 'border-rose-800/70 bg-rose-950/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-stone-100">
                              {passive.name}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                                passive.kind === 'STRENGTH'
                                  ? 'bg-emerald-900/80 text-emerald-200'
                                  : 'bg-rose-900/80 text-rose-200'
                              }`}
                            >
                              {passive.kind}
                            </span>
                          </div>
                          <p className="text-xs text-stone-300">
                            {passive.summary}
                          </p>
                          <ul className="list-disc space-y-1 pl-4 text-xs text-stone-300">
                            {passive.details.map((line, i) => (
                              <li key={i}>{line}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}

                  {inCombat &&
                    combat &&
                    (combat.active_powers.length > 0 ||
                      combat.next_artillery_discount) && (
                      <div className="space-y-2">
                        <h4 className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-400">
                          Active Combat Buffs
                        </h4>
                        {combat.next_artillery_discount && (
                          <div className="rounded border border-orange-700/60 bg-orange-950/30 p-2.5 text-xs text-orange-200">
                            <strong>Forward Observer:</strong> Next ARTILLERY
                            card played costs -{combat.next_artillery_discount.cp}{' '}
                            CP and -{combat.next_artillery_discount.ammo} Ammo.
                          </div>
                        )}
                        {combat.active_powers.map((powerId) => {
                          const card = CARD_BY_ID.get(powerId);
                          return (
                            <div
                              key={powerId}
                              className="rounded border border-amber-700/60 bg-amber-950/30 p-2.5 text-xs text-amber-200"
                            >
                              <strong>{card?.name ?? powerId}:</strong>{' '}
                              {card?.description}
                            </div>
                          );
                        })}
                      </div>
                    )}

                  <div className="space-y-2">
                    <h4 className="font-mono text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Active Caravan Unit Passives (
                      {aliveUnitsWithPassives.length})
                    </h4>
                    <div className="space-y-1.5">
                      {aliveUnitsWithPassives.map(({ unit, def }) => (
                        <div
                          key={unit.instance_id}
                          className="rounded border border-stone-800 bg-stone-900/70 p-2.5 text-xs"
                        >
                          <span className="font-bold text-stone-100">
                            {def?.name}:
                          </span>{' '}
                          <span className="text-stone-300">
                            {def?.passive_description}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()
          )}
        </div>
      </aside>
    </div>
  );
}
