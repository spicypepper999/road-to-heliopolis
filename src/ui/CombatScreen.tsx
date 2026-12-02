import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { soundManager } from '../audio/soundManager';
import { CARD_BY_ID, ENCOUNTER_BY_ID, ENEMY_BY_ID, UNIT_BY_ID } from '../data';
import {
  canPlayCard,
  doesUnitMatchCard,
  getEnemyUnitAt,
  getPlayerUnitAt,
  getRigidDoctrineFlankDamageBonus,
  getUnitCrossEffects,
  getValidEnemyTargets,
  hasSmokeOnTile,
  isAdjacentIncludingDiagonal,
  isMovementCard,
  isOrthogonallyAdjacent,
  predictCardTargetDamage,
  resolveCombatLogEntryMeta,
  resolveDirectSameLaneTarget,
  ROW_FRONT,
  ROW_REAR,
  STATUS_EFFECT_REGISTRY,
  type CombatEnemyState,
  type CombatUnitState,
  type UnitCrossEffectLink,
} from '../engine/combat';
import { useGameStore } from '../store/useGameStore';
import type { LaneIndex, RelativeTileCoordinate, RowIndex } from '../types';
import {
  CARD_UNIT_TAG_STYLES,
  CardDescription,
  getMatchingUnitNames,
} from './CardDescription';
import { CombatVfxOverlay } from './CombatVfxOverlay';
import type { PlaybackSpeed } from './playback/types';
import { useCombatPlayback } from './playback/useCombatPlayback';
import { StatusBadge } from './StatusBadge';
import { UnitSprite } from './UnitSprite';

const LANES: readonly LaneIndex[] = [0, 1, 2];
const LANE_LABELS = ['Top (L0)', 'Center (L1)', 'Bottom (L2)'];
const PLAYBACK_SPEEDS: readonly PlaybackSpeed[] = ['1x', '2x', 'INSTANT'];

