import { useState } from 'react';
import { CARD_BY_ID, ENCOUNTER_BY_ID, ENEMY_BY_ID, UNIT_BY_ID } from '../data';
import {
  canPlayCard,
  getEnemyUnitAt,
  getPlayerUnitAt,
  getValidEnemyTargets,
  hasSmokeOnTile,
  isMovementCard,
  isOrthogonallyAdjacent,
  resolveDirectSameLaneTarget,
  ROW_FRONT,
  ROW_REAR,
  type CombatEnemyState,
  type CombatUnitState,
} from '../engine/combat';
import { useGameStore } from '../store/useGameStore';
import type { LaneIndex, RelativeTileCoordinate, RowIndex } from '../types';
import { StatusBadge } from './StatusBadge';

const LANES: readonly LaneIndex[] = [0, 1, 2];
const LANE_LABELS = ['Left (L0)', 'Center (L1)', 'Right (L2)'];

function HullBar({ current, max }: { current: number; max: number }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (current / max) * 100)) : 0;
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between font-mono text-[10px] text-stone-300">
        <span>HULL</span>
        <span>
          {current}/{max}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded bg-stone-800">
        <div
          className={`h-full transition-all ${
            pct < 50 ? 'bg-red-500' : 'bg-emerald-500'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function CombatScreen() {
  const combat = useGameStore((s) => s.combat);
  const selectedCardInstanceId = useGameStore((s) => s.selectedCardInstanceId);
  const selectCard = useGameStore((s) => s.selectCard);
  const playSelectedCard = useGameStore((s) => s.playSelectedCard);
  const endCombatTurn = useGameStore((s) => s.endCombatTurn);
  const repositionUnitInDeployment = useGameStore(
    (s) => s.repositionUnitInDeployment,
  );
  const confirmCombatDeployment = useGameStore(
    (s) => s.confirmCombatDeployment,
  );

  const [selectedMoverId, setSelectedMoverId] = useState<string | null>(null);
  const [selectedDeployUnitId, setSelectedDeployUnitId] = useState<
    string | null
  >(null);

  if (!combat) {
    return null;
  }

  const isDeployment = combat.phase === 'DEPLOYMENT';

  const encounter = ENCOUNTER_BY_ID.get(combat.encounter_id);
  const selectedCardInst = selectedCardInstanceId
    ? combat.hand.find((c) => c.instance_id === selectedCardInstanceId) ?? null
    : null;
  const selectedCardDef = selectedCardInst
    ? CARD_BY_ID.get(selectedCardInst.card_id) ?? null
    : null;

  // Determine default source unit for the selected card
  const defaultSourceUnit: CombatUnitState | null = selectedCardDef
    ? combat.player_units.find((u) => {
        if (u.current_hull <= 0) {
          return false;
        }
        if (
          selectedCardDef.unit_tag === 'UNIVERSAL' ||
          selectedCardDef.unit_tag === 'STATUS'
        ) {
          return false;
        }
        return UNIT_BY_ID.get(u.unit_id)?.tags.includes(
          selectedCardDef.unit_tag,
        );
      }) ?? null
    : null;

  const isEnemyTargeting =
    selectedCardDef !== null &&
    (selectedCardDef.targeting === 'DIRECT_SAME_LANE' ||
      selectedCardDef.targeting === 'DIRECT_ADJACENT_LANE' ||
      selectedCardDef.targeting === 'INDIRECT_ANY' ||
      selectedCardDef.targeting === 'INDIRECT_AOE_CROSS' ||
      selectedCardDef.targeting === 'ENEMY_ANY');

  const validEnemyTargets: RelativeTileCoordinate[] =
    isEnemyTargeting && selectedCardDef?.targeting
      ? getValidEnemyTargets(
          combat,
          selectedCardDef.targeting,
          defaultSourceUnit ? defaultSourceUnit.position.lane : 1,
        )
      : [];

  const isPlayerFlankShot =
    selectedCardDef?.targeting === 'DIRECT_SAME_LANE' &&
    resolveDirectSameLaneTarget(
      combat,
      'ENEMY',
      defaultSourceUnit ? defaultSourceUnit.position.lane : 1,
    ).isFlanking;

  const isMoveMode = selectedCardDef !== null && isMovementCard(selectedCardDef);
  const activeMover: CombatUnitState | null = isMoveMode
    ? combat.player_units.find(
        (u) => u.instance_id === (selectedMoverId ?? defaultSourceUnit?.instance_id),
      ) ?? null
    : null;

  const isAllySingleTarget =
    selectedCardDef !== null &&
    !isMoveMode &&
    selectedCardDef.targeting === 'ALLY_ANY';

  function handleCardClick(cardInstanceId: string) {
    if (!combat) {
      return;
    }
    const cardInst = combat.hand.find((c) => c.instance_id === cardInstanceId);
    const cardDef = cardInst ? CARD_BY_ID.get(cardInst.card_id) : null;
    if (!cardDef) {
      return;
    }

    if (selectedCardInstanceId === cardInstanceId) {
      selectCard(null);
      setSelectedMoverId(null);
      return;
    }

    // Immediate play for non-movement SELF / ALLY_ALL / STATUS cards
    if (
      !isMovementCard(cardDef) &&
      (cardDef.targeting === 'SELF' ||
        cardDef.targeting === 'ALLY_ALL' ||
        cardDef.targeting === null)
    ) {
      selectCard(cardInstanceId);
      playSelectedCard();
      setSelectedMoverId(null);
      return;
    }

    selectCard(cardInstanceId);
    setSelectedMoverId(null);
  }

  function handleEnemyTileClick(lane: LaneIndex, row: RowIndex) {
    if (!isEnemyTargeting || !selectedCardDef) {
      return;
    }
    const isValid = validEnemyTargets.some(
      (t) => t.lane === lane && t.row === row,
    );
    if (!isValid) {
      return;
    }
    playSelectedCard({
      sourceUnitId: defaultSourceUnit?.instance_id,
      targetTile: { lane, row },
    });
    setSelectedMoverId(null);
  }

  function handlePlayerTileClick(lane: LaneIndex, row: RowIndex) {
    if (!combat) {
      return;
    }
    const occupant = getPlayerUnitAt(combat, lane, row);

    // Pre-battle DEPLOYMENT phase: click a unit to pick it up, then click any tile to move or swap freely
    if (isDeployment) {
      if (!selectedDeployUnitId) {
        if (occupant) {
          setSelectedDeployUnitId(occupant.instance_id);
        }
        return;
      }
      if (occupant?.instance_id === selectedDeployUnitId) {
        setSelectedDeployUnitId(null);
        return;
      }
      repositionUnitInDeployment(selectedDeployUnitId, { lane, row });
      setSelectedDeployUnitId(null);
      return;
    }

    if (!selectedCardDef) {
      return;
    }

    if (isAllySingleTarget && occupant) {
      playSelectedCard({
        sourceUnitId: defaultSourceUnit?.instance_id,
        targetUnitId: occupant.instance_id,
      });
      return;
    }

    if (isMoveMode) {
      if (!activeMover) {
        if (occupant) {
          setSelectedMoverId(occupant.instance_id);
        }
        return;
      }
      if (isOrthogonallyAdjacent(activeMover.position, { lane, row })) {
        playSelectedCard({
          sourceUnitId: activeMover.instance_id,
          targetUnitId: activeMover.instance_id,
          destinationTile: { lane, row },
        });
        setSelectedMoverId(null);
      } else if (occupant) {
        setSelectedMoverId(occupant.instance_id);
      }
    }
  }

  function renderIntentText(enemy: CombatEnemyState): string {
    const intent = enemy.current_intent;
    if (!intent) {
      return 'Idle';
    }
    if (intent.lane_weapons && intent.lane_weapons.length > 0) {
      return `Multi-Weapon (${intent.lane_weapons.length} lanes)`;
    }
    const parts: string[] = [];
    if (intent.action.damage) {
      parts.push(`⚔ ${intent.action.damage} dmg`);
    }
    if (intent.action.shield) {
      parts.push(`🛡 +${intent.action.shield}`);
    }
    if (intent.action.status_id) {
      parts.push(intent.action.status_id);
    }
    if (intent.isFlanking && intent.preview_target) {
      parts.push(
        `FLANK → (L${intent.preview_target.lane},${intent.preview_target.row === 0 ? 'F' : 'R'})`,
      );
    } else if (intent.locked_target) {
      parts.push(
        `→ (L${intent.locked_target.lane},${intent.locked_target.row === 0 ? 'F' : 'R'})`,
      );
    }
    return parts.join(' · ') || intent.action.description;
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-4 space-y-3">
      {/* Combat HUD Strip */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-800 bg-stone-900 p-3">
        <div>
          <h2 className="text-base font-bold text-stone-100">
            {encounter?.name ?? combat.encounter_id}
          </h2>
          <p className="font-mono text-xs text-stone-400">
            Turn {combat.turn} · Phase: {combat.phase}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* CP Counter */}
          <div
            data-testid="cp-counter"
            className="rounded-md border border-amber-500/70 bg-amber-950/40 px-3 py-1.5 font-mono text-sm text-amber-200"
          >
            CP: <strong>{combat.cp}</strong> / {combat.max_cp}
          </div>

          {/* Escape Track */}
          <div
            data-testid="escape-track"
            className="rounded-md border border-stone-700 bg-stone-950 px-3 py-1.5 font-mono text-xs text-stone-200"
          >
            {combat.escape_target !== null ? (
              <span>
                ESCAPE:{' '}
                <strong className="text-sky-300">
                  {combat.escape_progress}/{combat.escape_target}
                </strong>
              </span>
            ) : (
              <span className="text-rose-300">ESCAPE: DISABLED (BOSS)</span>
            )}
          </div>

          {isDeployment ? (
            <button
              type="button"
              data-testid="confirm-deployment-btn"
              onClick={() => {
                setSelectedDeployUnitId(null);
                confirmCombatDeployment();
              }}
              className="rounded-md bg-emerald-500 px-4 py-1.5 text-sm font-bold text-stone-950 transition hover:bg-emerald-400 cursor-pointer"
            >
              Start Battle
            </button>
          ) : (
            <button
              type="button"
              data-testid="end-turn-btn"
              disabled={combat.phase !== 'PLAYER_TURN'}
              onClick={() => endCombatTurn()}
              className="rounded-md bg-amber-600 px-4 py-1.5 text-sm font-bold text-stone-950 transition hover:bg-amber-500 disabled:opacity-40 cursor-pointer"
            >
              End Turn
            </button>
          )}
        </div>
      </section>

      {/* Deployment Phase Banner */}
      {isDeployment && (
        <div
          data-testid="deployment-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded border border-emerald-500/60 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200"
        >
          <span>
            <strong>Unit Placement Phase:</strong>{' '}
            {selectedDeployUnitId
              ? `Click any Player tile to move or swap ${
                  UNIT_BY_ID.get(
                    combat.player_units.find(
                      (u) => u.instance_id === selectedDeployUnitId,
                    )?.unit_id ?? '',
                  )?.name ?? 'unit'
                }.`
              : 'Inspect enemy intents above, then click any caravan unit and any Player tile to adjust your formation freely before Turn 1.'}
          </span>
          {selectedDeployUnitId && (
            <button
              type="button"
              onClick={() => setSelectedDeployUnitId(null)}
              className="rounded border border-emerald-700 px-2 py-0.5 text-[11px] hover:bg-emerald-900/50 cursor-pointer"
            >
              Cancel Selection
            </button>
          )}
        </div>
      )}

      {/* Active Targeting Hint */}
      {selectedCardDef && (
        <div className="flex items-center justify-between rounded border border-amber-500/60 bg-amber-950/30 px-3 py-1.5 text-xs text-amber-200">
          <span>
            Selected: <strong>{selectedCardDef.name}</strong> —{' '}
            {isEnemyTargeting
              ? 'Click a highlighted Enemy tile to fire.'
              : isMoveMode
                ? activeMover
                  ? `Click an adjacent Player tile to move/swap ${UNIT_BY_ID.get(activeMover.unit_id)?.name}.`
                  : 'Click a Player unit to move, then an adjacent tile.'
                : 'Click a highlighted Player unit.'}
          </span>
          <button
            type="button"
            onClick={() => {
              selectCard(null);
              setSelectedMoverId(null);
            }}
            className="rounded border border-amber-700 px-2 py-0.5 text-[11px] hover:bg-amber-900/50 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Vertically Aligned 3-Lane Battlefield: Enemy (Top) -> Engagement Line -> Player (Bottom) */}
      <section
        data-testid="vertical-battlefield"
        className="space-y-2.5"
        aria-label="Vertically Aligned 3x2 Battlefield"
      >
        {/* TOP: Enemy Grid (ROW_REAR on top, ROW_FRONT facing DOWN toward Player) */}
        <div
          data-testid="enemy-grid"
          className="rounded-lg border border-rose-900/60 bg-stone-900/70 p-3 space-y-2"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300">
              Hostile Formation (Top)
            </h3>
            <span className="font-mono text-[10px] text-stone-400">
              Top: ROW_REAR · Bottom: ROW_FRONT (Facing Down ▼)
            </span>
          </div>

          {[ROW_REAR, ROW_FRONT].map((row) => (
            <div
              key={row}
              data-testid={`enemy-row-${row}`}
              className="grid grid-cols-3 gap-2"
            >
              {LANES.map((lane) => {
                const enemy = getEnemyUnitAt(combat, lane, row);
                const def = enemy ? ENEMY_BY_ID.get(enemy.enemy_id) : null;
                const isTargetable = validEnemyTargets.some(
                  (t) => t.lane === lane && t.row === row,
                );

                return (
                  <button
                    key={`${lane}-${row}`}
                    type="button"
                    data-testid={`enemy-tile-${lane}-${row}`}
                    disabled={!isTargetable}
                    onClick={() => handleEnemyTileClick(lane, row)}
                    className={`min-h-[104px] rounded-md border p-2 text-left transition ${
                      isTargetable
                        ? 'border-amber-400 bg-rose-950/50 ring-2 ring-amber-400/70 hover:bg-rose-900/50 cursor-pointer'
                        : row === ROW_FRONT
                          ? 'border-rose-900/70 bg-stone-950/80'
                          : 'border-stone-800 bg-stone-950/60'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] text-stone-500">
                      <span>
                        {LANE_LABELS[lane]} ·{' '}
                        {row === ROW_FRONT ? 'FRONT ▼' : 'REAR'}
                      </span>
                      {isTargetable && (
                        <span className="rounded bg-amber-500 px-1 font-bold text-stone-950">
                          {isPlayerFlankShot ? 'FLANK' : 'TARGET'}
                        </span>
                      )}
                    </div>

                    {enemy && def ? (
                      <div className="mt-1 space-y-1">
                        <div className="text-xs font-bold text-rose-100">
                          {def.name}
                        </div>
                        <HullBar
                          current={enemy.current_hull}
                          max={enemy.max_hull}
                        />
                        <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                          <span className="rounded bg-stone-800 px-1.5 py-0.5 text-stone-200">
                            ARM {enemy.armor}
                          </span>
                          {enemy.shield > 0 && (
                            <StatusBadge
                              statusId="SHIELD"
                              value={enemy.shield}
                              labelOverride={`SHD ${enemy.shield}`}
                            />
                          )}
                        </div>
                        <div className="rounded border border-rose-800/70 bg-rose-950/60 px-1.5 py-0.5 font-mono text-[10px] text-rose-200">
                          {renderIntentText(enemy)}
                        </div>
                        {enemy.status_effects.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {enemy.status_effects.map((st) => (
                              <StatusBadge
                                key={st.id}
                                statusId={st.id}
                                value={st.stacks}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="mt-5 text-center font-mono text-[11px] text-stone-600">
                        Empty Tile
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* CENTER: Aligned 3-Lane Engagement Divider + Massed Fire Counters */}
        <div
          data-testid="engagement-divider"
          className="grid grid-cols-3 gap-2 px-3"
        >
          {LANES.map((lane) => {
            const count = combat.lane_fire_count[lane];
            const bonus = count >= 1 ? count * 2 : 0;
            return (
              <div
                key={lane}
                className={`flex items-center justify-between rounded border px-2.5 py-1 font-mono text-[11px] ${
                  count >= 1
                    ? 'border-amber-500/70 bg-amber-950/40 text-amber-200'
                    : 'border-stone-800 bg-stone-900/70 text-stone-400'
                }`}
              >
                <span>▼ {LANE_LABELS[lane]} ▲</span>
                <span>
                  MF: <strong>{count}</strong>
                  {bonus > 0 ? ` (Next +${bonus})` : ''}
                </span>
              </div>
            );
          })}
        </div>

        {/* BOTTOM: Player Grid (ROW_FRONT facing UP toward Enemy, ROW_REAR on bottom) */}
        <div
          data-testid="player-grid"
          className="rounded-lg border border-sky-900/60 bg-stone-900/70 p-3 space-y-2"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">
              Player Caravan (Bottom)
            </h3>
            <span className="font-mono text-[10px] text-stone-400">
              Top: ROW_FRONT (Facing Up ▲) · Bottom: ROW_REAR
            </span>
          </div>

          {[ROW_FRONT, ROW_REAR].map((row) => (
            <div
              key={row}
              data-testid={`player-row-${row}`}
              className="grid grid-cols-3 gap-2"
            >
              {LANES.map((lane) => {
                const unit = getPlayerUnitAt(combat, lane, row);
                const smoked = hasSmokeOnTile(combat, 'PLAYER', lane, row);
                const def = unit ? UNIT_BY_ID.get(unit.unit_id) : null;

                const canMoveHere =
                  isMoveMode &&
                  activeMover !== null &&
                  isOrthogonallyAdjacent(activeMover.position, { lane, row }) &&
                  (!unit ||
                    selectedCardDef?.effects.some((e) => e.type === 'SWAP'));

                const isDeploySelected =
                  isDeployment &&
                  unit !== null &&
                  unit.instance_id === selectedDeployUnitId;
                const isDeployTarget =
                  isDeployment && selectedDeployUnitId !== null && !isDeploySelected;
                const isDeployClickable =
                  isDeployment && (unit !== null || selectedDeployUnitId !== null);

                const isHighlighted =
                  canMoveHere ||
                  (isAllySingleTarget && unit !== null) ||
                  (isMoveMode && !activeMover && unit !== null);

                return (
                  <button
                    key={`${lane}-${row}`}
                    type="button"
                    data-testid={`player-tile-${lane}-${row}`}
                    onClick={() => handlePlayerTileClick(lane, row)}
                    className={`min-h-[104px] rounded-md border p-2 text-left transition ${
                      isDeploySelected
                        ? 'border-emerald-400 bg-emerald-950/40 ring-2 ring-emerald-400/80 cursor-pointer'
                        : isDeployTarget
                          ? 'border-emerald-500/70 bg-emerald-950/20 hover:border-emerald-400 hover:bg-emerald-950/40 cursor-pointer'
                          : isDeployClickable
                            ? 'border-sky-700/80 bg-stone-950/80 hover:border-emerald-400 cursor-pointer'
                            : isHighlighted
                              ? 'border-amber-400 bg-amber-950/30 ring-1 ring-amber-400/60 cursor-pointer'
                              : row === ROW_FRONT
                                ? 'border-sky-900/70 bg-stone-950/80'
                                : 'border-stone-800 bg-stone-950/60'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] text-stone-500">
                      <span>
                        {LANE_LABELS[lane]} ·{' '}
                        {row === ROW_FRONT ? 'FRONT ▲' : 'REAR'}
                      </span>
                      {smoked && <StatusBadge statusId="SMOKE" />}
                    </div>

                    {unit && def ? (
                      <div className="mt-1 space-y-1">
                        <div className="text-xs font-bold text-stone-100">
                          {def.name}
                        </div>
                        <HullBar
                          current={unit.current_hull}
                          max={unit.max_hull}
                        />
                        <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                          <span className="rounded bg-stone-800 px-1.5 py-0.5 text-stone-200">
                            ARM {unit.armor}
                          </span>
                          <StatusBadge
                            statusId="SHIELD"
                            value={unit.shield}
                            labelOverride={`SHD ${unit.shield}`}
                          />
                          {unit.cargo_assigned > 0 && (
                            <span className="rounded bg-amber-900/60 px-1.5 py-0.5 text-amber-200">
                              CRG {unit.cargo_assigned}
                            </span>
                          )}
                        </div>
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
                    ) : (
                      <div className="mt-5 text-center font-mono text-[11px] text-stone-600">
                        {isDeployTarget ? 'Click to Place Here' : 'Empty Tile'}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </section>

      {/* Hand of Cards */}
      <section className="rounded-lg border border-stone-800 bg-stone-900 p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <h3 className="font-bold uppercase tracking-wider text-stone-200">
            Command Hand ({combat.hand.length})
          </h3>
          <div className="flex gap-3 font-mono text-stone-400">
            <span>Draw: {combat.draw_pile.length}</span>
            <span>Discard: {combat.discard_pile.length}</span>
            <span>Exhaust: {combat.exhaust_pile.length}</span>
          </div>
        </div>

        {isDeployment ? (
          <div className="rounded border border-stone-800 bg-stone-950/60 p-4 text-center text-xs text-stone-400">
            Confirm your unit placement (click <strong>Start Battle</strong>) to
            draw your Turn 1 opening hand.
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {combat.hand.map((cardInst) => {
            const def = CARD_BY_ID.get(cardInst.card_id);
            if (!def) {
              return null;
            }
            const validation = canPlayCard(combat, cardInst.instance_id);
            const isSelected = selectedCardInstanceId === cardInst.instance_id;

            return (
              <button
                key={cardInst.instance_id}
                type="button"
                data-testid={`hand-card-${def.id}`}
                disabled={!validation.valid}
                onClick={() => handleCardClick(cardInst.instance_id)}
                className={`flex flex-col justify-between rounded-lg border p-2.5 text-left transition ${
                  isSelected
                    ? 'border-amber-400 bg-amber-950/40 ring-2 ring-amber-400/70'
                    : validation.valid
                      ? 'border-stone-700 bg-stone-950 hover:border-amber-500 cursor-pointer'
                      : 'border-stone-800 bg-stone-950/40 opacity-50 cursor-not-allowed'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-xs font-bold text-stone-100">
                      {def.name}
                    </span>
                    <span className="shrink-0 rounded bg-amber-600/30 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                      {def.cp_cost === null
                        ? '—'
                        : `${validation.effectiveCpCost ?? def.cp_cost} CP`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                    <span className="rounded bg-stone-800 px-1 text-stone-300">
                      {def.unit_tag}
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
                  <p className="text-[11px] leading-snug text-stone-300">
                    {def.description}
                  </p>
                </div>

                <div className="mt-2 border-t border-stone-800 pt-1 font-mono text-[10px] text-stone-500">
                  {def.targeting ?? 'UNPLAYABLE'}
                </div>
              </button>
            );
          })}
          </div>
        )}
      </section>

      {/* Compact Combat Log */}
      <section className="rounded-lg border border-stone-800 bg-stone-950 p-3">
        <h4 className="mb-1 font-mono text-[11px] uppercase text-stone-400">
          Combat Log
        </h4>
        <div className="max-h-24 overflow-y-auto space-y-0.5 font-mono text-[11px] text-stone-400">
          {combat.log.slice(-8).map((entry, idx) => (
            <div key={idx}>{entry}</div>
          ))}
        </div>
      </section>
    </main>
  );
}
