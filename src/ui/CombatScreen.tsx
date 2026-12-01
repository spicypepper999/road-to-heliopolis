import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { soundManager } from '../audio/soundManager';
import { CARD_BY_ID, ENCOUNTER_BY_ID, UNIT_BY_ID } from '../data';
import {
  canPlayCard,
  getPlayerUnitAt,
  getValidEnemyTargets,
  isMovementCard,
  isOrthogonallyAdjacent,
  predictCardTargetDamage,
  resolveDirectSameLaneTarget,
  type CombatUnitState,
  type PredictedDamage,
} from '../engine/combat';
import type { StageInteractionState } from '../renderer';
import { useGameStore } from '../store/useGameStore';
import type { LaneIndex, RelativeTileCoordinate, RowIndex } from '../types';
import { BattlefieldCanvas } from './BattlefieldCanvas';
import type { PlaybackSpeed } from './playback/types';

const PLAYBACK_SPEEDS: readonly PlaybackSpeed[] = ['1x', '2x', 'INSTANT'];
const SPEED_STORAGE_KEY = 'rth_playback_speed_v1';

function loadInitialSpeed(): PlaybackSpeed {
  if (typeof window === 'undefined' || !window.localStorage) {
    return '1x';
  }
  const saved = window.localStorage.getItem(SPEED_STORAGE_KEY);
  return saved === '1x' || saved === '2x' || saved === 'INSTANT' ? saved : '1x';
}