function HealthBar({ current, max }: { current: number; max: number }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (current / max) * 100)) : 0;
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between font-mono text-[10px] text-stone-300">
        <span>HEALTH</span>
        <span>
          {current}/{max}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded bg-stone-800">
        <div
          className={`h-full transition-all duration-300 ${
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
  const [selectedSourceUnitId, setSelectedSourceUnitId] = useState<
    string | null
  >(null);
  const [selectedDeployUnitId, setSelectedDeployUnitId] = useState<
    string | null
  >(null);
  const [hoveredCardInstanceId, setHoveredCardInstanceId] = useState<
    string | null
  >(null);
  const [hoveredLogIndex, setHoveredLogIndex] = useState<number | null>(null);
  const [hoveredUnit, setHoveredUnit] = useState<{
    side: 'PLAYER' | 'ENEMY';
    instanceId: string;
  } | null>(null);

  const battlefieldRef = useRef<HTMLElement | null>(null);
  const playback = useCombatPlayback();

  useEffect(() => {
    if (combat && combatEventBatchId > 0 && combat.last_events.length > 0) {
      playback.enqueueEvents(combat.last_events, combatEventBatchId);
    }
  }, [combat, combatEventBatchId, playback]);

  if (!combat) {
    return null;
  }

  const isDeployment = combat.phase === 'DEPLOYMENT';
  const inputLocked = playback.isPlaying;
  const encounter = ENCOUNTER_BY_ID.get(combat.encounter_id);

  // Active card for targeting/preview: selected card takes precedence over hovered card
  const activeCardInstanceId = selectedCardInstanceId ?? hoveredCardInstanceId;
  const activeCardInst = activeCardInstanceId
    ? combat.hand.find((c) => c.instance_id === activeCardInstanceId) ?? null
    : null;
  const activeCardDef = activeCardInst
    ? CARD_BY_ID.get(activeCardInst.card_id) ?? null
    : null;

  const selectedCardInst = selectedCardInstanceId
    ? combat.hand.find((c) => c.instance_id === selectedCardInstanceId) ?? null
    : null;
  const selectedCardDef = selectedCardInst
    ? CARD_BY_ID.get(selectedCardInst.card_id) ?? null
    : null;

  // Determine all owning units AND active source unit for the active (selected or hovered) card
  const activeCardOwnerUnits: CombatUnitState[] = activeCardDef
    ? combat.player_units.filter((u) => {
        if (u.current_hull <= 0) {
          return false;
        }
        if (activeCardDef.unit_tag === 'UNIVERSAL') {
          return activeCardDef.targeting === 'ALLY_ALL';
        }
        return doesUnitMatchCard(u, activeCardDef);
      })
    : [];
  const selectedCardOwnerUnits: CombatUnitState[] = selectedCardDef
    ? combat.player_units.filter((u) => {
        if (u.current_hull <= 0) {
          return false;
        }
        return doesUnitMatchCard(u, selectedCardDef);
      })
    : [];
  const activeSourceUnit: CombatUnitState | null =
    (selectedSourceUnitId
      ? activeCardOwnerUnits.find((u) => u.instance_id === selectedSourceUnitId)
      : null) ??
    activeCardOwnerUnits[0] ??
    null;
  const activeCardOwnerIds = new Set(
    activeCardOwnerUnits.map((u) => u.instance_id),
  );
  const activeCardTagStyle = activeCardDef
    ? CARD_UNIT_TAG_STYLES[activeCardDef.unit_tag]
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

  const validEnemyTargets: RelativeTileCoordinate[] =
    isEnemyTargetingActive && activeCardDef?.targeting
      ? getValidEnemyTargets(
          combat,
          activeCardDef.targeting,
          activeSourceUnit ? activeSourceUnit.position.lane : 1,
        )
      : [];

  const isPlayerFlankShot =
    activeCardDef?.targeting === 'DIRECT_SAME_LANE' &&
    resolveDirectSameLaneTarget(
      combat,
      'ENEMY',
      activeSourceUnit ? activeSourceUnit.position.lane : 1,
    ).isFlanking;

  const isMoveMode = selectedCardDef !== null && isMovementCard(selectedCardDef);
  const activeMover: CombatUnitState | null = isMoveMode
    ? combat.player_units.find(
        (u) =>
          u.instance_id === (selectedMoverId ?? activeSourceUnit?.instance_id),
      ) ?? null
    : null;

  const isAllySingleTarget =
    selectedCardDef !== null &&
    !isMoveMode &&
    selectedCardDef.targeting === 'ALLY_ANY';

  const isPlayerTileTarget =
    selectedCardDef !== null && selectedCardDef.targeting === 'TILE_ANY';

  const isMultiUnitSelfSelect =
    selectedCardDef !== null &&
    !isMoveMode &&
    selectedCardDef.targeting === 'SELF' &&
    selectedCardOwnerUnits.length > 1;

  const isMultiUnitAttackSelect =
    selectedCardDef !== null &&
    isSelectedEnemyTargeting &&
    selectedCardOwnerUnits.length > 1;

  const recentLogs = combat.log.slice(-8);
  const hoveredLogMeta =
    hoveredLogIndex !== null && recentLogs[hoveredLogIndex] !== undefined
      ? resolveCombatLogEntryMeta(recentLogs[hoveredLogIndex], combat)
      : null;
  const logHighlightedUnitIds = new Set(
    hoveredLogMeta?.affectedUnits
      .filter((u) => u.alive)
      .map((u) => u.instanceId) ?? [],
  );

  const hoveredUnitLinks = hoveredUnit
    ? getUnitCrossEffects(combat, hoveredUnit.side, hoveredUnit.instanceId)
    : [];
  const crossEffectByInstanceId = new Map<string, UnitCrossEffectLink>();
  for (const link of hoveredUnitLinks) {
    crossEffectByInstanceId.set(link.targetInstanceId, link);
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
      setSelectedSourceUnitId(null);
      return;
    }

    // Immediate play for non-movement SELF (single owner) / ALLY_ALL / STATUS cards.
    // If a SELF card can be applied to 2+ alive player units, enter unit selection mode instead.
    const eligibleOwners = combat.player_units.filter(
      (u) => u.current_hull > 0 && doesUnitMatchCard(u, cardDef),
    );
    const needsMultiUnitSelfPick =
      cardDef.targeting === 'SELF' && eligibleOwners.length > 1;

    if (
      !isMovementCard(cardDef) &&
      !needsMultiUnitSelfPick &&
      (cardDef.targeting === 'SELF' ||
        cardDef.targeting === 'ALLY_ALL' ||
        cardDef.targeting === null)
    ) {
      selectCard(cardInstanceId);
      playSelectedCard();
      setSelectedMoverId(null);
      setSelectedSourceUnitId(null);
      setHoveredCardInstanceId(null);
      return;
    }

    selectCard(cardInstanceId);
    setSelectedMoverId(null);
    setSelectedSourceUnitId(null);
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
    setSelectedSourceUnitId(null);
    setHoveredCardInstanceId(null);
  }

  function handlePlayerTileClick(lane: LaneIndex, row: RowIndex) {
    if (!combat || inputLocked) {
      return;
    }
    const occupant = getPlayerUnitAt(combat, lane, row);

    // Pre-battle DEPLOYMENT phase: click a unit to pick it up, then click any tile to move or swap freely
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

    if (isMultiUnitSelfSelect && occupant) {
      const isEligible = selectedCardOwnerUnits.some(
        (u) => u.instance_id === occupant.instance_id,
      );
      if (isEligible) {
        playSelectedCard({
          sourceUnitId: occupant.instance_id,
        });
        setSelectedSourceUnitId(null);
        setHoveredCardInstanceId(null);
      }
      return;
    }

    if (isMultiUnitAttackSelect && occupant) {
      const isEligible = selectedCardOwnerUnits.some(
        (u) => u.instance_id === occupant.instance_id,
      );
      if (isEligible) {
        soundManager.play('ui_click');
        setSelectedSourceUnitId(occupant.instance_id);
      }
      return;
    }

    if (isPlayerTileTarget) {
      playSelectedCard({
        sourceUnitId: activeSourceUnit?.instance_id,
        targetTile: { lane, row },
      });
      setHoveredCardInstanceId(null);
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
      const allowsSwap = selectedCardDef.effects.some((e) => e.type === 'SWAP');
      const canReach =
        occupant && allowsSwap
          ? isAdjacentIncludingDiagonal(activeMover.position, { lane, row })
          : !occupant && isOrthogonallyAdjacent(activeMover.position, { lane, row });
      if (canReach) {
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
    const flankBonus =
      combat && intent.isFlanking ? getRigidDoctrineFlankDamageBonus(combat) : 0;
    if (intent.action.damage) {
      parts.push(
        `⚔ ${intent.action.damage + flankBonus} dmg${flankBonus > 0 ? ` (+${flankBonus})` : ''}`,
      );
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
    <main className="mx-auto max-w-7xl px-4 py-4 space-y-3">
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
            {combat.next_artillery_discount && (
              <span
                data-testid="spotter-discount-badge"
                className="ml-2 rounded border border-orange-600/70 bg-orange-950/60 px-1.5 py-0.5 text-[10px] font-bold text-orange-200"
              >
                SPOTTER: Next Artillery -{combat.next_artillery_discount.cp} CP /
                -{combat.next_artillery_discount.ammo} Ammo
              </span>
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
                  playback.setSpeed(spd);
                }}
                className={`rounded px-1.5 py-0.5 transition cursor-pointer ${
                  playback.speed === spd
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
              : 'Inspect enemy intents on the right, then click any caravan unit and any Player tile to adjust your formation freely before Turn 1.'}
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
            {isMultiUnitSelfSelect
              ? 'Click which eligible Player unit should use this card.'
              : isMultiUnitAttackSelect
                ? `Firing from ${UNIT_BY_ID.get(activeSourceUnit?.unit_id ?? '')?.name ?? 'unit'} (click another highlighted Player unit to switch firer), then click a highlighted Enemy tile.`
                : isSelectedEnemyTargeting
                  ? 'Click a highlighted Enemy tile to fire.'
                  : isPlayerTileTarget
                    ? 'Click any Player tile to deploy SMOKE.'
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
              setSelectedSourceUnitId(null);
            }}
            className="rounded border border-amber-700 px-2 py-0.5 text-[11px] hover:bg-amber-900/50 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Horizontally Aligned 3-Lane Battlefield (Player Left, Enemy Right) + Non-Interactive SVG VFX Overlay */}
      <section
        ref={battlefieldRef}
        data-testid="horizontal-battlefield"
        className="relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-2.5"
        aria-label="Horizontally Aligned 3x2 Battlefield"
      >
        <CombatVfxOverlay
          containerRef={battlefieldRef}
          activeVfx={playback.activeVfx}
          popups={playback.popups}
        />

        {/* LEFT: Player Grid (ROW_REAR on left, ROW_FRONT facing RIGHT toward Enemy) */}
        <div
          data-testid="player-grid"
          className="panel-metal flex flex-col rounded-lg border border-sky-900/60 p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="stencil-heading text-xs font-bold text-sky-300">
              Player Caravan (Left)
            </h3>
            <span className="font-mono text-[10px] text-stone-400">
              Left: ROW_REAR · Right: ROW_FRONT ►
            </span>
          </div>

          <div className="grid flex-1 grid-rows-3 gap-2">
            {LANES.map((lane) => (
              <div
                key={lane}
                data-testid={`player-lane-${lane}`}
                className="grid grid-cols-2 gap-2"
              >
                {[ROW_REAR, ROW_FRONT].map((row) => {
                  const unit = getPlayerUnitAt(combat, lane, row);
                  const smoked = hasSmokeOnTile(combat, 'PLAYER', lane, row);
                  const def = unit ? UNIT_BY_ID.get(unit.unit_id) : null;
                  const isHit =
                    unit !== null &&
                    playback.hitUnitIds.includes(unit.instance_id);

                  const allowsSwap =
                    selectedCardDef?.effects.some((e) => e.type === 'SWAP') ??
                    false;
                  const canMoveHere =
                    isMoveMode &&
                    activeMover !== null &&
                    (unit
                      ? allowsSwap &&
                        isAdjacentIncludingDiagonal(activeMover.position, {
                          lane,
                          row,
                        })
                      : isOrthogonallyAdjacent(activeMover.position, {
                          lane,
                          row,
                        }));

                  const isDeploySelected =
                    isDeployment &&
                    unit !== null &&
                    unit.instance_id === selectedDeployUnitId;
                  const isDeployTarget =
                    isDeployment &&
                    selectedDeployUnitId !== null &&
                    !isDeploySelected;
                  const isDeployClickable =
                    isDeployment &&
                    (unit !== null || selectedDeployUnitId !== null);

                  const isActiveCardOwner =
                    !isDeployment &&
                    unit !== null &&
                    activeCardOwnerIds.has(unit.instance_id);

                  const isHighlighted =
                    canMoveHere ||
                    isPlayerTileTarget ||
                    (isMultiUnitSelfSelect && isActiveCardOwner) ||
                    (isMultiUnitAttackSelect && isActiveCardOwner) ||
                    (isAllySingleTarget && unit !== null) ||
                    (isMoveMode && !activeMover && unit !== null);

                  const isLogHighlighted =
                    unit !== null && logHighlightedUnitIds.has(unit.instance_id);
                  const crossEffectLink =
                    unit !== null
                      ? crossEffectByInstanceId.get(unit.instance_id) ?? null
                      : null;

                  return (
                    <button
                      key={`${lane}-${row}`}
                      type="button"
                      data-testid={`player-tile-${lane}-${row}`}
                      onMouseEnter={() => {
                        if (unit) {
                          setHoveredUnit({
                            side: 'PLAYER',
                            instanceId: unit.instance_id,
                          });
                        }
                      }}
                      onMouseLeave={() => {
                        if (unit) {
                          setHoveredUnit((prev) =>
                            prev?.instanceId === unit.instance_id ? null : prev,
                          );
                        }
                      }}
                      onClick={() => handlePlayerTileClick(lane, row)}
                      className={`min-h-[118px] rounded-md border p-2 text-left transition ${
                        isLogHighlighted
                          ? 'border-cyan-400 bg-cyan-950/40 ring-2 ring-cyan-400/80'
                          : crossEffectLink
                            ? 'border-teal-400 bg-teal-950/35 ring-2 ring-teal-400/80'
                            : isDeploySelected
                              ? 'border-emerald-400 bg-emerald-950/40 ring-2 ring-emerald-400/80 cursor-pointer'
                              : isDeployTarget
                                ? 'border-emerald-500/70 bg-emerald-950/20 hover:border-emerald-400 hover:bg-emerald-950/40 cursor-pointer'
                                : isDeployClickable
                                  ? 'border-sky-700/80 bg-stone-950/80 hover:border-emerald-400 cursor-pointer'
                                  : isHighlighted
                                    ? 'border-amber-400 bg-amber-950/30 ring-1 ring-amber-400/60 cursor-pointer'
                                    : isActiveCardOwner
                                      ? 'border-amber-300 bg-amber-950/35 ring-2 ring-amber-300/90 shadow-[0_0_16px_rgba(251,191,36,0.28)]'
                                      : row === ROW_FRONT
                                        ? 'border-sky-900/70 bg-stone-950/80'
                                        : 'border-stone-800 bg-stone-950/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 font-mono text-[10px] text-stone-500">
                        <span>
                          {LANE_LABELS[lane]} ·{' '}
                          {row === ROW_FRONT ? 'FRONT ►' : 'REAR'}
                        </span>
                        <div className="flex items-center gap-1">
                          {isMultiUnitSelfSelect && isActiveCardOwner ? (
                            <span
                              data-testid="select-source-unit-badge"
                              className="rounded bg-amber-400 px-1 font-bold text-stone-950"
                            >
                              SELECT UNIT
                            </span>
                          ) : isMultiUnitAttackSelect && isActiveCardOwner ? (
                            <span
                              data-testid="select-source-unit-badge"
                              className={`rounded px-1 font-bold ${
                                unit?.instance_id === activeSourceUnit?.instance_id
                                  ? 'bg-emerald-400 text-stone-950'
                                  : 'bg-amber-400 text-stone-950'
                              }`}
                            >
                              {unit?.instance_id === activeSourceUnit?.instance_id
                                ? 'ACTIVE FIRER'
                                : 'SWITCH FIRER'}
                            </span>
                          ) : (
                            isActiveCardOwner &&
                            activeCardTagStyle && (
                              <span
                                data-testid="card-owner-badge"
                                className="rounded bg-amber-400 px-1 font-bold text-stone-950"
                              >
                                {activeCardTagStyle.icon} CARD UNIT
                              </span>
                            )
                          )}
                          {isLogHighlighted && (
                            <span
                              data-testid="log-highlight-badge"
                              className="rounded bg-cyan-400 px-1 font-bold text-stone-950"
                            >
                              LOG
                            </span>
                          )}
                          {crossEffectLink && (
                            <span
                              data-testid="aura-highlight-badge"
                              className="rounded bg-teal-400 px-1 font-bold text-stone-950"
                            >
                              {crossEffectLink.label}
                            </span>
                          )}
                          {smoked && <StatusBadge statusId="SMOKE" />}
                        </div>
                      </div>

                      {unit && def ? (
                        <motion.div
                          layoutId={unit.instance_id}
                          animate={
                            isHit
                              ? {
                                  x: [0, -6, 6, -4, 4, 0],
                                  backgroundColor: [
                                    'rgba(239,68,68,0.35)',
                                    'rgba(0,0,0,0)',
                                  ],
                                }
                              : { x: 0 }
                          }
                          transition={{
                            layout: {
                              type: 'spring',
                              stiffness: 420,
                              damping: 32,
                            },
                            duration: 0.28,
                          }}
                          className="mt-1 space-y-1 rounded"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <div className="text-xs font-bold text-stone-100">
                              {def.name}
                            </div>
                            <UnitSprite id={unit.unit_id} side="PLAYER" />
                          </div>
                          <HealthBar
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
                        </motion.div>
                      ) : (
                        <div className="mt-6 text-center font-mono text-[11px] text-stone-600">
                          {isDeployTarget ? 'Click to Place Here' : 'Empty Tile'}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* CENTER: Vertically Aligned 3-Lane Engagement Divider + Massed Fire Counters */}
        <div
          data-testid="engagement-divider"
          className="flex flex-col py-3 space-y-2"
        >
          <div className="text-center font-mono text-[10px] font-bold uppercase tracking-wider text-stone-500">
            Lanes
          </div>
          <div className="grid flex-1 grid-rows-3 gap-2">
            {LANES.map((lane) => {
              const count = combat.lane_fire_count[lane];
              const bonus = count >= 1 ? count * 2 : 0;
              return (
                <div
                  key={lane}
                  data-testid={`engagement-lane-${lane}`}
                  className={`flex min-w-[78px] flex-col items-center justify-center gap-1 rounded border px-2 py-2 text-center font-mono text-[10px] ${
                    count >= 1
                      ? 'border-amber-500/70 bg-amber-950/40 text-amber-200'
                      : 'border-stone-800 bg-stone-900/70 text-stone-400'
                  }`}
                >
                  <span className="font-bold">◄ L{lane} ►</span>
                  <span>
                    MF: <strong>{count}</strong>
                  </span>
                  {bonus > 0 && (
                    <span className="rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300">
                      Next +{bonus}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT: Enemy Grid (ROW_FRONT facing LEFT toward Player, ROW_REAR on right) */}
        <div
          data-testid="enemy-grid"
          className="panel-metal flex flex-col rounded-lg border border-rose-900/60 p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="stencil-heading text-xs font-bold text-rose-300">
              Hostile Formation (Right)
            </h3>
            <span className="font-mono text-[10px] text-stone-400">
              Left: ROW_FRONT ◄ · Right: ROW_REAR
            </span>
          </div>

          <div className="grid flex-1 grid-rows-3 gap-2">
            {LANES.map((lane) => (
              <div
                key={lane}
                data-testid={`enemy-lane-${lane}`}
                className="grid grid-cols-2 gap-2"
              >
                {[ROW_FRONT, ROW_REAR].map((row) => {
                  const enemy = getEnemyUnitAt(combat, lane, row);
                  const def = enemy ? ENEMY_BY_ID.get(enemy.enemy_id) : null;
                  const isTargetable = validEnemyTargets.some(
                    (t) => t.lane === lane && t.row === row,
                  );
                  const isHit =
                    enemy !== null &&
                    playback.hitUnitIds.includes(enemy.instance_id);
                  const previewDmg =
                    isTargetable && activeCardInstanceId
                      ? predictCardTargetDamage(
                          combat,
                          activeCardInstanceId,
                          { lane, row },
                          activeSourceUnit?.instance_id,
                        )
                      : null;
                  const tooltipAlign = row === ROW_REAR ? 'right' : 'left';
                  const isLogHighlighted =
                    enemy !== null && logHighlightedUnitIds.has(enemy.instance_id);
                  const crossEffectLink =
                    enemy !== null
                      ? crossEffectByInstanceId.get(enemy.instance_id) ?? null
                      : null;

                  return (
                    <div
                      key={`${lane}-${row}`}
                      className="flex"
                      onMouseEnter={() => {
                        if (enemy) {
                          setHoveredUnit({
                            side: 'ENEMY',
                            instanceId: enemy.instance_id,
                          });
                        }
                      }}
                      onMouseLeave={() => {
                        if (enemy) {
                          setHoveredUnit((prev) =>
                            prev?.instanceId === enemy.instance_id ? null : prev,
                          );
                        }
                      }}
                    >
                      <button
                        type="button"
                        data-testid={`enemy-tile-${lane}-${row}`}
                        disabled={
                          !isTargetable || !isSelectedEnemyTargeting || inputLocked
                        }
                        onClick={() => handleEnemyTileClick(lane, row)}
                        className={`min-h-[118px] w-full rounded-md border p-2 text-left transition ${
                        isLogHighlighted
                          ? 'border-cyan-400 bg-cyan-950/40 ring-2 ring-cyan-400/80'
                          : crossEffectLink
                            ? 'border-teal-400 bg-teal-950/35 ring-2 ring-teal-400/80'
                            : isTargetable
                              ? 'border-amber-400 bg-rose-950/50 ring-2 ring-amber-400/70 hover:bg-rose-900/50 cursor-pointer'
                              : row === ROW_FRONT
                                ? 'border-rose-900/70 bg-stone-950/80'
                                : 'border-stone-800 bg-stone-950/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 font-mono text-[10px] text-stone-500">
                        <span>
                          {row === ROW_FRONT ? '◄ FRONT' : 'REAR'} ·{' '}
                          {LANE_LABELS[lane]}
                        </span>
                        <div className="flex items-center gap-1">
                          {isLogHighlighted && (
                            <span
                              data-testid="log-highlight-badge"
                              className="rounded bg-cyan-400 px-1 font-bold text-stone-950"
                            >
                              LOG
                            </span>
                          )}
                          {crossEffectLink && (
                            <span
                              data-testid="aura-highlight-badge"
                              className="rounded bg-teal-400 px-1 font-bold text-stone-950"
                            >
                              {crossEffectLink.label}
                            </span>
                          )}
                          {isTargetable && (
                            <span
                              data-testid={`target-preview-${lane}-${row}`}
                              className="rounded bg-amber-500 px-1 font-bold text-stone-950"
                            >
                              {isPlayerFlankShot ? 'FLANK' : 'TARGET'}
                              {previewDmg ? ` ~${previewDmg.totalDamage}` : ''}
                            </span>
                          )}
                        </div>
                      </div>

                      {enemy && def ? (
                        <motion.div
                          layoutId={enemy.instance_id}
                          animate={
                            isHit
                              ? {
                                  x: [0, -6, 6, -4, 4, 0],
                                  backgroundColor: [
                                    'rgba(244,63,94,0.35)',
                                    'rgba(0,0,0,0)',
                                  ],
                                }
                              : { x: 0 }
                          }
                          transition={{ duration: 0.28 }}
                          className="mt-1 space-y-1 rounded"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <UnitSprite id={enemy.enemy_id} side="ENEMY" />
                            <div className="text-right text-xs font-bold text-rose-100">
                              {def.name}
                            </div>
                          </div>
                          <HealthBar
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
                                tooltipAlign={tooltipAlign}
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
                                  tooltipAlign={tooltipAlign}
                                />
                              ))}
                            </div>
                          )}
                        </motion.div>
                      ) : (
                        <div className="mt-6 text-center font-mono text-[11px] text-stone-600">
                          Empty Tile
                        </div>
                      )}
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Hand of Cards */}
      <section className="panel-metal rounded-lg border border-stone-800 p-3 space-y-2">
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
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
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
                const tagStyle = CARD_UNIT_TAG_STYLES[def.unit_tag];
                const matchingUnits = getMatchingUnitNames(
                  def.unit_tag,
                  combat.player_units,
                  def.unit_id,
                );
                const effectiveAmmo =
                  validation.effectiveResourceCost?.ammo ??
                  def.resource_cost.ammo ??
                  0;

                return (
                  <div
                    key={cardInst.instance_id}
                    className="flex"
                    onMouseEnter={() => {
                      setHoveredCardInstanceId(cardInst.instance_id);
                      if (!disabled) {
                        soundManager.play('card_hover');
                      }
                    }}
                    onMouseLeave={() => {
                      setHoveredCardInstanceId((prev) =>
                        prev === cardInst.instance_id ? null : prev,
                      );
                    }}
                  >
                    <motion.button
                      layout
                      initial={{ opacity: 0, y: 18, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -16, scale: 0.92 }}
                      whileHover={disabled ? undefined : { y: -4 }}
                      transition={{ duration: 0.18 }}
                      type="button"
                      data-testid={`hand-card-${def.id}`}
                      disabled={disabled}
                      onClick={() => handleCardClick(cardInst.instance_id)}
                      className={`flex w-full flex-col justify-between rounded-lg border p-2.5 text-left transition ${tagStyle.accentBorderClass} ${
                      isSelected
                        ? 'border-amber-400 bg-amber-950/40 ring-2 ring-amber-400/70'
                        : !disabled
                          ? 'border-stone-700 bg-stone-950 hover:border-amber-500 cursor-pointer'
                          : 'border-stone-800 bg-stone-950/40 opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <div className="space-y-1.5">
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
                        <span
                          className={`rounded px-1.5 py-0.5 font-bold ${tagStyle.badgeClass}`}
                        >
                          {tagStyle.icon} {tagStyle.label}
                        </span>
                        {effectiveAmmo > 0 && (
                          <span className="rounded bg-sky-950 px-1 py-0.5 text-sky-300">
                            {effectiveAmmo} Ammo
                          </span>
                        )}
                        {def.resource_cost.fuel && (
                          <span className="rounded bg-orange-950 px-1 py-0.5 text-orange-300">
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
                    </div>

                    <div className="mt-2 border-t border-stone-800 pt-1 font-mono text-[10px] text-stone-500">
                      {def.targeting ?? 'UNPLAYABLE'}
                    </div>
                    </motion.button>
                  </div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </section>

      {/* Compact Combat Log with Interactive Hover Tooltips */}
      <section
        data-testid="combat-log-section"
        className="relative rounded-lg border border-stone-800 bg-stone-950 p-3"
      >
        {hoveredLogMeta && (
          <div
            role="tooltip"
            data-testid="combat-log-tooltip"
            className="pointer-events-none absolute bottom-full left-3 z-50 mb-2 w-full max-w-lg rounded-md border border-cyan-500/70 bg-stone-950/95 p-2.5 text-xs text-stone-200 shadow-2xl"
          >
            <div className="font-mono text-[11px] font-bold text-cyan-300">
              {hoveredLogMeta.entry}
            </div>
            {hoveredLogMeta.cardName && hoveredLogMeta.cardDescription && (
              <div className="mt-1 rounded border border-amber-800/60 bg-amber-950/30 px-2 py-1 text-[11px] text-amber-200">
                <strong>{hoveredLogMeta.cardName}:</strong>{' '}
                {hoveredLogMeta.cardDescription}
              </div>
            )}
            {hoveredLogMeta.affectedUnits.length > 0 ? (
              <div className="mt-1.5 space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-wider text-stone-400">
                  Affected Unit{hoveredLogMeta.affectedUnits.length > 1 ? 's' : ''}
                </div>
                {hoveredLogMeta.affectedUnits.map((u) => (
                  <div
                    key={u.instanceId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-stone-800 bg-stone-900/80 px-2 py-1 font-mono text-[10px]"
                  >
                    <span
                      className={
                        u.side === 'PLAYER'
                          ? 'font-bold text-sky-300'
                          : 'font-bold text-rose-300'
                      }
                    >
                      {u.name} (L{u.coord.lane} ·{' '}
                      {u.coord.row === ROW_FRONT ? 'FRONT' : 'REAR'})
                    </span>
                    <span className="text-stone-300">
                      {u.alive
                        ? `HEALTH ${u.currentHull}/${u.maxHull} · ARM ${u.armor}${u.shield > 0 ? ` · SHD ${u.shield}` : ''}`
                        : 'DESTROYED'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-1 font-mono text-[10px] text-stone-400">
                Battlefield event (no specific unit tile targeted).
              </div>
            )}
            {hoveredLogMeta.mentionedStatuses.length > 0 && (
              <div className="mt-1.5 space-y-1 border-t border-stone-800 pt-1.5">
                {hoveredLogMeta.mentionedStatuses.map((statusId) => {
                  const def = STATUS_EFFECT_REGISTRY[statusId];
                  return (
                    <div key={statusId} className="text-[11px] text-stone-300">
                      <strong className="text-amber-300">{def.name}:</strong>{' '}
                      {def.description}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="mb-1 flex items-center justify-between">
          <h4 className="font-mono text-[11px] uppercase text-stone-400">
            Combat Log
          </h4>
          <span className="font-mono text-[10px] text-stone-500">
            Hover entry to inspect &amp; highlight unit
          </span>
        </div>
        <div className="max-h-24 overflow-y-auto space-y-0.5 font-mono text-[11px] text-stone-400">
          {recentLogs.map((entry, idx) => (
            <div
              key={idx}
              data-testid={`combat-log-entry-${idx}`}
              onMouseEnter={() => setHoveredLogIndex(idx)}
              onMouseLeave={() =>
                setHoveredLogIndex((prev) => (prev === idx ? null : prev))
              }
              className="cursor-help rounded px-1.5 py-0.5 transition hover:bg-stone-900 hover:text-cyan-200"
            >
              {entry}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