export function CombatScreen() {
  const combat = useGameStore((s) => s.combat);
  const combatEventBatchId = useGameStore((s) => s.combatEventBatchId);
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
  const [hoveredCardInstanceId, setHoveredCardInstanceId] = useState<
    string | null
  >(null);
  const [playbackSpeed, setPlaybackSpeedState] =
    useState<PlaybackSpeed>(loadInitialSpeed);
  const [isPlayingVfx, setIsPlayingVfx] = useState(false);

  function setPlaybackSpeed(next: PlaybackSpeed) {
    setPlaybackSpeedState(next);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(SPEED_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
    }
  }

  const isDeployment = combat?.phase === 'DEPLOYMENT';
  const inputLocked = isPlayingVfx;
  const encounter = combat ? ENCOUNTER_BY_ID.get(combat.encounter_id) : undefined;

  // Active card for targeting/preview: selected card takes precedence over hovered card
  const activeCardInstanceId = selectedCardInstanceId ?? hoveredCardInstanceId;
  const activeCardInst =
    combat && activeCardInstanceId
      ? combat.hand.find((c) => c.instance_id === activeCardInstanceId) ?? null
      : null;
  const activeCardDef = activeCardInst
    ? CARD_BY_ID.get(activeCardInst.card_id) ?? null
    : null;

  const selectedCardInst =
    combat && selectedCardInstanceId
      ? combat.hand.find((c) => c.instance_id === selectedCardInstanceId) ??
        null
      : null;
  const selectedCardDef = selectedCardInst
    ? CARD_BY_ID.get(selectedCardInst.card_id) ?? null
    : null;

  const activeSourceUnit: CombatUnitState | null =
    combat && activeCardDef
      ? combat.player_units.find((u) => {
          if (u.current_hull <= 0) {
            return false;
          }
          if (
            activeCardDef.unit_tag === 'UNIVERSAL' ||
            activeCardDef.unit_tag === 'STATUS'
          ) {
            return false;
          }
          return UNIT_BY_ID.get(u.unit_id)?.tags.includes(
            activeCardDef.unit_tag,
          );
        }) ?? null
      : null;

  const isEnemyTargetingActive =
    activeCardDef !== null &&
    (activeCardDef.targeting === 'DIRECT_SAME_LANE' ||
      activeCardDef.targeting === 'DIRECT_ADJACENT_LANE' ||
      activeCardDef.targeting === 'INDIRECT_ANY' ||
      activeCardDef.targeting === 'INDIRECT_AOE_CROSS' ||
      activeCardDef.targeting === 'ENEMY_ANY');

  const isSelectedEnemyTargeting =
    selectedCardDef !== null &&
    (selectedCardDef.targeting === 'DIRECT_SAME_LANE' ||
      selectedCardDef.targeting === 'DIRECT_ADJACENT_LANE' ||
      selectedCardDef.targeting === 'INDIRECT_ANY' ||
      selectedCardDef.targeting === 'INDIRECT_AOE_CROSS' ||
      selectedCardDef.targeting === 'ENEMY_ANY');

  const validEnemyTargets: RelativeTileCoordinate[] = useMemo(() => {
    if (!combat || !isEnemyTargetingActive || !activeCardDef?.targeting) {
      return [];
    }
    return getValidEnemyTargets(
      combat,
      activeCardDef.targeting,
      activeSourceUnit ? activeSourceUnit.position.lane : 1,
    );
  }, [combat, isEnemyTargetingActive, activeCardDef, activeSourceUnit]);

  const isPlayerFlankShot =
    combat !== null &&
    activeCardDef?.targeting === 'DIRECT_SAME_LANE' &&
    resolveDirectSameLaneTarget(
      combat,
      'ENEMY',
      activeSourceUnit ? activeSourceUnit.position.lane : 1,
    ).isFlanking;

  const isMoveMode = selectedCardDef !== null && isMovementCard(selectedCardDef);
  const activeMover: CombatUnitState | null =
    combat && isMoveMode
      ? combat.player_units.find(
          (u) =>
            u.instance_id ===
            (selectedMoverId ?? activeSourceUnit?.instance_id),
        ) ?? null
      : null;

  const isAllySingleTarget =
    selectedCardDef !== null &&
    !isMoveMode &&
    selectedCardDef.targeting === 'ALLY_ANY';

  const stageInteraction: StageInteractionState = useMemo(() => {
    const targetPreviews: Record<string, PredictedDamage> = {};
    if (combat && activeCardInstanceId) {
      for (const tile of validEnemyTargets) {
        const pred = predictCardTargetDamage(
          combat,
          activeCardInstanceId,
          tile,
          activeSourceUnit?.instance_id,
        );
        if (pred) {
          targetPreviews[`${tile.lane}-${tile.row}`] = pred;
        }
      }
    }

    const highlightedPlayerTiles: RelativeTileCoordinate[] = [];
    if (combat && !isDeployment) {
      for (const row of [0, 1] as const) {
        for (const lane of [0, 1, 2] as const) {
          const unit = getPlayerUnitAt(combat, lane, row);
          const canMoveHere =
            isMoveMode &&
            activeMover !== null &&
            isOrthogonallyAdjacent(activeMover.position, { lane, row }) &&
            (!unit ||
              Boolean(selectedCardDef?.effects.some((e) => e.type === 'SWAP')));
          if (
            canMoveHere ||
            (isAllySingleTarget && unit !== null) ||
            (isMoveMode && !activeMover && unit !== null)
          ) {
            highlightedPlayerTiles.push({ lane, row });
          }
        }
      }
    }

    return {
      isDeployment: Boolean(isDeployment),
      inputLocked,
      selectedDeployUnitId,
      validEnemyTargets,
      isSelectedEnemyTargeting,
      isPlayerFlankShot,
      targetPreviews,
      highlightedPlayerTiles,
    };
  }, [
    combat,
    activeCardInstanceId,
    validEnemyTargets,
    activeSourceUnit,
    isDeployment,
    isMoveMode,
    activeMover,
    selectedCardDef,
    isAllySingleTarget,
    inputLocked,
    selectedDeployUnitId,
    isSelectedEnemyTargeting,
    isPlayerFlankShot,
  ]);

  if (!combat) {
    return null;
  }

  function handleCardClick(cardInstanceId: string) {
    if (!combat || inputLocked) {
      return;
    }
    const cardInst = combat.hand.find((c) => c.instance_id === cardInstanceId);
    const cardDef = cardInst ? CARD_BY_ID.get(cardInst.card_id) : null;
    if (!cardDef) {
      return;
    }

    soundManager.play('ui_click');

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
      setHoveredCardInstanceId(null);
      return;
    }

    selectCard(cardInstanceId);
    setSelectedMoverId(null);
  }

  function handleEnemyTileClick(lane: LaneIndex, row: RowIndex) {
    if (inputLocked || !isSelectedEnemyTargeting || !selectedCardDef) {
      return;
    }
    const isValid = validEnemyTargets.some(
      (t) => t.lane === lane && t.row === row,
    );
    if (!isValid) {
      return;
    }
    playSelectedCard({
      sourceUnitId: activeSourceUnit?.instance_id,
      targetTile: { lane, row },
    });
    setSelectedMoverId(null);
    setHoveredCardInstanceId(null);
  }

  function handlePlayerTileClick(lane: LaneIndex, row: RowIndex) {
    if (!combat || inputLocked) {
      return;
    }
    const occupant = getPlayerUnitAt(combat, lane, row);

    if (isDeployment) {
      if (!selectedDeployUnitId) {
        if (occupant) {
          soundManager.play('ui_click');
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
        sourceUnitId: activeSourceUnit?.instance_id,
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

  return (
    <main className="mx-auto max-w-5xl px-4 py-4 space-y-3">
      {/* Combat HUD Strip */}
      <section className="panel-metal flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-900/50 p-3">
        <div>
          <h2 className="stencil-heading text-base font-bold text-amber-200">
            {encounter?.name ?? combat.encounter_id}
          </h2>
          <p className="font-mono text-xs text-stone-400">
            Turn {combat.turn} · Phase: {combat.phase}
            {inputLocked && (
              <span className="ml-2 text-amber-400">· Resolving...</span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Playback Speed Controls */}
          <div
            className="flex items-center rounded border border-stone-700 bg-stone-950 p-0.5 font-mono text-[10px]"
            aria-label="Combat Playback Speed"
          >
            {PLAYBACK_SPEEDS.map((spd) => (
              <button
                key={spd}
                type="button"
                data-testid={`playback-speed-${spd}`}
                onClick={() => {
                  soundManager.play('ui_click');
                  setPlaybackSpeed(spd);
                }}
                className={`rounded px-1.5 py-0.5 transition cursor-pointer ${
                  playbackSpeed === spd
                    ? 'bg-amber-600 font-bold text-stone-950'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                {spd}
              </button>
            ))}
          </div>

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
                soundManager.play('turn_bell');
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
              disabled={combat.phase !== 'PLAYER_TURN' || inputLocked}
              onClick={() => {
                soundManager.play('ui_click');
                endCombatTurn();
              }}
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
            {isSelectedEnemyTargeting
              ? 'Click a highlighted Enemy tile on the battlefield to fire.'
              : isMoveMode
                ? activeMover
                  ? `Click an adjacent Player tile to move/swap ${UNIT_BY_ID.get(activeMover.unit_id)?.name}.`
                  : 'Click a Player unit on the battlefield to move, then an adjacent tile.'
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

      {/* Dedicated PixiJS v8 WebGL Battlefield Renderer */}
      <BattlefieldCanvas
        combat={combat}
        combatEventBatchId={combatEventBatchId}
        playbackSpeed={playbackSpeed}
        interaction={stageInteraction}
        onPlayerTileClick={handlePlayerTileClick}
        onEnemyTileClick={handleEnemyTileClick}
        onPlaybackChange={setIsPlayingVfx}
      />

      {/* React Command Hand */}
      <section className="panel-metal relative z-20 rounded-lg border border-stone-800 p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <h3 className="stencil-heading font-bold text-stone-200">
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
            <AnimatePresence mode="popLayout">
              {combat.hand.map((cardInst) => {
                const def = CARD_BY_ID.get(cardInst.card_id);
                if (!def) {
                  return null;
                }
                const validation = canPlayCard(combat, cardInst.instance_id);
                const isSelected =
                  selectedCardInstanceId === cardInst.instance_id;
                const disabled = !validation.valid || inputLocked;

                return (
                  <motion.button
                    key={cardInst.instance_id}
                    layout
                    initial={{ opacity: 0, y: 18, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -16, scale: 0.92 }}
                    whileHover={disabled ? undefined : { y: -4 }}
                    transition={{ duration: 0.18 }}
                    type="button"
                    data-testid={`hand-card-${def.id}`}
                    disabled={disabled}
                    onMouseEnter={() => {
                      if (!disabled) {
                        setHoveredCardInstanceId(cardInst.instance_id);
                        soundManager.play('card_hover');
                      }
                    }}
                    onMouseLeave={() => {
                      setHoveredCardInstanceId((prev) =>
                        prev === cardInst.instance_id ? null : prev,
                      );
                    }}
                    onClick={() => handleCardClick(cardInst.instance_id)}
                    className={`flex flex-col justify-between rounded-lg border p-2.5 text-left transition ${
                      isSelected
                        ? 'border-amber-400 bg-amber-950/40 ring-2 ring-amber-400/70'
                        : !disabled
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
                  </motion.button>
                );
              })}
            </AnimatePresence>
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
