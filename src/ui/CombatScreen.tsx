import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { soundManager } from '../audio/soundManager';
import { CARD_BY_ID, ENCOUNTER_BY_ID, ENEMY_BY_ID, UNIT_BY_ID } from '../data';
import {
  canPlayCard,
  doesUnitMatchCard,
  getBattleEscalationBonus,
  getEffectiveCardDef,
  getEffectiveEnemyArmor,
  getEffectiveUnitArmor,
  getEnemyIntentDamagePreview,
  getEnemyUnitAt,
  getPlayerUnitAt,
  getUnitCrossEffects,
  getValidEnemyTargets,
  hasSmokeOnTile,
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
import { getCombatBackgroundPath } from './assets';
import {
  CARD_UNIT_TAG_STYLES,
  CardDescription,
  getMatchingUnitNames,
} from './CardDescription';
import { CombatUnitInspector } from './CombatUnitInspector';
import { CombatVfxOverlay } from './CombatVfxOverlay';
import {
  formatCombatLogEntry,
  formatCombatPhase,
  formatValidationReason,
} from './formatters';
import {
  ArmorPlateIcon,
  CargoIcon,
  DeckStackIcon,
  IntentArtilleryIcon,
  IntentAttackIcon,
  IntentFlankIcon,
  ShieldIcon,
} from './icons/DieselIcons';
import type { PlaybackSpeed } from './playback/types';
import { useCombatPlayback } from './playback/useCombatPlayback';
import {
  STATUS_VISUAL_STYLES,
  StatusBadge,
  UnitStatusOverlay,
} from './StatusBadge';
import { TacticalCard } from './TacticalCard';
import type { TargetingPreviewState } from './TargetingArrow';
import { UnitSprite } from './UnitSprite';
import { useMobileLayout } from './useMobileLayout';

const LANES: readonly LaneIndex[] = [0, 1, 2];
const PLAYBACK_SPEEDS: readonly PlaybackSpeed[] = ['1x', '2x', 'INSTANT'];

interface ResolvedHitTile {
  side: 'PLAYER' | 'ENEMY';
  lane: LaneIndex;
  row: RowIndex;
}

function resolveTileAtPoint(
  clientX: number,
  clientY: number,
): ResolvedHitTile | null {
  if (typeof document === 'undefined' || !document.elementsFromPoint) {
    return null;
  }
  const elements = document.elementsFromPoint(clientX, clientY);
  for (const el of elements) {
    const tileEl = el.closest<HTMLElement>(
      '[data-testid^="player-tile-"], [data-testid^="enemy-tile-"]',
    );
    const testId = tileEl?.getAttribute('data-testid');
    if (!testId) {
      continue;
    }
    const isPlayer = testId.startsWith('player-tile-');
    const rest = isPlayer
      ? testId.slice('player-tile-'.length)
      : testId.slice('enemy-tile-'.length);
    const [laneStr, rowStr] = rest.split('-');
    const laneNum = Number(laneStr);
    const rowNum = Number(rowStr);
    if (
      (laneNum === 0 || laneNum === 1 || laneNum === 2) &&
      (rowNum === 0 || rowNum === 1)
    ) {
      return {
        side: isPlayer ? 'PLAYER' : 'ENEMY',
        lane: laneNum,
        row: rowNum,
      };
    }
  }
  return null;
}

function isAdjacentIncludingDiagonal(
  a: RelativeTileCoordinate,
  b: RelativeTileCoordinate,
): boolean {
  const dLane = Math.abs(a.lane - b.lane);
  const dRow = Math.abs(a.row - b.row);
  return (dLane > 0 || dRow > 0) && dLane <= 1 && dRow <= 1;
}

function DieselHealthBar({
  current,
  max,
  shield,
  side,
  previewDamage = 0,
  compact = false,
}: {
  current: number;
  max: number;
  shield: number;
  side: 'PLAYER' | 'ENEMY';
  previewDamage?: number;
  compact?: boolean;
}) {
  const safeMax = Math.max(1, max);
  const safeCurrent = Math.max(0, current);
  const safeShield = Math.max(0, shield);
  const totalCapacity = Math.max(safeMax, safeCurrent + safeShield);

  const hullPct = (safeCurrent / totalCapacity) * 100;
  const shieldPct = (safeShield / totalCapacity) * 100;
  const effectiveFill = safeCurrent + safeShield;
  const clampedPreview = Math.max(0, Math.min(effectiveFill, previewDamage));
  const previewPct = (clampedPreview / totalCapacity) * 100;
  const previewLeftPct = ((effectiveFill - clampedPreview) / totalCapacity) * 100;
  const hullRatio = safeCurrent / safeMax;

  return (
    <div
      data-testid="diesel-health-bar"
      className={`relative w-full overflow-hidden rounded-sm border border-[#1a1410] bg-[#1e1713] shadow-[0_2px_4px_rgba(0,0,0,0.65)] ${
        compact ? 'h-3' : 'h-4'
      }`}
    >
      {/* Hull Fill (Left to Right) — GPU-composited scaleX avoids layout/paint per frame */}
      <div
        className={`absolute inset-y-0 left-0 w-full origin-left transition-transform duration-300 ${
          side === 'ENEMY'
            ? 'bg-gradient-to-b from-[#d9413b] to-[#8a1e1a]'
            : hullRatio < 0.45
              ? 'bg-gradient-to-b from-[#e05638] to-[#9b2416]'
              : 'bg-gradient-to-b from-[#cf3a33] to-[#8c1d18]'
        }`}
        style={{ transform: `scaleX(${Math.max(0, Math.min(1, hullPct / 100))})` }}
      />
      {/* Shield Segment (Always on the RIGHT side of the health fill) */}
      {shieldPct > 0 && (
        <div
          data-testid="health-bar-shield-segment"
          className="pointer-events-none absolute inset-y-0 border-l border-sky-200 bg-gradient-to-b from-sky-300 via-sky-500 to-sky-700"
          style={{ left: `${hullPct}%`, width: `${shieldPct}%` }}
        />
      )}
      {/* Incoming Damage Preview Segment (Anchored to the RIGHT end of current HP/Shield) */}
      {previewPct > 0 && (
        <div
          data-testid="health-bar-damage-preview"
          className="pointer-events-none absolute inset-y-0 border-l border-amber-100 bg-amber-300/70 animate-pulse"
          style={{ left: `${previewLeftPct}%`, width: `${previewPct}%` }}
        />
      )}
      <div
        className={`pointer-events-none absolute inset-0 flex items-center justify-center font-mono font-black text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] ${
          compact ? 'text-[8.5px]' : 'text-[10px]'
        }`}
      >
        {current}/{max}
        {shield > 0 ? ` (+${shield})` : ''}
      </div>
    </div>
  );
}

function TargetCornerBrackets({ active }: { active: boolean }) {
  if (!active) {
    return null;
  }
  return (
    <div
      data-testid="target-corner-brackets"
      className="pointer-events-none absolute -inset-1 z-20"
      aria-hidden="true"
    >
      <span className="absolute left-0 top-0 h-4 w-4 border-l-[3px] border-t-[3px] border-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
      <span className="absolute right-0 top-0 h-4 w-4 border-r-[3px] border-t-[3px] border-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
      <span className="absolute bottom-0 left-0 h-4 w-4 border-b-[3px] border-l-[3px] border-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
      <span className="absolute bottom-0 right-0 h-4 w-4 border-b-[3px] border-r-[3px] border-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
    </div>
  );
}

const CRAYON_TILE_VARIANTS: readonly {
  main: string;
  sketch: string;
}[] = [
  {
    main: 'M4 8 C74 3.5, 168 9.2, 246 4.8 C278 3.6, 302 6.8, 316 5.5 M313 4 C317.5 38, 312.5 92, 315.8 135 M317 132.5 C242 136.8, 152 131.2, 74 135.4 C38 136.8, 16 133.2, 3.5 134.5 M6.8 136 C3.2 98, 8.2 46, 5.2 5',
    sketch: 'M10 6.2 C96 8.4, 210 3.2, 309 7.8 M315.5 14 C312 52, 316.5 98, 313 128 M308 134.2 C226 130.8, 118 136.5, 11 132.4 M4.6 126 C8.4 84, 3.6 42, 7.6 12',
  },
  {
    main: 'M3.5 6.2 C86 9.4, 174 3.8, 258 7.6 C286 8.6, 304 5.2, 316.5 7.2 M314.5 5.2 C311.8 46, 316.8 94, 313.2 136 M316.2 134.2 C232 130.6, 146 136.4, 62 132.6 C32 131.5, 14 135.2, 4 133.2 M5.4 135.5 C8.6 92, 3.8 48, 7.2 4.5',
    sketch: 'M12 8.2 C104 4.2, 218 8.8, 308 5.4 M312.8 16 C316.4 58, 312.2 102, 315.4 126 M306 132.2 C214 136.2, 112 131.2, 12 134.6 M7.2 124 C3.8 82, 8.2 38, 5.2 14',
  },
  {
    main: 'M5 7.4 C68 4.2, 154 8.6, 236 4.4 C274 3.2, 298 7.4, 315.5 6.2 M313.8 4.5 C316.6 42, 311.8 88, 315.2 135.2 M316.5 133.4 C248 136.2, 162 131.8, 84 135.8 C42 137, 18 132.6, 4.2 134.8 M6.2 135.2 C3.8 96, 7.8 44, 4.8 6',
    sketch: 'M14 5.6 C98 9, 206 4.4, 306 8.2 M315.2 18 C312.4 60, 316.2 104, 313.6 128 M304 134.8 C222 131.4, 122 135.8, 14 132.8 M4.8 122 C8.2 80, 4.2 40, 7.4 15',
  },
  {
    main: 'M4.2 5.8 C92 8.8, 182 4.2, 264 7.2 C290 8.2, 306 4.8, 316 6.8 M314.2 4.8 C312.2 44, 317 92, 313.6 135.5 M315.8 134.6 C236 131.2, 142 136.2, 58 132.8 C28 131.8, 12 135.4, 3.8 133.6 M5.8 135.8 C8.4 94, 4 46, 6.8 4.8',
    sketch: 'M11 8.4 C108 4.6, 214 8.4, 307 5.8 M313.2 15 C316 56, 312.6 100, 315.2 127 M307 132.6 C218 136, 108 131.6, 13 134.4 M7.4 125 C4 84, 7.8 36, 5.4 13',
  },
];

function CrayonTileFrame({
  isFront,
  seed,
}: {
  isFront: boolean;
  seed: number;
}) {
  const variant =
    CRAYON_TILE_VARIANTS[Math.abs(seed) % CRAYON_TILE_VARIANTS.length] ??
    CRAYON_TILE_VARIANTS[0]!;
  return (
    <svg
      viewBox="0 0 320 140"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="rth-crayon-svg pointer-events-none absolute -inset-[3px] z-[5] h-[calc(100%+6px)] w-[calc(100%+6px)] overflow-visible"
      style={{ filter: 'url(#rth-crayon-stroke)' }}
    >
      {/* Subtle offset charcoal/sepia dry-crayon shadow stroke (not a uniform casing) */}
      <path
        d={variant.sketch}
        fill="none"
        stroke={isFront ? 'rgba(68, 36, 14, 0.58)' : 'rgba(72, 40, 18, 0.44)'}
        strokeWidth={isFront ? '5.2' : '4.5'}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {/* Primary thick crumbly cream-white wax-crayon stroke */}
      <path
        d={variant.main}
        fill="none"
        stroke={isFront ? 'rgba(255, 251, 238, 0.98)' : 'rgba(255, 248, 232, 0.9)'}
        strokeWidth={isFront ? '5.6' : '4.8'}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {/* Secondary dry-wax overlapping hand-sketched pass */}
      <path
        d={variant.sketch}
        fill="none"
        stroke={isFront ? 'rgba(255, 245, 218, 0.85)' : 'rgba(255, 242, 212, 0.68)'}
        strokeWidth="3.2"
        strokeDasharray="34 5 52 6 24 5"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function CombatScreen() {
  const sector = useGameStore((s) => s.run.sector);
  const combat = useGameStore((s) => s.combat);
  const combatEventBatchId = useGameStore((s) => s.combatEventBatchId);
  const selectedCardInstanceId = useGameStore((s) => s.selectedCardInstanceId);
  const selectCard = useGameStore((s) => s.selectCard);
  const playSelectedCard = useGameStore((s) => s.playSelectedCard);
  const endCombatTurn = useGameStore((s) => s.endCombatTurn);
  const finalizeCombatOutcome = useGameStore((s) => s.finalizeCombatOutcome);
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
  const [logExpanded, setLogExpanded] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);
  const [hoveredUnit, setHoveredUnit] = useState<{
    side: 'PLAYER' | 'ENEMY';
    instanceId: string;
  } | null>(null);
  const [openPile, setOpenPile] = useState<'DRAW' | 'DISCARD' | null>(null);
  const [draggingCardInstanceId, setDraggingCardInstanceId] = useState<
    string | null
  >(null);
  const [dragOverTileKey, setDragOverTileKey] = useState<string | null>(null);
  const [hoveredEnemyTile, setHoveredEnemyTile] =
    useState<RelativeTileCoordinate | null>(null);
  const [hoveredPlayerTile, setHoveredPlayerTile] =
    useState<RelativeTileCoordinate | null>(null);
  const [pendingDiscardCardId, setPendingDiscardCardId] = useState<
    string | null
  >(null);
  const [inspectedUnit, setInspectedUnit] = useState<{
    side: 'PLAYER' | 'ENEMY';
    instanceId: string;
  } | null>(null);
  const [selectedLogIndex, setSelectedLogIndex] = useState<number | null>(null);
  const [disabledToast, setDisabledToast] = useState<string | null>(null);
  const [touchDrag, setTouchDrag] = useState<{
    cardInstanceId: string;
    cardName: string;
    cpLabel: string;
    clientX: number;
    clientY: number;
    overActivateZone: boolean;
  } | null>(null);
  const deployTouchRef = useRef<{
    unitId: string;
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  const mobile = useMobileLayout();
  const battlefieldRef = useRef<HTMLElement | null>(null);
  const playback = useCombatPlayback();

  useEffect(() => {
    setLogExpanded(false);
    setSelectedLogIndex(null);
    setPendingDiscardCardId(null);
    setInspectedUnit(null);
    setTouchDrag(null);
  }, [combat?.turn, combat?.phase]);

  // Clear sticky hover/targeting state whenever a card is deselected (fixes stuck aiming chevrons on touch)
  useEffect(() => {
    if (selectedCardInstanceId === null) {
      setHoveredCardInstanceId(null);
      setHoveredEnemyTile(null);
      setHoveredPlayerTile(null);
    }
  }, [selectedCardInstanceId]);

  // Auto-clear disabled card toast after 2.4s
  useEffect(() => {
    if (!disabledToast) {
      return;
    }
    const timer = window.setTimeout(() => setDisabledToast(null), 2400);
    return () => window.clearTimeout(timer);
  }, [disabledToast]);

  // Handle Android hardware Back button for combat overlays
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleBack = (evt: Event) => {
      if (openPile !== null) {
        evt.preventDefault();
        setOpenPile(null);
      } else if (pendingDiscardCardId !== null) {
        evt.preventDefault();
        setPendingDiscardCardId(null);
      } else if (inspectedUnit !== null) {
        evt.preventDefault();
        setInspectedUnit(null);
      } else if (logExpanded) {
        evt.preventDefault();
        setLogExpanded(false);
      }
    };
    window.addEventListener('rth:back-button', handleBack);
    return () => window.removeEventListener('rth:back-button', handleBack);
  }, [openPile, pendingDiscardCardId, inspectedUnit, logExpanded]);

  useEffect(() => {
    if (combat && combatEventBatchId > 0 && combat.last_events.length > 0) {
      playback.enqueueEvents(combat.last_events, combatEventBatchId);
    }
  }, [combat, combatEventBatchId, playback]);

  const isCombatEnded =
    combat !== null &&
    (combat.phase === 'VICTORY_ELIMINATION' ||
      combat.phase === 'VICTORY_ESCAPED' ||
      combat.phase === 'DEFEAT');

  // Hold the battlefield briefly after final-turn VFX complete so players can see unit Health/statuses and self-destructs
  useEffect(() => {
    if (!isCombatEnded || playback.isPlaying) {
      return;
    }
    const delayMs =
      playback.speed === 'INSTANT'
        ? 600
        : playback.speed === '2x'
          ? 900
          : 1400;
    const timer = window.setTimeout(() => {
      finalizeCombatOutcome();
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [isCombatEnded, playback.isPlaying, playback.speed, finalizeCombatOutcome]);

  // Switch combat/boss music cleanly when encounter opens
  useEffect(() => {
    if (!combat) {
      return;
    }
    const enc = ENCOUNTER_BY_ID.get(combat.encounter_id);
    const isBoss =
      combat.escape_target === null || enc?.node_type === 'NODE_BOSS';
    soundManager.playMusic(isBoss ? 'boss' : 'combat');
  }, [combat?.encounter_id, combat?.escape_target]);

  if (!combat) {
    return null;
  }

  const isDeployment = combat.phase === 'DEPLOYMENT';
  const inputLocked = playback.isPlaying || isCombatEnded;
  const encounter = ENCOUNTER_BY_ID.get(combat.encounter_id);
  const isBossCombat =
    combat.escape_target === null || encounter?.node_type === 'NODE_BOSS';
  const bgPath = getCombatBackgroundPath(
    sector,
    combat.encounter_id,
    isBossCombat,
  );

  const activeCardInstanceId = selectedCardInstanceId ?? hoveredCardInstanceId;
  const activeCardInst = activeCardInstanceId
    ? combat.hand.find((c) => c.instance_id === activeCardInstanceId) ?? null
    : null;
  const activeCardBaseDef = activeCardInst
    ? CARD_BY_ID.get(activeCardInst.card_id) ?? null
    : null;
  const activeCardDef =
    activeCardInst && activeCardBaseDef
      ? getEffectiveCardDef(activeCardBaseDef, activeCardInst.upgraded)
      : null;

  const selectedCardInst = selectedCardInstanceId
    ? combat.hand.find((c) => c.instance_id === selectedCardInstanceId) ?? null
    : null;
  const selectedCardBaseDef = selectedCardInst
    ? CARD_BY_ID.get(selectedCardInst.card_id) ?? null
    : null;
  const selectedCardDef =
    selectedCardInst && selectedCardBaseDef
      ? getEffectiveCardDef(selectedCardBaseDef, selectedCardInst.upgraded)
      : null;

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

  const isDragToUnitCard = (cardDef: NonNullable<typeof selectedCardDef>) =>
    !isMovementCard(cardDef) &&
    ((cardDef.targeting === 'SELF' &&
      cardDef.unit_tag !== 'UNIVERSAL' &&
      cardDef.unit_tag !== 'STATUS') ||
      cardDef.targeting === 'ALLY_ANY' ||
      cardDef.targeting === 'TILE_ANY');

  const needsCheckmarkConfirm = (cardDef: NonNullable<typeof selectedCardDef>) =>
    !isMovementCard(cardDef) &&
    (cardDef.targeting === 'ALLY_ALL' ||
      (cardDef.targeting === 'SELF' && cardDef.unit_tag === 'UNIVERSAL') ||
      cardDef.targeting === null);

  const isSelectedDragSelfCard =
    selectedCardDef !== null &&
    !isMoveMode &&
    selectedCardDef.targeting === 'SELF' &&
    selectedCardDef.unit_tag !== 'UNIVERSAL' &&
    selectedCardDef.unit_tag !== 'STATUS';

  const isSelectedCheckmarkCard =
    selectedCardDef !== null && needsCheckmarkConfirm(selectedCardDef);

  const isMultiUnitSelfSelect =
    isSelectedDragSelfCard && selectedCardOwnerUnits.length > 1;

  const isMultiUnitAttackSelect =
    selectedCardDef !== null &&
    isSelectedEnemyTargeting &&
    selectedCardOwnerUnits.length > 1;

  // Build Unit-Origin Targeting Arrow preview (starts from the firing/source unit on the left grid!)
  let targetingPreview: TargetingPreviewState | null = null;
  if (!isDeployment && !inputLocked) {
    if (isEnemyTargetingActive && activeSourceUnit && activeCardDef) {
      const arcStyle =
        activeCardDef.targeting === 'INDIRECT_ANY' ||
        activeCardDef.targeting === 'INDIRECT_AOE_CROSS'
          ? 'indirect'
          : isPlayerFlankShot
            ? 'flank'
            : 'direct';

      const hoveredIsValid =
        hoveredEnemyTile !== null &&
        validEnemyTargets.some(
          (t) =>
            t.lane === hoveredEnemyTile.lane && t.row === hoveredEnemyTile.row,
        );

      if (hoveredIsValid && hoveredEnemyTile) {
        targetingPreview = {
          originSide: 'PLAYER',
          originCoord: activeSourceUnit.position,
          targetSide: 'ENEMY',
          targetCoord: hoveredEnemyTile,
          arcStyle,
        };
      } else if (isSelectedEnemyTargeting) {
        targetingPreview = {
          originSide: 'PLAYER',
          originCoord: activeSourceUnit.position,
          followPointer: true,
          pointerClient: touchDrag
            ? { x: touchDrag.clientX, y: touchDrag.clientY }
            : null,
          arcStyle,
        };
      } else if (validEnemyTargets.length > 0) {
        // When hovering or selecting a card, preview the arrow from the firing unit to the primary valid target
        targetingPreview = {
          originSide: 'PLAYER',
          originCoord: activeSourceUnit.position,
          targetSide: 'ENEMY',
          targetCoord: validEnemyTargets[0],
          arcStyle,
        };
      }
    } else if (isMoveMode && activeMover) {
      const allowsSwap =
        selectedCardDef?.effects.some((e) => e.type === 'SWAP') ?? false;
      const hoverOccupant = hoveredPlayerTile
        ? getPlayerUnitAt(combat, hoveredPlayerTile.lane, hoveredPlayerTile.row)
        : null;
      const hoverReachable =
        hoveredPlayerTile !== null &&
        (hoverOccupant
          ? allowsSwap &&
            isAdjacentIncludingDiagonal(activeMover.position, hoveredPlayerTile)
          : isOrthogonallyAdjacent(activeMover.position, hoveredPlayerTile));

      if (hoverReachable && hoveredPlayerTile) {
        targetingPreview = {
          originSide: 'PLAYER',
          originCoord: activeMover.position,
          targetSide: 'PLAYER',
          targetCoord: hoveredPlayerTile,
          arcStyle: 'move',
        };
      } else {
        targetingPreview = {
          originSide: 'PLAYER',
          originCoord: activeMover.position,
          followPointer: true,
          pointerClient: touchDrag
            ? { x: touchDrag.clientX, y: touchDrag.clientY }
            : null,
          arcStyle: 'move',
        };
      }
    } else if (isPlayerTileTarget && activeSourceUnit) {
      if (hoveredPlayerTile) {
        targetingPreview = {
          originSide: 'PLAYER',
          originCoord: activeSourceUnit.position,
          targetSide: 'PLAYER',
          targetCoord: hoveredPlayerTile,
          arcStyle: 'indirect',
        };
      } else {
        targetingPreview = {
          originSide: 'PLAYER',
          originCoord: activeSourceUnit.position,
          followPointer: true,
          pointerClient: touchDrag
            ? { x: touchDrag.clientX, y: touchDrag.clientY }
            : null,
          arcStyle: 'indirect',
        };
      }
    }
  }

  const recentLogs = combat.log.slice(-8);
  const activeLogIndex = hoveredLogIndex ?? selectedLogIndex;
  const hoveredLogMeta =
    activeLogIndex !== null && recentLogs[activeLogIndex] !== undefined
      ? resolveCombatLogEntryMeta(recentLogs[activeLogIndex], combat)
      : null;
  const logHighlightedUnitIds = new Set(
    hoveredLogMeta?.affectedUnits
      .filter((u) => u.alive)
      .map((u) => u.instanceId) ?? [],
  );

  const effectiveInspectUnit = inspectedUnit ?? hoveredUnit;
  const hoveredUnitLinks = effectiveInspectUnit
    ? getUnitCrossEffects(
        combat,
        effectiveInspectUnit.side,
        effectiveInspectUnit.instanceId,
      )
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
    setInspectedUnit(null);
    setDisabledToast(null);

    if (selectedCardInstanceId === cardInstanceId) {
      selectCard(null);
      setSelectedMoverId(null);
      setSelectedSourceUnitId(null);
      setHoveredCardInstanceId(null);
      setHoveredEnemyTile(null);
      setHoveredPlayerTile(null);
      return;
    }

    // Clicking a card only selects it; never auto-activates.
    selectCard(cardInstanceId);
    setSelectedMoverId(null);
    setSelectedSourceUnitId(null);
  }

  function clearLongPressTimer() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }

  function startUnitLongPress(
    side: 'PLAYER' | 'ENEMY',
    instanceId: string,
    pointerType: string,
  ) {
    if (pointerType !== 'touch' && pointerType !== 'pen') {
      return;
    }
    clearLongPressTimer();
    longPressFiredRef.current = false;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressFiredRef.current = true;
      soundManager.play('ui_click');
      setInspectedUnit({ side, instanceId });
    }, 420);
  }

  function isAboveHandDock(clientY: number): boolean {
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const dockCutoff = mobile.isCompactHeight ? vh - 122 : vh - 210;
    return clientY < dockCutoff;
  }

  function handleCardTouchDragStart(
    cardInstanceId: string,
    cardName: string,
    cpLabel: string,
    clientX: number,
    clientY: number,
  ) {
    if (!combat || inputLocked) {
      return;
    }
    setInspectedUnit(null);
    setDisabledToast(null);
    selectCard(cardInstanceId);
    setSelectedMoverId(null);
    setSelectedSourceUnitId(null);
    setDraggingCardInstanceId(cardInstanceId);
    setTouchDrag({
      cardInstanceId,
      cardName,
      cpLabel,
      clientX,
      clientY,
      overActivateZone: isAboveHandDock(clientY),
    });
  }

  function handleCardTouchDragMove(clientX: number, clientY: number) {
    const hit = resolveTileAtPoint(clientX, clientY);
    if (hit?.side === 'ENEMY') {
      setHoveredEnemyTile({ lane: hit.lane, row: hit.row });
      setHoveredPlayerTile(null);
      setDragOverTileKey(null);
    } else if (hit?.side === 'PLAYER') {
      setHoveredPlayerTile({ lane: hit.lane, row: hit.row });
      setHoveredEnemyTile(null);
      setDragOverTileKey(`${hit.lane}-${hit.row}`);
    } else {
      setHoveredEnemyTile(null);
      setHoveredPlayerTile(null);
      setDragOverTileKey(null);
    }
    setTouchDrag((prev) =>
      prev
        ? {
            ...prev,
            clientX,
            clientY,
            overActivateZone: isAboveHandDock(clientY),
          }
        : null,
    );
  }

  function handleCardTouchDragCancel() {
    setTouchDrag(null);
    setDraggingCardInstanceId(null);
    setDragOverTileKey(null);
    setHoveredEnemyTile(null);
    setHoveredPlayerTile(null);
  }

  function handleCardTouchDragEnd(
    cardInstanceId: string,
    clientX: number,
    clientY: number,
  ) {
    const hit = resolveTileAtPoint(clientX, clientY);
    const overZone = isAboveHandDock(clientY);
    handleCardTouchDragCancel();
    if (!combat || inputLocked) {
      return;
    }
    const cardInst = combat.hand.find((c) => c.instance_id === cardInstanceId);
    const baseDef = cardInst ? CARD_BY_ID.get(cardInst.card_id) : null;
    const cardDef =
      cardInst && baseDef
        ? getEffectiveCardDef(baseDef, cardInst.upgraded)
        : null;
    if (!cardDef) {
      return;
    }

    if (needsCheckmarkConfirm(cardDef) && overZone) {
      if (
        cardDef.effects.some((e) => e.type === 'DISCARD') &&
        combat.hand.length > 1
      ) {
        setPendingDiscardCardId(cardInstanceId);
        return;
      }
      soundManager.play('card_play');
      selectCard(cardInstanceId);
      playSelectedCard();
      setSelectedMoverId(null);
      setSelectedSourceUnitId(null);
      setHoveredCardInstanceId(null);
      return;
    }

    if (hit?.side === 'ENEMY') {
      const owners = combat.player_units.filter(
        (u) => u.current_hull > 0 && doesUnitMatchCard(u, cardDef),
      );
      const source =
        (selectedSourceUnitId
          ? owners.find((u) => u.instance_id === selectedSourceUnitId)
          : null) ??
        owners[0] ??
        null;
      const targets = cardDef.targeting
        ? getValidEnemyTargets(
            combat,
            cardDef.targeting,
            source ? source.position.lane : 1,
          )
        : [];
      const isValid = targets.some(
        (t) => t.lane === hit.lane && t.row === hit.row,
      );
      if (isValid) {
        soundManager.play('card_play');
        selectCard(cardInstanceId);
        playSelectedCard({
          sourceUnitId: source?.instance_id,
          targetTile: { lane: hit.lane, row: hit.row },
        });
        setSelectedMoverId(null);
        setSelectedSourceUnitId(null);
        setHoveredCardInstanceId(null);
        return;
      }
    }

    if (hit?.side === 'PLAYER') {
      if (isDragToUnitCard(cardDef)) {
        handlePlayerTileDrop(hit.lane, hit.row, cardInstanceId);
        return;
      }
      if (isMovementCard(cardDef)) {
        const owners = combat.player_units.filter(
          (u) =>
            u.current_hull > 0 &&
            (cardDef.unit_tag === 'UNIVERSAL' || doesUnitMatchCard(u, cardDef)),
        );
        const mover =
          (selectedMoverId
            ? combat.player_units.find((u) => u.instance_id === selectedMoverId)
            : null) ??
          owners[0] ??
          null;
        if (mover) {
          const occ = getPlayerUnitAt(combat, hit.lane, hit.row);
          const allowsSwap = cardDef.effects.some((e) => e.type === 'SWAP');
          const canReach =
            occ && allowsSwap
              ? isAdjacentIncludingDiagonal(mover.position, {
                  lane: hit.lane,
                  row: hit.row,
                })
              : !occ &&
                isOrthogonallyAdjacent(mover.position, {
                  lane: hit.lane,
                  row: hit.row,
                });
          if (canReach) {
            soundManager.play('card_play');
            selectCard(cardInstanceId);
            playSelectedCard({
              sourceUnitId: mover.instance_id,
              targetUnitId: mover.instance_id,
              destinationTile: { lane: hit.lane, row: hit.row },
            });
            setSelectedMoverId(null);
            return;
          }
        }
      }
    }

    // If dropped back down over the hand area, deselect smoothly
    if (!overZone) {
      selectCard(null);
    }
  }

  function handleConfirmActivateSelectedCard() {
    if (!combat || inputLocked || !selectedCardDef || !selectedCardInstanceId) {
      return;
    }
    if (!needsCheckmarkConfirm(selectedCardDef)) {
      return;
    }
    if (
      selectedCardDef.effects.some((e) => e.type === 'DISCARD') &&
      combat.hand.length > 1
    ) {
      setPendingDiscardCardId(selectedCardInstanceId);
      return;
    }
    soundManager.play('card_play');
    playSelectedCard();
    setSelectedMoverId(null);
    setSelectedSourceUnitId(null);
    setHoveredCardInstanceId(null);
  }

  function handlePlayerTileDrop(
    lane: LaneIndex,
    row: RowIndex,
    droppedCardId?: string,
  ) {
    setDragOverTileKey(null);
    setDraggingCardInstanceId(null);
    if (!combat || inputLocked) {
      return;
    }
    const cardInstanceId =
      droppedCardId || draggingCardInstanceId || selectedCardInstanceId;
    if (!cardInstanceId) {
      return;
    }
    const cardInst = combat.hand.find((c) => c.instance_id === cardInstanceId);
    const baseCardDef = cardInst ? CARD_BY_ID.get(cardInst.card_id) : null;
    const cardDef =
      cardInst && baseCardDef
        ? getEffectiveCardDef(baseCardDef, cardInst.upgraded)
        : null;
    if (!cardDef || !isDragToUnitCard(cardDef)) {
      return;
    }

    const occupant = getPlayerUnitAt(combat, lane, row);

    if (cardDef.targeting === 'TILE_ANY') {
      soundManager.play('card_play');
      selectCard(cardInstanceId);
      playSelectedCard({
        sourceUnitId: activeSourceUnit?.instance_id,
        targetTile: { lane, row },
      });
      setSelectedMoverId(null);
      setSelectedSourceUnitId(null);
      setHoveredCardInstanceId(null);
      return;
    }

    if (!occupant) {
      return;
    }

    if (cardDef.targeting === 'SELF') {
      if (!doesUnitMatchCard(occupant, cardDef)) {
        return;
      }
      soundManager.play('card_play');
      selectCard(cardInstanceId);
      playSelectedCard({
        sourceUnitId: occupant.instance_id,
      });
      setSelectedMoverId(null);
      setSelectedSourceUnitId(null);
      setHoveredCardInstanceId(null);
      return;
    }

    if (cardDef.targeting === 'ALLY_ANY') {
      soundManager.play('card_play');
      selectCard(cardInstanceId);
      playSelectedCard({
        sourceUnitId: activeSourceUnit?.instance_id,
        targetUnitId: occupant.instance_id,
      });
      setSelectedMoverId(null);
      setSelectedSourceUnitId(null);
      setHoveredCardInstanceId(null);
    }
  }

  function handleEnemyTileClick(lane: LaneIndex, row: RowIndex) {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    const enemy = combat ? getEnemyUnitAt(combat, lane, row) : null;
    if (inputLocked) {
      return;
    }
    if (!isSelectedEnemyTargeting || !selectedCardDef) {
      if (enemy) {
        soundManager.play('ui_click');
        setInspectedUnit((prev) =>
          prev?.instanceId === enemy.instance_id
            ? null
            : { side: 'ENEMY', instanceId: enemy.instance_id },
        );
      }
      return;
    }
    const isValid = validEnemyTargets.some(
      (t) => t.lane === lane && t.row === row,
    );
    if (!isValid) {
      if (enemy) {
        soundManager.play('ui_click');
        setInspectedUnit({ side: 'ENEMY', instanceId: enemy.instance_id });
      }
      return;
    }
    soundManager.play('card_play');
    setInspectedUnit(null);
    playSelectedCard({
      sourceUnitId: activeSourceUnit?.instance_id,
      targetTile: { lane, row },
    });
    setSelectedMoverId(null);
    setSelectedSourceUnitId(null);
    setHoveredCardInstanceId(null);
  }

  function handlePlayerTileClick(lane: LaneIndex, row: RowIndex) {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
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
      if (occupant) {
        soundManager.play('ui_click');
        setInspectedUnit((prev) =>
          prev?.instanceId === occupant.instance_id
            ? null
            : { side: 'PLAYER', instanceId: occupant.instance_id },
        );
      }
      return;
    }

    // Unit-bound SELF defensive/buff cards can activate either by dragging onto OR clicking an eligible unit
    if (isSelectedDragSelfCard) {
      if (
        occupant &&
        selectedCardOwnerUnits.some((u) => u.instance_id === occupant.instance_id)
      ) {
        soundManager.play('card_play');
        playSelectedCard({ sourceUnitId: occupant.instance_id });
        setSelectedMoverId(null);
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
        soundManager.play('target_lock');
        setSelectedSourceUnitId(occupant.instance_id);
      }
      return;
    }

    if (isPlayerTileTarget) {
      soundManager.play('card_play');
      playSelectedCard({
        sourceUnitId: activeSourceUnit?.instance_id,
        targetTile: { lane, row },
      });
      setHoveredCardInstanceId(null);
      return;
    }

    if (isAllySingleTarget && occupant) {
      soundManager.play('card_play');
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
        soundManager.play('card_play');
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

  function renderEnemyIntentBadge(enemy: CombatEnemyState) {
    const intent = enemy.current_intent;
    if (!intent || !combat) {
      return null;
    }
    const preview = getEnemyIntentDamagePreview(combat, enemy);
    const totalDmg = preview.effectiveDamage;
    const isReduced =
      preview.baseDamage > 0 && preview.effectiveDamage < preview.baseDamage;
    const isBoosted =
      preview.baseDamage > 0 && preview.effectiveDamage > preview.baseDamage;
    const isArtillery =
      intent.action.targeting === 'INDIRECT_ANY' ||
      intent.action.targeting === 'INDIRECT_AOE_CROSS';

    const isCrossLock =
      intent.action.targeting === 'INDIRECT_AOE_CROSS' &&
      intent.action.telegraphed &&
      preview.baseDamage === 0;
    const nextCrossDmg = isCrossLock
      ? ENEMY_BY_ID.get(enemy.enemy_id)?.intents.find(
          (i) => i.targeting === 'INDIRECT_AOE_CROSS' && (i.damage ?? 0) > 0,
        )?.damage
      : undefined;

    const titleNotes: string[] = [
      isCrossLock && nextCrossDmg
        ? `Locking Cross AoE on Center — fires ${nextCrossDmg} damage in a cross pattern next turn.`
        : intent.action.description,
    ];
    if (preview.isStunned) {
      titleNotes.push('Stunned: skips turn (0 damage).');
    } else if (preview.isSmokedOut) {
      titleNotes.push('Obscured by Smoke: cannot use Direct Fire (0 damage).');
    } else if (preview.isSuppressed && preview.baseDamage > 0) {
      titleNotes.push(
        `Suppressed: outgoing damage reduced to ${preview.effectiveDamage} (50% floor).`,
      );
    }

    return (
      <div
        data-testid={`enemy-intent-${enemy.instance_id}`}
        title={titleNotes.join(' ')}
        className={`inline-flex shrink-0 whitespace-nowrap items-center gap-0.5 sm:gap-1 rounded-full border border-rose-500/80 bg-stone-950/92 font-mono font-black text-rose-100 shadow-[0_2px_8px_rgba(0,0,0,0.85)] ${
          mobile.isMobile ? 'px-1.5 py-0.2 text-[9px]' : 'px-2 py-0.5 text-[11px]'
        }`}
      >
        {preview.isStunned ? (
          <span className="text-[10px] font-bold text-stone-400">STUNNED</span>
        ) : intent.lane_weapons && intent.lane_weapons.length > 0 ? (
          <>
            <IntentAttackIcon className="h-3.5 w-3.5" />
            <span>×{intent.lane_weapons.length}</span>
          </>
        ) : isCrossLock ? (
          <>
            <IntentArtilleryIcon className="h-3.5 w-3.5" />
            <span className="text-[10px] font-bold text-amber-300">
              LOCK CROSS{nextCrossDmg ? ` ${nextCrossDmg}` : ''}
            </span>
          </>
        ) : (
          <>
            {intent.isFlanking ? (
              <IntentFlankIcon className="h-3.5 w-3.5" />
            ) : isArtillery ? (
              <IntentArtilleryIcon className="h-3.5 w-3.5" />
            ) : preview.baseDamage > 0 ? (
              <IntentAttackIcon className="h-3.5 w-3.5" />
            ) : null}
            {preview.baseDamage > 0 && (
              <span
                className={
                  preview.isSmokedOut
                    ? 'text-stone-400'
                    : isReduced
                      ? 'text-sky-300'
                      : isBoosted
                        ? 'text-amber-300'
                        : 'text-rose-100'
                }
              >
                {totalDmg}
              </span>
            )}
            {intent.action.shield && (
              <span className="inline-flex items-center gap-0.5 text-sky-300">
                <ShieldIcon className="h-3 w-3" />+{intent.action.shield}
              </span>
            )}
            {intent.action.status_id && (
              <span className="text-[9px] font-bold text-amber-300">
                {STATUS_VISUAL_STYLES[intent.action.status_id]?.shortCode ??
                  intent.action.status_id.slice(0, 4)}
              </span>
            )}
          </>
        )}
      </div>
    );
  }

  // Dynamic overlap for ~1.5x larger cards so 5-9 cards fit cleanly without occluding CP or End Turn
  const handOverlapClass =
    combat.hand.length >= 8
      ? '-space-x-20 lg:-space-x-18 xl:-space-x-16 2xl:-space-x-10'
      : combat.hand.length >= 7
        ? '-space-x-18 lg:-space-x-16 xl:-space-x-14 2xl:-space-x-8'
        : combat.hand.length >= 6
          ? '-space-x-14 lg:-space-x-12 xl:-space-x-10 2xl:-space-x-4'
          : combat.hand.length >= 5
            ? '-space-x-8 lg:-space-x-6 xl:-space-x-5 2xl:space-x-0'
            : 'space-x-2';

  return (
    <main
      className="relative flex flex-1 min-h-0 w-full flex-col justify-between overflow-hidden desert-stage-fallback"
      aria-label="Road to Heliopolis Combat Stage"
    >
      {/* Shared SVG Wax-Crayon Filter: organic edge displacement + paper-tooth wax grain punch-through */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute h-0 w-0 overflow-hidden"
      >
        <defs>
          <filter
            id="rth-crayon-stroke"
            x="-8%"
            y="-14%"
            width="116%"
            height="128%"
          >
            {/* 1. Organic hand-pressure edge roughness */}
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.14 0.22"
              numOctaves="3"
              seed="14"
              result="edgeNoise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="edgeNoise"
              scale="4.5"
              xChannelSelector="R"
              yChannelSelector="G"
              result="roughStroke"
            />
            {/* 2. High-frequency cold-press paper tooth mask to punch granular wax skips into the stroke */}
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.88"
              numOctaves="4"
              seed="42"
              result="paperTooth"
            />
            <feComponentTransfer in="paperTooth" result="waxGrainMask">
              <feFuncA type="linear" slope="2.6" intercept="-0.55" />
            </feComponentTransfer>
            <feComposite
              in="roughStroke"
              in2="waxGrainMask"
              operator="in"
            />
          </filter>
        </defs>
      </svg>

      {/* Full-Bleed Desert Backdrop (Scales edge-to-edge on both 16:9 and 21:9) */}
      {!bgFailed && (
        <img
          src={bgPath}
          alt=""
          aria-hidden="true"
          decoding="async"
          onError={() => setBgFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_42%] select-none"
        />
      )}
      {/* Subtle Drifting Desert Dust Haze & Bottom Scrim for Card Legibility */}
      <div
        className="desert-dust-layer pointer-events-none absolute inset-0"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-[#120d09]/92 via-[#1c130b]/45 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#15100c]/55 to-transparent"
        aria-hidden="true"
      />

      {/* TOP STAGE RIBBON: On compact mobile, swaps cleanly in-flow with Selected Card / Outcome bar so Lane 0 is NEVER overlapped */}
      {mobile.isMobile && (isCombatEnded || (selectedCardDef && !touchDrag)) ? (
        <div className="relative z-30 mx-auto flex w-full max-w-[1780px] shrink-0 items-center justify-between gap-2 px-2 pt-0.5">
          {isCombatEnded ? (
            <div
              data-testid="combat-outcome-banner"
              className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-0.5 text-[11px] shadow-lg ${
                combat.phase === 'DEFEAT'
                  ? 'border-rose-400/80 bg-stone-950/95 text-rose-100'
                  : 'border-amber-400/85 bg-stone-950/95 text-amber-100'
              }`}
            >
              <span className="truncate">
                <strong
                  className={
                    combat.phase === 'DEFEAT'
                      ? 'text-rose-300'
                      : 'text-amber-300'
                  }
                >
                  {combat.phase === 'DEFEAT'
                    ? 'Caravan Lost'
                    : combat.phase === 'VICTORY_ESCAPED'
                      ? 'Convoy Escaped!'
                      : 'Hostiles Eliminated!'}
                </strong>
              </span>
              <button
                type="button"
                data-testid="combat-outcome-continue-btn"
                onClick={() => finalizeCombatOutcome()}
                className="shrink-0 rounded border border-amber-400 bg-amber-500 px-2.5 py-0.5 text-[10px] font-black text-stone-950 cursor-pointer"
              >
                {combat.phase === 'DEFEAT'
                  ? 'Summary'
                  : combat.phase === 'VICTORY_ESCAPED'
                    ? 'Map'
                    : 'Rewards'}
              </button>
            </div>
          ) : (
            selectedCardDef && (
              <div
                data-testid="selected-card-banner"
                className="flex w-full items-start justify-between gap-2 rounded-md border border-amber-400/85 bg-stone-950/96 px-2.5 py-1 text-[11px] text-amber-100 shadow-lg"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <strong className="text-amber-300">
                      {selectedCardDef.name}
                      {selectedCardInst?.upgraded ? '+' : ''}
                    </strong>
                    <span className="rounded bg-amber-600/30 px-1 py-0.2 font-mono text-[9.5px] font-bold text-amber-200">
                      {selectedCardDef.cp_cost === null
                        ? '—'
                        : `${selectedCardDef.cp_cost} CP`}
                    </span>
                    {(selectedCardDef.resource_cost.ammo ?? 0) > 0 && (
                      <span className="rounded bg-sky-950 px-1 py-0.2 font-mono text-[9.5px] font-bold text-sky-300">
                        {selectedCardDef.resource_cost.ammo} Ammo
                      </span>
                    )}
                    {(selectedCardDef.resource_cost.fuel ?? 0) > 0 && (
                      <span className="rounded bg-orange-950 px-1 py-0.2 font-mono text-[9.5px] font-bold text-orange-300">
                        {selectedCardDef.resource_cost.fuel} Fuel
                      </span>
                    )}
                    <span className="font-mono text-[9.5px] text-amber-300/90">
                      ·{' '}
                      {isSelectedCheckmarkCard
                        ? 'Tap ✓ or swipe up'
                        : isSelectedEnemyTargeting
                          ? 'Tap/drag Raider'
                          : isMoveMode
                            ? 'Tap adjacent tile'
                            : 'Tap/drag ally tile'}
                    </span>
                  </div>
                  <div data-testid="selected-card-full-description">
                    <CardDescription
                      text={selectedCardDef.description}
                      className="text-[11px] leading-snug text-stone-100"
                    />
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                  {isSelectedCheckmarkCard && (
                    <button
                      type="button"
                      data-testid="banner-confirm-activate-btn"
                      onClick={handleConfirmActivateSelectedCard}
                      className="rounded border border-emerald-400 bg-emerald-600 px-2 py-0.5 text-[10px] font-black text-stone-950 cursor-pointer"
                    >
                      ✓ Activate
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="selected-card-cancel-btn"
                    onClick={() => {
                      selectCard(null);
                      setSelectedMoverId(null);
                      setSelectedSourceUnitId(null);
                      setHoveredCardInstanceId(null);
                      setHoveredEnemyTile(null);
                      setHoveredPlayerTile(null);
                    }}
                    className="rounded border border-amber-500 px-2 py-0.5 text-[10px] font-bold text-amber-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      ) : (
      <div
        className={`relative z-20 mx-auto flex w-full max-w-[1780px] shrink-0 flex-wrap items-center justify-between ${
          mobile.isMobile
            ? 'gap-1 px-2 pt-0.5'
            : 'gap-2 px-3 pt-2 sm:px-6'
        }`}
      >
        <div
          className={`panel-riveted flex items-center rounded-md ${
            mobile.isMobile ? 'gap-1.5 px-2 py-0.5' : 'gap-3 px-3 py-1'
          }`}
        >
          <div className={mobile.isMobile ? 'flex items-center gap-1.5' : ''}>
            <h2
              className={`stencil-heading font-extrabold text-amber-200 leading-tight ${
                mobile.isMobile ? 'text-[11px]' : 'text-xs sm:text-sm'
              }`}
            >
              {encounter?.name ?? combat.encounter_id}
            </h2>
            <p
              className={`font-mono text-stone-300 ${
                mobile.isMobile ? 'text-[9.5px]' : 'text-[10px]'
              }`}
            >
              {mobile.isMobile
                ? `T${combat.turn} · ${isDeployment ? 'DEPLOY' : formatCombatPhase(combat.phase)}`
                : `Turn ${combat.turn} · ${formatCombatPhase(combat.phase)}`}
              {inputLocked && (
                <span className="ml-1 text-amber-400">· ...</span>
              )}
            </p>
          </div>
          {getBattleEscalationBonus(combat.turn) > 0 && (
            <span
              data-testid="battle-escalation-badge"
              title="Battle Escalation: Enemies deal stacking bonus damage from Turn 15+ and bypass Smoke starting Turn 18."
              className="rounded border border-rose-500/80 bg-rose-950/90 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-rose-200 animate-pulse"
            >
              ESC +{getBattleEscalationBonus(combat.turn)}
            </span>
          )}
          {combat.next_artillery_discount && (
            <span
              data-testid="spotter-discount-badge"
              className="rounded border border-orange-500/80 bg-orange-950/85 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-orange-200"
            >
              SPOTTER -{combat.next_artillery_discount.cp}CP/-
              {combat.next_artillery_discount.ammo}A
            </span>
          )}
        </div>

        <div className={`flex flex-wrap items-center ${mobile.isMobile ? 'gap-1' : 'gap-2'}`}>
          {/* Escape Track Gauge */}
          <div
            data-testid="escape-track"
            className={`panel-riveted rounded-md font-mono text-stone-200 ${
              mobile.isMobile ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
            }`}
          >
            {combat.escape_target !== null ? (
              <span className="flex items-center gap-1">
                <span className="text-stone-400">{mobile.isMobile ? 'ESC' : 'ESCAPE'}</span>
                <strong className="text-sky-300">
                  {combat.escape_progress}/{combat.escape_target}
                </strong>
              </span>
            ) : (
              <span className="font-bold text-rose-300">
                {mobile.isMobile ? 'BOSS' : 'BOSS · NO ESCAPE'}
              </span>
            )}
          </div>

          {/* Playback Speed Controls */}
          <div
            className="panel-riveted flex items-center rounded-md p-0.5 font-mono text-[9.5px] sm:text-[10px]"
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
                    ? 'bg-amber-500 font-bold text-stone-950'
                    : 'text-stone-300 hover:text-amber-200'
                }`}
              >
                {mobile.isMobile && spd === 'INSTANT' ? 'MAX' : spd}
              </button>
            ))}
          </div>

          {/* Compact Combat Log Drawer Toggle */}
          <button
            type="button"
            data-testid="toggle-combat-log-btn"
            onClick={() => setLogExpanded((v) => !v)}
            className={`panel-riveted rounded-md font-mono font-bold uppercase text-amber-200 transition hover:border-amber-400 cursor-pointer ${
              mobile.isMobile ? 'px-2 py-0.5 text-[9.5px]' : 'px-2.5 py-1 text-[10px]'
            }`}
          >
            Log ({combat.log.length}) {logExpanded ? '▲' : '▼'}
          </button>
        </div>
      </div>
      )}

      {/* Disabled Card Reason Toast (Tap-friendly mobile feedback) */}
      {disabledToast && (
        <div
          role="status"
          data-testid="disabled-card-toast"
          className="pointer-events-none fixed inset-x-0 bottom-32 z-50 flex justify-center px-3"
        >
          <div className="rounded-md border border-rose-500/85 bg-stone-950/96 px-3 py-1.5 font-mono text-[11px] font-bold text-rose-200 shadow-2xl">
            {disabledToast}
          </div>
        </div>
      )}

      {/* Touch-Drag Floating Card Indicator & Swipe-Up Activate Zone */}
      {touchDrag && (
        <>
          {selectedCardDef && needsCheckmarkConfirm(selectedCardDef) && (
            <div
              data-testid="touch-activate-zone"
              className={`pointer-events-none fixed inset-x-0 top-14 z-40 flex justify-center px-4 transition-opacity ${
                touchDrag.overActivateZone ? 'opacity-100' : 'opacity-60'
              }`}
            >
              <div
                className={`rounded-lg border-2 px-4 py-1.5 font-mono text-xs font-black uppercase tracking-wider shadow-2xl ${
                  touchDrag.overActivateZone
                    ? 'border-emerald-300 bg-emerald-950/92 text-emerald-200 ring-2 ring-emerald-400/70'
                    : 'border-amber-500/70 bg-stone-950/85 text-amber-200'
                }`}
              >
                {touchDrag.overActivateZone
                  ? `✓ Release to Activate ${touchDrag.cardName}`
                  : 'Swipe Up to Activate'}
              </div>
            </div>
          )}
          <div
            aria-hidden="true"
            style={{
              left: touchDrag.clientX,
              top: touchDrag.clientY - 46,
            }}
            className="pointer-events-none fixed z-[80] -translate-x-1/2 -translate-y-1/2 rounded-md border-2 border-amber-300 bg-stone-950/94 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-100 shadow-[0_6px_20px_rgba(0,0,0,0.85)]"
          >
            <span className="mr-1.5 rounded bg-amber-500 px-1 text-[10px] font-black text-stone-950">
              {touchDrag.cpLabel}
            </span>
            {touchDrag.cardName}
          </div>
        </>
      )}

      {/* Unit & Enemy Tactical Inspector Sheet (Tap or Long-Press) */}
      {inspectedUnit && (
        <CombatUnitInspector
          combat={combat}
          target={inspectedUnit}
          crossEffects={hoveredUnitLinks}
          onClose={() => setInspectedUnit(null)}
        />
      )}

      {/* Floating Contextual Deployment / Outcome / Targeting Pill (Desktop only — mobile renders cleanly in-flow above) */}
      {!mobile.isMobile &&
        (isCombatEnded || isDeployment || (selectedCardDef && !touchDrag)) && (
        <div className="pointer-events-none absolute inset-x-0 top-1.5 z-30 flex justify-center px-4">
          <div className="pointer-events-auto max-w-[90vw] sm:max-w-[56vw]">
          {isCombatEnded ? (
            <div
              data-testid="combat-outcome-banner"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-md border px-3.5 py-1.5 text-xs shadow-lg ${
                combat.phase === 'DEFEAT'
                  ? 'border-rose-400/80 bg-stone-950/94 text-rose-100'
                  : 'border-amber-400/85 bg-stone-950/94 text-amber-100'
              }`}
            >
              <span>
                <strong
                  className={
                    combat.phase === 'DEFEAT'
                      ? 'text-rose-300'
                      : 'text-amber-300'
                  }
                >
                  {combat.phase === 'DEFEAT'
                    ? 'Caravan Lost'
                    : combat.phase === 'VICTORY_ESCAPED'
                      ? 'Convoy Escaped!'
                      : 'Hostiles Eliminated!'}
                </strong>{' '}
                {playback.isPlaying
                  ? 'Resolving final turn actions...'
                  : 'Inspect unit status or continue.'}
              </span>
              <button
                type="button"
                data-testid="combat-outcome-continue-btn"
                onClick={() => finalizeCombatOutcome()}
                className="rounded border border-amber-400 bg-amber-500 px-2.5 py-0.5 text-[11px] font-black text-stone-950 hover:bg-amber-400 cursor-pointer"
              >
                {combat.phase === 'DEFEAT'
                  ? 'View Summary'
                  : combat.phase === 'VICTORY_ESCAPED'
                    ? 'Return to Map'
                    : 'Continue to Rewards'}
              </button>
            </div>
          ) : isDeployment ? (
            <div
              data-testid="deployment-banner"
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-400/75 bg-stone-950/92 px-3 py-1.5 text-xs text-emerald-200 shadow-lg"
            >
              <span>
                {combat.pending_enemy_ambush && (
                  <strong className="mr-1.5 text-rose-300">
                    AMBUSH (Enemies act first):
                  </strong>
                )}
                <strong>Formation Deployment:</strong>{' '}
                {selectedDeployUnitId
                  ? `Click any Player tile to place or swap ${
                      UNIT_BY_ID.get(
                        combat.player_units.find(
                          (u) => u.instance_id === selectedDeployUnitId,
                        )?.unit_id ?? '',
                      )?.name ?? 'unit'
                    }.`
                  : 'Inspect Raider intents on the right, click any unit to adjust your 3×2 caravan formation, then press Start Battle.'}
              </span>
              {selectedDeployUnitId && (
                <button
                  type="button"
                  onClick={() => setSelectedDeployUnitId(null)}
                  className="rounded border border-emerald-500 px-2 py-0.5 text-[11px] hover:bg-emerald-900/50 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          ) : (
            selectedCardDef && (
              <div
                data-testid="selected-card-banner"
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-400/80 bg-stone-950/95 px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs text-amber-100 shadow-lg"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div>
                    <strong className="text-amber-300">
                      {selectedCardDef.name}
                      {selectedCardInst?.upgraded ? '+' : ''}:
                    </strong>{' '}
                    {isSelectedCheckmarkCard
                      ? 'Tap ✓ Activate (or swipe card up) to play.'
                      : isSelectedDragSelfCard
                        ? `Tap or drag onto ${
                            selectedCardOwnerUnits.length > 1
                              ? 'a highlighted League unit'
                              : UNIT_BY_ID.get(
                                  selectedCardOwnerUnits[0]?.unit_id ?? '',
                                )?.name ?? 'its League unit'
                          }.`
                        : isMultiUnitAttackSelect
                          ? `Firing from ${UNIT_BY_ID.get(activeSourceUnit?.unit_id ?? '')?.name ?? 'unit'} (tap ally to switch), then tap Raider.`
                          : isSelectedEnemyTargeting
                            ? `Aiming from ${UNIT_BY_ID.get(activeSourceUnit?.unit_id ?? '')?.name ?? 'unit'} — tap or drag onto a Raider.`
                            : isPlayerTileTarget
                              ? 'Tap or drag onto any Player tile to deploy SMOKE.'
                              : isMoveMode
                                ? activeMover
                                  ? `Tap an adjacent tile to move/swap ${UNIT_BY_ID.get(activeMover.unit_id)?.name}.`
                                  : 'Tap a League unit to move, then an adjacent tile.'
                                : 'Tap or drag onto a highlighted League unit.'}
                  </div>
                  {mobile.isMobile && (
                    <CardDescription
                      text={selectedCardDef.description}
                      className="text-[10.5px] leading-snug text-stone-200"
                    />
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {isSelectedCheckmarkCard && (
                    <button
                      type="button"
                      data-testid="banner-confirm-activate-btn"
                      onClick={handleConfirmActivateSelectedCard}
                      className="rounded border border-emerald-400 bg-emerald-600 px-2.5 py-1 text-[11px] font-black text-stone-950 hover:bg-emerald-500 cursor-pointer"
                    >
                      ✓ Activate
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      selectCard(null);
                      setSelectedMoverId(null);
                      setSelectedSourceUnitId(null);
                    }}
                    className="rounded border border-amber-500 px-2 py-1 text-[11px] font-bold hover:bg-amber-900/50 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )
          )}
          </div>
        </div>
      )}

      {/* CENTER STAGE: Grounded 3x2 Desert Battlefield (Responsive for Mobile & Ultrawide) */}
      <div
        className={`relative z-10 mx-auto flex min-h-0 w-full max-w-[1460px] flex-1 justify-center ${
          mobile.isMobile
            ? 'items-stretch px-1.5 pt-1 pb-0.5'
            : 'items-start px-3 pt-[clamp(30px,9.5vh,138px)] pb-1 sm:px-6'
        }`}
      >
        <section
          ref={battlefieldRef}
          data-testid="horizontal-battlefield"
          onMouseLeave={() => {
            setHoveredEnemyTile(null);
            setHoveredPlayerTile(null);
          }}
          className={`relative grid max-h-full min-h-0 w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch ${
            mobile.isMobile
              ? 'h-full gap-1'
              : 'h-[clamp(364px,59vh,530px)] gap-2 sm:gap-4 xl:gap-6'
          }`}
          aria-label="Horizontally Aligned 3x2 Battlefield"
        >
          <CombatVfxOverlay
            containerRef={battlefieldRef}
            activeVfx={playback.activeVfx}
            popups={playback.popups}
            targetingPreview={targetingPreview}
          />

          {/* LEFT: Player Caravan 3x2 Chalk-Marked Formation (ROW_REAR left, ROW_FRONT right) */}
          <div
            data-testid="player-grid"
            className="flex h-full min-h-0 flex-col"
          >
            <div className="grid h-full min-h-0 grid-rows-3 gap-1.5 sm:gap-2">
              {LANES.map((lane) => (
                <div
                  key={lane}
                  data-testid={`player-lane-${lane}`}
                  className="grid h-full min-h-0 grid-cols-2 gap-1.5 sm:gap-2.5"
                >
                  {[ROW_REAR, ROW_FRONT].map((row) => {
                    const unit = getPlayerUnitAt(combat, lane, row);
                    const smoked = hasSmokeOnTile(combat, 'PLAYER', lane, row);
                    const def = unit ? UNIT_BY_ID.get(unit.unit_id) : null;
                    const effectiveArmor = unit
                      ? getEffectiveUnitArmor(combat, unit)
                      : 0;
                    const isHit =
                      unit !== null &&
                      playback.hitUnitIds.includes(unit.instance_id);
                    const isVehicle = def?.tags.includes('VEHICLE') ?? false;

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
                    const isPrimaryFirer =
                      isActiveCardOwner &&
                      unit !== null &&
                      activeSourceUnit?.instance_id === unit.instance_id;

                    const isHighlighted =
                      canMoveHere ||
                      isPlayerTileTarget ||
                      (isSelectedDragSelfCard && isActiveCardOwner) ||
                      (isMultiUnitAttackSelect && isActiveCardOwner) ||
                      (isAllySingleTarget && unit !== null) ||
                      (isMoveMode && !activeMover && unit !== null);

                    const tileKey = `${lane}-${row}`;
                    const draggedDef = draggingCardInstanceId
                      ? (() => {
                          const inst = combat.hand.find(
                            (c) => c.instance_id === draggingCardInstanceId,
                          );
                          return inst ? CARD_BY_ID.get(inst.card_id) ?? null : null;
                        })()
                      : selectedCardDef;
                    const isValidDropTarget =
                      !isDeployment &&
                      !inputLocked &&
                      draggedDef !== null &&
                      isDragToUnitCard(draggedDef) &&
                      (draggedDef.targeting === 'TILE_ANY' ||
                        (draggedDef.targeting === 'ALLY_ANY' && unit !== null) ||
                        (draggedDef.targeting === 'SELF' &&
                          unit !== null &&
                          doesUnitMatchCard(unit, draggedDef)));
                    const isDragOver =
                      isValidDropTarget && dragOverTileKey === tileKey;

                    const isLogHighlighted =
                      unit !== null && logHighlightedUnitIds.has(unit.instance_id);
                    const crossEffectLink =
                      unit !== null
                        ? crossEffectByInstanceId.get(unit.instance_id) ?? null
                        : null;

                    return (
                      <button
                        key={tileKey}
                        type="button"
                        data-testid={`player-tile-${lane}-${row}`}
                        onDragOver={(e) => {
                          if (isValidDropTarget) {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverTileKey !== tileKey) {
                              setDragOverTileKey(tileKey);
                            }
                          }
                        }}
                        onDragLeave={() => {
                          setDragOverTileKey((prev) =>
                            prev === tileKey ? null : prev,
                          );
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          handlePlayerTileDrop(
                            lane,
                            row,
                            e.dataTransfer.getData('text/plain'),
                          );
                        }}
                        onMouseEnter={() => {
                          setHoveredPlayerTile({ lane, row });
                          if (unit) {
                            setHoveredUnit({
                              side: 'PLAYER',
                              instanceId: unit.instance_id,
                            });
                          }
                        }}
                        onMouseLeave={() => {
                          setHoveredPlayerTile((prev) =>
                            prev?.lane === lane && prev?.row === row
                              ? null
                              : prev,
                          );
                          if (unit) {
                            setHoveredUnit((prev) =>
                              prev?.instanceId === unit.instance_id
                                ? null
                                : prev,
                            );
                          }
                        }}
                        onPointerDown={(e) => {
                          if (unit) {
                            startUnitLongPress('PLAYER', unit.instance_id, e.pointerType);
                          }
                          if (
                            isDeployment &&
                            unit &&
                            (e.pointerType === 'touch' || e.pointerType === 'pen')
                          ) {
                            deployTouchRef.current = {
                              unitId: unit.instance_id,
                              pointerId: e.pointerId,
                              startX: e.clientX,
                              startY: e.clientY,
                              moved: false,
                            };
                          }
                        }}
                        onPointerMove={(e) => {
                          const dep = deployTouchRef.current;
                          if (dep && dep.pointerId === e.pointerId) {
                            if (
                              Math.hypot(
                                e.clientX - dep.startX,
                                e.clientY - dep.startY,
                              ) > 16
                            ) {
                              clearLongPressTimer();
                              dep.moved = true;
                              setSelectedDeployUnitId(dep.unitId);
                            }
                          }
                        }}
                        onPointerUp={(e) => {
                          clearLongPressTimer();
                          const dep = deployTouchRef.current;
                          if (dep && dep.pointerId === e.pointerId) {
                            deployTouchRef.current = null;
                            if (dep.moved) {
                              const hit = resolveTileAtPoint(e.clientX, e.clientY);
                              if (hit?.side === 'PLAYER') {
                                repositionUnitInDeployment(dep.unitId, {
                                  lane: hit.lane,
                                  row: hit.row,
                                });
                              }
                              setSelectedDeployUnitId(null);
                            }
                          }
                        }}
                        onPointerCancel={() => {
                          clearLongPressTimer();
                          deployTouchRef.current = null;
                        }}
                        onClick={() => handlePlayerTileClick(lane, row)}
                        className={`rth-contain-tile relative flex h-full min-h-0 flex-col justify-between rounded-md text-left transition-colors ${
                          mobile.isMobile ? 'p-0.5' : 'p-1 sm:p-1.5'
                        } ${
                          isDragOver
                            ? 'scale-[1.02] border-2 border-emerald-300 bg-emerald-950/55 ring-4 ring-emerald-400/90 shadow-[0_0_24px_rgba(16,185,129,0.65)]'
                            : isLogHighlighted
                              ? 'border-2 border-cyan-300 bg-cyan-950/35 ring-2 ring-cyan-400/70'
                              : crossEffectLink
                                ? 'border-2 border-teal-300 bg-teal-950/35 ring-2 ring-teal-400/70'
                                : isDeploySelected
                                  ? 'border-2 border-emerald-300 bg-emerald-950/45 ring-2 ring-emerald-400 cursor-pointer'
                                  : isDeployTarget
                                    ? 'chalk-tile-base border-emerald-400/80 bg-emerald-950/25 hover:bg-emerald-950/45 cursor-pointer'
                                    : isDeployClickable
                                      ? 'chalk-tile-base hover:border-emerald-300 cursor-pointer'
                                      : isHighlighted
                                        ? 'border-2 border-amber-300 bg-amber-950/35 ring-2 ring-amber-400/70 cursor-pointer'
                                        : isPrimaryFirer
                                          ? 'border-2 border-amber-300 bg-amber-950/25 ring-2 ring-amber-400/80 shadow-[0_0_18px_rgba(251,191,36,0.45)]'
                                          : isActiveCardOwner
                                            ? 'border-2 border-amber-400/85 bg-amber-950/20 ring-1 ring-amber-300/70'
                                            : row === ROW_FRONT
                                              ? 'chalk-tile-base chalk-tile-front'
                                              : 'chalk-tile-base'
                        }`}
                      >
                        {/* Hand-Drawn Wax-Crayon Cell Border */}
                        {!isDragOver &&
                          !isLogHighlighted &&
                          !crossEffectLink &&
                          !isDeploySelected &&
                          !isHighlighted &&
                          !isPrimaryFirer &&
                          !isActiveCardOwner && (
                            <CrayonTileFrame
                              isFront={row === ROW_FRONT}
                              seed={lane * 2 + row}
                            />
                          )}

                        {/* Diegetic Status Overlays (SMOKE, MARKED, SUPPRESSED, STUNNED, FORTIFIED, etc.) */}
                        <UnitStatusOverlay
                          side="PLAYER"
                          statuses={unit?.status_effects ?? []}
                          smoked={smoked}
                        />

                        {/* Top Tactical Corner Badges (floating overlay so unit sprites fill full cell height) */}
                        <div className="pointer-events-none absolute inset-x-1.5 top-1 z-20 flex items-start justify-between gap-1">
                          <span className="rounded bg-stone-950/65 px-1 py-0.2 font-mono text-[9px] font-bold text-amber-100/85">
                            L{lane}·{row === ROW_FRONT ? 'F' : 'R'}
                          </span>
                          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1">
                            {isDragOver ? (
                              <span
                                data-testid="drop-target-badge"
                                className="rounded bg-emerald-400 px-1 font-mono text-[9px] font-black text-stone-950"
                              >
                                DROP TO ACTIVATE
                              </span>
                            ) : isSelectedDragSelfCard && isActiveCardOwner ? (
                              <span
                                data-testid="drop-target-badge"
                                className="rounded bg-amber-400 px-1 font-mono text-[9px] font-black text-stone-950"
                              >
                                CLICK / DROP HERE
                              </span>
                            ) : isMultiUnitSelfSelect && isActiveCardOwner ? (
                              <span
                                data-testid="select-source-unit-badge"
                                className="rounded bg-amber-400 px-1 font-mono text-[9px] font-black text-stone-950"
                              >
                                SELECT
                              </span>
                            ) : isMultiUnitAttackSelect && isActiveCardOwner ? (
                              <span
                                data-testid="select-source-unit-badge"
                                className={`rounded px-1 font-mono text-[9px] font-black ${
                                  isPrimaryFirer
                                    ? 'bg-emerald-400 text-stone-950'
                                    : 'bg-amber-400 text-stone-950'
                                }`}
                              >
                                {isPrimaryFirer ? 'FIRER' : 'SWITCH'}
                              </span>
                            ) : (
                              isActiveCardOwner &&
                              activeCardTagStyle && (
                                <span
                                  data-testid="card-owner-badge"
                                  className="rounded bg-amber-400 px-1 font-mono text-[9px] font-black text-stone-950 shadow"
                                >
                                  READY
                                </span>
                              )
                            )}
                            {isLogHighlighted && (
                              <span
                                data-testid="log-highlight-badge"
                                className="rounded bg-cyan-400 px-1 font-mono text-[9px] font-black text-stone-950"
                              >
                                LOG
                              </span>
                            )}
                            {crossEffectLink && (
                              <span
                                data-testid="aura-highlight-badge"
                                className="rounded bg-teal-400 px-1 font-mono text-[9px] font-black text-stone-950"
                              >
                                {crossEffectLink.label}
                              </span>
                            )}
                            {unit && (unit.status_effects.length > 0 || smoked) && (
                              <div
                                data-testid={`unit-status-bar-${unit.instance_id}`}
                                className="flex flex-wrap items-center justify-end gap-1"
                              >
                                {smoked && (
                                  <StatusBadge statusId="SMOKE" size="unit" />
                                )}
                                {unit.status_effects.map((st) => (
                                  <StatusBadge
                                    key={st.id}
                                    statusId={st.id}
                                    value={st.stacks}
                                    size="unit"
                                  />
                                ))}
                              </div>
                            )}
                            {smoked && !unit && (
                              <StatusBadge statusId="SMOKE" size="unit" />
                            )}
                          </div>
                        </div>

                        {unit && def ? (
                          <motion.div
                            layoutId={unit.instance_id}
                            animate={
                              isHit
                                ? {
                                    x: [0, -7, 7, -4, 4, 0],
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
                            className="relative z-10 flex flex-1 min-h-0 flex-col items-center justify-end"
                          >
                            {/* Grounded Unit Sprite */}
                            <div className="flex flex-1 min-h-0 items-center justify-center overflow-hidden">
                              <UnitSprite
                                id={unit.unit_id}
                                side="PLAYER"
                                size="battle"
                                compact={mobile.isMobile}
                                isVehicle={isVehicle}
                              />
                            </div>

                            {/* Riveted Health Bar + Name + Compact Stats */}
                            <div className="w-full space-y-0.5">
                              <DieselHealthBar
                                current={unit.current_hull}
                                max={unit.max_hull}
                                shield={unit.shield}
                                side="PLAYER"
                                compact={mobile.isMobile}
                              />
                              <div className="flex items-center justify-between gap-0.5 sm:gap-1">
                                <span
                                  className={`truncate rounded bg-stone-950/75 px-1 py-0.2 font-extrabold text-amber-50 [text-shadow:0_1px_2px_rgba(0,0,0,0.9)] ${
                                    mobile.isMobile
                                      ? 'text-[8.5px]'
                                      : 'px-1.5 text-[10px] sm:text-[11px]'
                                  }`}
                                >
                                  {def.name}
                                </span>
                                <div
                                  className={`flex shrink-0 items-center font-mono ${
                                    mobile.isMobile
                                      ? 'gap-0.5 text-[8.5px]'
                                      : 'gap-1 text-[10px]'
                                  }`}
                                >
                                  <span
                                    title={
                                      effectiveArmor !== unit.armor
                                        ? `Armor ${effectiveArmor} (base ${unit.armor})`
                                        : `Armor ${effectiveArmor}`
                                    }
                                    className={`inline-flex items-center gap-0.5 rounded border px-1 py-0.2 font-bold ${
                                      unit.status_effects.some(
                                        (s) => s.id === 'SHREDDED',
                                      )
                                        ? 'border-orange-500 bg-orange-950/90 text-orange-200'
                                        : effectiveArmor > unit.armor
                                          ? 'border-amber-400/80 bg-stone-900/90 text-amber-200'
                                          : 'border-stone-500 bg-stone-900/90 text-stone-100'
                                    }`}
                                  >
                                    <ArmorPlateIcon className="h-3 w-3" />
                                    {effectiveArmor}
                                  </span>
                                  {unit.shield > 0 && (
                                    <StatusBadge
                                      statusId="SHIELD"
                                      value={unit.shield}
                                      compact
                                    />
                                  )}
                                  {unit.cargo_assigned > 0 && (
                                    <span
                                      title={`Carrying ${unit.cargo_assigned} Cargo — Dropping below ${unit.mod_id === 'mod_reinforced_bed' ? '25%' : '50%'} Health destroys 1 Cargo; reaching 0 Health destroys all Cargo. 0 Total Cargo = INSTANT DEFEAT!`}
                                      className="inline-flex items-center gap-0.5 rounded border border-amber-400/90 bg-amber-950/90 px-1 py-0.2 font-bold text-amber-200 cursor-help"
                                    >
                                      <CargoIcon className="h-3 w-3" />
                                      {unit.cargo_assigned}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </motion.div>
                        ) : (
                          <div className="relative z-10 flex flex-1 items-center justify-center font-mono text-[10px] text-amber-100/45">
                            {isDeployTarget ? 'Place Here' : ''}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* CENTER: Minimal Tactical Lane Markers & Massed Fire Indicators */}
          <div
            data-testid="engagement-divider"
            className="flex h-full min-h-0 flex-col"
          >
            <div className="grid h-full min-h-0 grid-rows-3 gap-1.5 sm:gap-2">
              {LANES.map((lane) => {
                const count = combat.lane_fire_count[lane];
                const bonus = count >= 1 ? count * 2 : 0;
                return (
                  <div
                    key={lane}
                    data-testid={`engagement-lane-${lane}`}
                    className={`flex h-full min-h-0 flex-col items-center justify-center gap-0.5 rounded-md border px-0.5 py-0.5 text-center font-mono ${
                      mobile.isMobile
                        ? 'w-7 sm:w-9 text-[8.5px]'
                        : 'w-12 sm:w-14 px-1 py-1 text-[10px]'
                    } ${
                      count >= 1
                        ? 'border-amber-400/85 bg-amber-950/82 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.28)]'
                        : 'border-amber-100/20 bg-stone-950/65 text-amber-100/80'
                    }`}
                  >
                    <span className="font-bold tracking-wider">L{lane}</span>
                    {count >= 1 ? (
                      <>
                        <span className="text-[9px] uppercase text-amber-300">
                          MF ×{count}
                        </span>
                        <span className="rounded bg-amber-400 px-1 text-[9px] font-black text-stone-950">
                          +{bonus}
                        </span>
                      </>
                    ) : (
                      <span className="text-[9px] opacity-60">◄ ►</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* RIGHT: Enemy Raider 3x2 Formation (ROW_FRONT left facing Player, ROW_REAR right) */}
          <div
            data-testid="enemy-grid"
            className="flex h-full min-h-0 flex-col"
          >
            <div className="grid h-full min-h-0 grid-rows-3 gap-1.5 sm:gap-2">
              {LANES.map((lane) => (
                <div
                  key={lane}
                  data-testid={`enemy-lane-${lane}`}
                  className="grid h-full min-h-0 grid-cols-2 gap-1.5 sm:gap-2.5"
                >
                  {[ROW_FRONT, ROW_REAR].map((row) => {
                    const enemy = getEnemyUnitAt(combat, lane, row);
                    const def = enemy ? ENEMY_BY_ID.get(enemy.enemy_id) : null;
                    const isVehicle = def?.tags.includes('VEHICLE') ?? false;
                    const isTargetable = validEnemyTargets.some(
                      (t) => t.lane === lane && t.row === row,
                    );
                    const isArrowTarget =
                      targetingPreview?.targetSide === 'ENEMY' &&
                      targetingPreview.targetCoord?.lane === lane &&
                      targetingPreview.targetCoord?.row === row;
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
                      enemy !== null &&
                      logHighlightedUnitIds.has(enemy.instance_id);
                    const crossEffectLink =
                      enemy !== null
                        ? crossEffectByInstanceId.get(enemy.instance_id) ?? null
                        : null;

                    return (
                      <div
                        key={`${lane}-${row}`}
                        className="relative flex h-full min-h-0"
                        onMouseEnter={() => {
                          setHoveredEnemyTile({ lane, row });
                          if (enemy) {
                            setHoveredUnit({
                              side: 'ENEMY',
                              instanceId: enemy.instance_id,
                            });
                          }
                        }}
                        onMouseLeave={() => {
                          setHoveredEnemyTile((prev) =>
                            prev?.lane === lane && prev?.row === row
                              ? null
                              : prev,
                          );
                          if (enemy) {
                            setHoveredUnit((prev) =>
                              prev?.instanceId === enemy.instance_id
                                ? null
                                : prev,
                            );
                          }
                        }}
                      >
                        <TargetCornerBrackets
                          active={Boolean(
                            enemy && (isArrowTarget || (isTargetable && hoveredEnemyTile?.lane === lane && hoveredEnemyTile?.row === row)),
                          )}
                        />
                        <button
                          type="button"
                          data-testid={`enemy-tile-${lane}-${row}`}
                          disabled={
                            inputLocked ||
                            (!enemy && (!isTargetable || !isSelectedEnemyTargeting))
                          }
                          onPointerDown={(e) => {
                            if (enemy) {
                              startUnitLongPress('ENEMY', enemy.instance_id, e.pointerType);
                            }
                          }}
                          onPointerUp={clearLongPressTimer}
                          onPointerCancel={clearLongPressTimer}
                          onClick={() => handleEnemyTileClick(lane, row)}
                          className={`rth-contain-tile relative flex h-full min-h-0 w-full flex-col justify-between rounded-md text-left transition-colors ${
                            mobile.isMobile ? 'p-0.5' : 'p-1 sm:p-1.5'
                          } ${
                            isLogHighlighted
                              ? 'border-2 border-cyan-300 bg-cyan-950/35 ring-2 ring-cyan-400/70'
                              : crossEffectLink
                                ? 'border-2 border-teal-300 bg-teal-950/35 ring-2 ring-teal-400/70'
                                : isTargetable
                                  ? 'border-2 border-amber-400 bg-rose-950/40 ring-1 ring-amber-300/75 hover:bg-rose-900/50 cursor-pointer'
                                  : row === ROW_FRONT
                                    ? 'chalk-tile-base chalk-tile-front'
                                    : 'chalk-tile-base'
                          }`}
                        >
                          {/* Hand-Drawn Wax-Crayon Cell Border */}
                          {!isLogHighlighted &&
                            !crossEffectLink &&
                            !isTargetable && (
                              <CrayonTileFrame
                                isFront={row === ROW_FRONT}
                                seed={lane * 2 + row + 1}
                              />
                            )}

                          {/* Diegetic Status Overlays */}
                          <UnitStatusOverlay
                            side="ENEMY"
                            statuses={enemy?.status_effects ?? []}
                          />

                          {/* Top Row: Floating Enemy Intent + Statuses + Damage Preview */}
                          <div className="pointer-events-none absolute inset-x-1.5 top-1 z-20 flex items-start justify-between gap-1">
                            <div className="pointer-events-auto flex items-center gap-1">
                              {enemy && renderEnemyIntentBadge(enemy)}
                            </div>
                            <div className="pointer-events-auto flex items-center gap-1">
                              {isLogHighlighted && (
                                <span
                                  data-testid="log-highlight-badge"
                                  className="rounded bg-cyan-400 px-1 font-mono text-[9px] font-black text-stone-950"
                                >
                                  LOG
                                </span>
                              )}
                              {crossEffectLink && (
                                <span
                                  data-testid="aura-highlight-badge"
                                  className="rounded bg-teal-400 px-1 font-mono text-[9px] font-black text-stone-950"
                                >
                                  {crossEffectLink.label}
                                </span>
                              )}
                              {enemy && enemy.status_effects.length > 0 && (
                                <div
                                  data-testid={`unit-status-bar-${enemy.instance_id}`}
                                  className="flex flex-wrap items-center justify-end gap-1"
                                >
                                  {enemy.status_effects.map((st) => (
                                    <StatusBadge
                                      key={st.id}
                                      statusId={st.id}
                                      value={st.stacks}
                                      size="unit"
                                      tooltipAlign={tooltipAlign}
                                    />
                                  ))}
                                </div>
                              )}
                              {isTargetable && (
                                <span
                                  data-testid={`target-preview-${lane}-${row}`}
                                  className="rounded bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-black text-stone-950 shadow"
                                >
                                  {isPlayerFlankShot ? 'FLANK' : 'HIT'}
                                  {previewDmg
                                    ? ` -${previewDmg.totalDamage}`
                                    : ''}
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
                                      x: [0, 7, -7, 4, -4, 0],
                                    }
                                  : { x: 0 }
                              }
                              transition={{ duration: 0.28 }}
                              className="relative z-10 flex flex-1 min-h-0 flex-col items-center justify-end"
                            >
                              {/* Grounded Enemy Sprite */}
                              <div className="flex flex-1 min-h-0 items-center justify-center overflow-hidden">
                                <UnitSprite
                                  id={enemy.enemy_id}
                                  side="ENEMY"
                                  size="battle"
                                  compact={mobile.isMobile}
                                  isVehicle={isVehicle}
                                />
                              </div>

                              {/* Riveted Health Bar + Name + Armor/Shield */}
                              <div className="w-full space-y-0.5">
                                <DieselHealthBar
                                  current={enemy.current_hull}
                                  max={enemy.max_hull}
                                  shield={enemy.shield}
                                  side="ENEMY"
                                  previewDamage={previewDmg?.totalDamage ?? 0}
                                  compact={mobile.isMobile}
                                />
                                <div className="flex items-center justify-between gap-0.5 sm:gap-1">
                                  <span
                                    className={`truncate rounded bg-stone-950/75 px-1 py-0.2 font-extrabold text-rose-100 [text-shadow:0_1px_2px_rgba(0,0,0,0.9)] ${
                                      mobile.isMobile
                                        ? 'text-[8.5px]'
                                        : 'px-1.5 text-[10px] sm:text-[11px]'
                                    }`}
                                  >
                                    {def.name}
                                  </span>
                                  <div
                                    className={`flex shrink-0 items-center font-mono ${
                                      mobile.isMobile
                                        ? 'gap-0.5 text-[8.5px]'
                                        : 'gap-1 text-[10px]'
                                    }`}
                                  >
                                    {(() => {
                                      const enemyEffectiveArmor =
                                        getEffectiveEnemyArmor(enemy);
                                      return (
                                        <span
                                          title={
                                            enemyEffectiveArmor !== enemy.armor
                                              ? `Armor ${enemyEffectiveArmor} (base ${enemy.armor})`
                                              : `Armor ${enemyEffectiveArmor}`
                                          }
                                          className={`inline-flex items-center gap-0.5 rounded border px-1 py-0.2 font-bold ${
                                            enemy.status_effects.some(
                                              (s) => s.id === 'SHREDDED',
                                            )
                                              ? 'border-orange-500 bg-orange-950/90 text-orange-200'
                                              : 'border-stone-500 bg-stone-900/90 text-stone-100'
                                          }`}
                                        >
                                          <ArmorPlateIcon className="h-3 w-3" />
                                          {enemyEffectiveArmor}
                                        </span>
                                      );
                                    })()}
                                    {enemy.shield > 0 && (
                                      <StatusBadge
                                        statusId="SHIELD"
                                        value={enemy.shield}
                                        compact
                                        tooltipAlign={tooltipAlign}
                                      />
                                    )}
                                  </div>
                                </div>
                              </div>
                            </motion.div>
                          ) : (
                            <div className="relative z-10 flex flex-1 items-center justify-center font-mono text-[10px] text-amber-100/35" />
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
      </div>

      {/* FLOATING COLLAPSIBLE COMBAT LOG DRAWER (Fixed on right below Log button — never shifts board or clips) */}
      {logExpanded && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setLogExpanded(false)}
            className="fixed inset-0 z-30"
          />
          <div
            className={`fixed right-2 sm:right-4 z-40 w-[340px] max-w-[94vw] ${
              mobile.isMobile ? 'top-16' : 'top-28'
            }`}
          >
          <section
            data-testid="combat-log-section"
            className="panel-riveted rounded-lg p-2.5 shadow-2xl"
          >
            {hoveredLogMeta && !mobile.isMobile && (
              <div
                role="tooltip"
                data-testid="combat-log-tooltip"
                className="pointer-events-none absolute right-full top-0 z-50 mr-2 w-80 rounded-md border border-cyan-500/80 bg-stone-950/98 p-2.5 text-xs text-stone-200 shadow-2xl"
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
              {hoveredLogMeta.affectedUnits.length > 0 && (
                <div className="mt-1.5 space-y-1">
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
                        {u.name} (L{u.coord.lane}·
                        {u.coord.row === ROW_FRONT ? 'F' : 'R'})
                      </span>
                      <span className="text-stone-300">
                        {u.alive
                          ? `HP ${u.currentHull}/${u.maxHull} · ARM ${u.armor}`
                          : 'DESTROYED'}
                      </span>
                    </div>
                  ))}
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

          <div className="mb-1 flex items-center justify-between border-b border-stone-700 pb-1">
            <h4 className="stencil-heading text-[11px] font-bold text-amber-300">
              Combat Log
            </h4>
            <button
              type="button"
              onClick={() => setLogExpanded(false)}
              className="font-mono text-xs text-stone-400 hover:text-amber-200 cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div className="rth-scroll rth-touch-scroll max-h-44 sm:max-h-48 overflow-y-auto space-y-1 font-mono text-[11px] text-stone-300">
            {recentLogs.map((entry, idx) => {
              const isSelectedEntry = selectedLogIndex === idx;
              return (
                <div key={idx}>
                  <button
                    type="button"
                    data-testid={`combat-log-entry-${idx}`}
                    onMouseEnter={() => setHoveredLogIndex(idx)}
                    onMouseLeave={() => setHoveredLogIndex(null)}
                    onClick={() =>
                      setSelectedLogIndex((prev) => (prev === idx ? null : idx))
                    }
                    className={`w-full text-left cursor-help rounded px-1.5 py-0.5 hover:bg-stone-800/90 hover:text-amber-100 ${
                      isSelectedEntry ? 'bg-cyan-950/60 text-cyan-200' : ''
                    }`}
                  >
                    {formatCombatLogEntry(entry)}
                  </button>
                  {mobile.isMobile && isSelectedEntry && hoveredLogMeta && (
                    <div
                      data-testid="combat-log-inline-detail"
                      className="mt-1 mb-1.5 rounded border border-cyan-500/70 bg-stone-950/95 p-2 text-[10.5px] font-sans text-stone-200 space-y-1"
                    >
                      {hoveredLogMeta.cardName && hoveredLogMeta.cardDescription && (
                        <div className="text-amber-200">
                          <strong>{hoveredLogMeta.cardName}:</strong>{' '}
                          {hoveredLogMeta.cardDescription}
                        </div>
                      )}
                      {hoveredLogMeta.affectedUnits.map((u) => (
                        <div
                          key={u.instanceId}
                          className="flex justify-between font-mono text-[10px]"
                        >
                          <span
                            className={
                              u.side === 'PLAYER' ? 'text-sky-300' : 'text-rose-300'
                            }
                          >
                            {u.name} (L{u.coord.lane}·
                            {u.coord.row === ROW_FRONT ? 'F' : 'R'})
                          </span>
                          <span>
                            {u.alive ? `HP ${u.currentHull}/${u.maxHull}` : 'DEAD'}
                          </span>
                        </div>
                      ))}
                      {hoveredLogMeta.mentionedStatuses.map((statusId) => {
                        const def = STATUS_EFFECT_REGISTRY[statusId];
                        return (
                          <div key={statusId} className="text-stone-300">
                            <strong className="text-amber-300">{def.name}:</strong>{' '}
                            {def.description}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          </section>
          </div>
        </>
      )}

      {/* REQUISITION ORDER INTERACTIVE DISCARD PICKER */}
      {pendingDiscardCardId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div
            data-testid="discard-picker-modal"
            className="w-full max-w-md rounded-lg border border-amber-500/80 bg-stone-900 p-4 shadow-2xl space-y-3"
          >
            <header className="border-b border-stone-800 pb-2">
              <h3 className="text-sm font-bold text-amber-300">
                Requisition Order — Choose 1 Card to Discard
              </h3>
              <p className="text-xs text-stone-400">
                Discarding an Overheat or Gridlock grants +1 CP.
              </p>
            </header>
            <div className="grid max-h-60 gap-1.5 overflow-y-auto">
              {combat.hand
                .filter((c) => c.instance_id !== pendingDiscardCardId)
                .map((c) => {
                  const baseDef = CARD_BY_ID.get(c.card_id);
                  const effDef = baseDef
                    ? getEffectiveCardDef(baseDef, c.upgraded)
                    : null;
                  const grantsBonusCp =
                    c.card_id === 'card_overheat' ||
                    c.card_id === 'card_gridlock';
                  return (
                    <button
                      key={c.instance_id}
                      type="button"
                      data-testid={`discard-pick-${c.card_id}`}
                      onClick={() => {
                        soundManager.play('card_play');
                        setPendingDiscardCardId(null);
                        playSelectedCard({
                          discardCardInstanceId: c.instance_id,
                        });
                        setSelectedMoverId(null);
                        setSelectedSourceUnitId(null);
                        setHoveredCardInstanceId(null);
                      }}
                      className={`flex items-center justify-between rounded border px-3 py-2 text-left text-xs transition cursor-pointer ${
                        grantsBonusCp
                          ? 'border-emerald-500/80 bg-emerald-950/40 text-emerald-100 hover:border-emerald-300'
                          : 'border-stone-700 bg-stone-950 text-stone-200 hover:border-amber-400'
                      }`}
                    >
                      <span className="font-bold">
                        {effDef?.name ?? c.card_id}
                        {c.upgraded ? '+' : ''}
                      </span>
                      {grantsBonusCp ? (
                        <span className="rounded bg-emerald-600/30 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                          +1 CP BONUS
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] text-stone-400">
                          {effDef?.cp_cost ?? '—'} CP
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
            <button
              type="button"
              onClick={() => setPendingDiscardCardId(null)}
              className="w-full rounded border border-stone-700 bg-stone-800 py-1.5 text-xs font-semibold text-stone-300 hover:bg-stone-700 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* BOTTOM COMMAND DOCK: CP Pressure Gauge + Draw Pile | Fanned/Swipeable Card Hand | End Turn + Discard Pile */}
      <footer
        className={`safe-area-bottom relative z-30 mx-auto flex w-full max-w-[1860px] shrink-0 ${
          mobile.isMobilePortrait
            ? 'flex-wrap items-center justify-between gap-1.5 px-1.5 pb-1.5 pt-0.5'
            : mobile.isMobile
              ? 'items-end justify-between gap-1.5 px-1.5 pb-1 pt-0'
              : 'items-end justify-between gap-2 px-3 pb-2 pt-0 sm:px-6'
        }`}
      >
        {/* BOTTOM-LEFT: Draw Stack + Brass Command Point Pressure Gauge */}
        <div
          className={`relative z-40 flex items-end shrink-0 ${
            mobile.isMobilePortrait
              ? 'order-2 gap-2'
              : mobile.isMobile
                ? 'gap-1.5'
                : 'gap-2.5 sm:gap-3.5'
          }`}
        >
          {/* Draw Pile Corner Anchor (Clickable) */}
          <button
            type="button"
            data-testid="draw-pile-counter"
            onClick={() => {
              soundManager.play('ui_click');
              setOpenPile((prev) => (prev === 'DRAW' ? null : 'DRAW'));
            }}
            title={`View Draw Pile (${combat.draw_pile.length} cards)`}
            className={`panel-riveted relative flex flex-col items-center justify-center rounded-md transition hover:border-amber-300 hover:brightness-115 cursor-pointer ${
              mobile.isMobile ? 'h-10 w-10' : 'h-12 w-12 sm:h-14 sm:w-14'
            }`}
          >
            <DeckStackIcon className={mobile.isMobile ? 'h-4 w-4' : 'h-5 w-5'} />
            <span className="font-mono text-[7.5px] sm:text-[8px] font-bold uppercase tracking-wider text-amber-200/80">
              Draw
            </span>
            <span className="absolute -bottom-1 -right-1 flex h-4 min-w-4 sm:h-5 sm:min-w-5 items-center justify-center rounded-full border border-amber-300 bg-rose-900 px-1 font-mono text-[10px] sm:text-[11px] font-black text-white shadow">
              {combat.draw_pile.length}
            </span>
          </button>

          {/* Brass Pressure Gauge CP Dial */}
          <div
            data-testid="cp-counter"
            title={`Command Points: ${combat.cp} / ${combat.max_cp}`}
            className={`relative flex items-center justify-center rounded-full border-[#9f793c] bg-stone-900 p-1 shadow-[0_8px_22px_rgba(0,0,0,0.75)] ring-2 ring-[#2a1f14] ${
              mobile.isMobile
                ? 'h-[52px] w-[52px] border-[3px]'
                : 'h-[74px] w-[74px] sm:h-[86px] sm:w-[86px] border-[5px]'
            }`}
          >
            <div
              className={`flex h-full w-full flex-col items-center justify-center rounded-full border-2 border-[#3c2d19] ${
                combat.cp > 0 ? 'cp-gauge-dial' : 'cp-gauge-dial-empty'
              }`}
            >
              <span
                className={`font-mono font-black leading-none text-amber-50 [text-shadow:0_2px_4px_rgba(0,0,0,0.9)] ${
                  mobile.isMobile ? 'text-sm' : 'text-lg sm:text-2xl'
                }`}
              >
                {combat.cp}/{combat.max_cp}
              </span>
              <span
                className={`mt-0.5 font-mono font-bold uppercase tracking-widest text-amber-200/80 ${
                  mobile.isMobile ? 'text-[7.5px]' : 'text-[9px]'
                }`}
              >
                CP
              </span>
            </div>
          </div>
        </div>

        {/* BOTTOM-CENTER: Fanned / Horizontally Swipeable Tactical Hand (or Deployment Prompt) */}
        <div
          className={`flex min-w-0 items-end justify-center ${
            mobile.isMobilePortrait
              ? 'order-1 w-full px-0'
              : 'flex-1 px-0.5 sm:px-1'
          }`}
        >
          {isDeployment ? (
            <div
              data-testid="deployment-banner"
              className={`panel-riveted flex flex-wrap items-center justify-center gap-2 rounded-lg text-center text-amber-100 ${
                mobile.isMobile
                  ? 'mb-0.5 px-2.5 py-1.5 text-[10px]'
                  : 'mb-2 px-5 py-3 text-xs'
              }`}
            >
              <span>
                {combat.pending_enemy_ambush && (
                  <strong className="mr-1 text-rose-300">AMBUSH:</strong>
                )}
                {selectedDeployUnitId
                  ? `Tap any Player tile to swap ${
                      UNIT_BY_ID.get(
                        combat.player_units.find(
                          (u) => u.instance_id === selectedDeployUnitId,
                        )?.unit_id ?? '',
                      )?.name ?? 'unit'
                    }.`
                  : 'Tap or drag units above to adjust formation, then tap Fight!'}
              </span>
              {selectedDeployUnitId && (
                <button
                  type="button"
                  onClick={() => setSelectedDeployUnitId(null)}
                  className="rounded border border-emerald-500 px-2 py-0.5 text-[10px] font-bold text-emerald-200"
                >
                  Cancel
                </button>
              )}
            </div>
          ) : (
            <div
              data-testid="card-hand-fan"
              className={
                mobile.isMobile
                  ? 'rth-touch-scroll flex w-full items-end justify-start overflow-x-auto px-2 pb-1 pt-1.5'
                  : `flex items-end justify-center pb-0.5 pt-2.5 ${handOverlapClass}`
              }
            >
              <div
                className={
                  mobile.isMobile
                    ? 'mx-auto flex w-max items-end gap-2 px-1'
                    : 'contents'
                }
              >
              <AnimatePresence mode="popLayout">
                {combat.hand.map((cardInst, idx) => {
                  const baseDef = CARD_BY_ID.get(cardInst.card_id);
                  if (!baseDef) {
                    return null;
                  }
                  const def = getEffectiveCardDef(baseDef, cardInst.upgraded);
                  const isSelected =
                    selectedCardInstanceId === cardInst.instance_id;
                  const isHovered =
                    hoveredCardInstanceId === cardInst.instance_id;
                  const baseValidation = canPlayCard(
                    combat,
                    cardInst.instance_id,
                  );

                  // Dynamically preview CP/resource costs based on selected & hovered player unit
                  const hoveredPlayerUnit =
                    hoveredUnit?.side === 'PLAYER'
                      ? combat.player_units.find(
                          (u) =>
                            u.instance_id === hoveredUnit.instanceId &&
                            u.current_hull > 0,
                        ) ?? null
                      : null;

                  let previewValidation = baseValidation;
                  if (isMovementCard(def)) {
                    if (isSelected && activeMover) {
                      const canPreviewSwap =
                        hoveredPlayerUnit !== null &&
                        hoveredPlayerUnit.instance_id !==
                          activeMover.instance_id &&
                        def.effects.some((e) => e.type === 'SWAP') &&
                        isAdjacentIncludingDiagonal(
                          activeMover.position,
                          hoveredPlayerUnit.position,
                        );
                      previewValidation = canPlayCard(
                        combat,
                        cardInst.instance_id,
                        canPreviewSwap && hoveredPlayerUnit
                          ? {
                              sourceUnitId: activeMover.instance_id,
                              targetUnitId: activeMover.instance_id,
                              destinationTile: {
                                lane: hoveredPlayerUnit.position.lane,
                                row: hoveredPlayerUnit.position.row,
                              },
                            }
                          : {
                              sourceUnitId: activeMover.instance_id,
                              targetUnitId: activeMover.instance_id,
                            },
                      );
                    } else if (
                      hoveredPlayerUnit &&
                      (def.unit_tag === 'UNIVERSAL' ||
                        doesUnitMatchCard(hoveredPlayerUnit, def))
                    ) {
                      previewValidation = canPlayCard(
                        combat,
                        cardInst.instance_id,
                        {
                          sourceUnitId: hoveredPlayerUnit.instance_id,
                          targetUnitId: hoveredPlayerUnit.instance_id,
                        },
                      );
                    }
                  } else if (isSelected && activeSourceUnit) {
                    previewValidation = canPlayCard(
                      combat,
                      cardInst.instance_id,
                      { sourceUnitId: activeSourceUnit.instance_id },
                    );
                  } else if (
                    !isSelected &&
                    hoveredPlayerUnit &&
                    doesUnitMatchCard(hoveredPlayerUnit, def)
                  ) {
                    previewValidation = canPlayCard(
                      combat,
                      cardInst.instance_id,
                      { sourceUnitId: hoveredPlayerUnit.instance_id },
                    );
                  }

                  const disabled = !baseValidation.valid || inputLocked;
                  const matchingUnits = getMatchingUnitNames(
                    def.unit_tag,
                    combat.player_units,
                    def.unit_id,
                  );
                  const effectiveCp =
                    def.cp_cost === null
                      ? null
                      : (previewValidation.effectiveCpCost ??
                        baseValidation.effectiveCpCost ??
                        def.cp_cost);
                  const effectiveAmmo =
                    previewValidation.effectiveResourceCost?.ammo ??
                    baseValidation.effectiveResourceCost?.ammo ??
                    def.resource_cost.ammo ??
                    0;

                  const cardDraggable = isDragToUnitCard(def);
                  const cardNeedsCheckmark = needsCheckmarkConfirm(def);
                  const disabledReasonText = !baseValidation.valid
                    ? formatValidationReason(baseValidation.reason)
                    : undefined;

                  return (
                    <TacticalCard
                      key={cardInst.instance_id}
                      def={def}
                      upgraded={cardInst.upgraded}
                      effectiveCpCost={effectiveCp}
                      effectiveAmmoCost={effectiveAmmo}
                      matchingUnits={matchingUnits}
                      isSelected={isSelected}
                      isHovered={isHovered}
                      disabled={disabled}
                      disabledReason={disabledReasonText}
                      fanIndex={idx}
                      fanTotal={combat.hand.length}
                      compact={mobile.isCompactHeight}
                      draggable={cardDraggable}
                      isDragging={draggingCardInstanceId === cardInst.instance_id}
                      showConfirmCheckmark={cardNeedsCheckmark}
                      onSelect={() => handleCardClick(cardInst.instance_id)}
                      onDisabledTap={() => {
                        if (disabledReasonText) {
                          soundManager.play('ui_click');
                          setDisabledToast(`${def.name}: ${disabledReasonText}`);
                        }
                      }}
                      onConfirmActivate={handleConfirmActivateSelectedCard}
                      onTouchDragStart={(cx, cy) =>
                        handleCardTouchDragStart(
                          cardInst.instance_id,
                          `${def.name}${cardInst.upgraded ? '+' : ''}`,
                          effectiveCp === null ? '—' : `${effectiveCp}`,
                          cx,
                          cy,
                        )
                      }
                      onTouchDragMove={handleCardTouchDragMove}
                      onTouchDragEnd={(cx, cy) =>
                        handleCardTouchDragEnd(cardInst.instance_id, cx, cy)
                      }
                      onTouchDragCancel={handleCardTouchDragCancel}
                      onDragStart={(e) => {
                        if (disabled || !cardDraggable) {
                          e.preventDefault();
                          return;
                        }
                        e.dataTransfer.setData('text/plain', cardInst.instance_id);
                        e.dataTransfer.effectAllowed = 'move';
                        selectCard(cardInst.instance_id);
                        setSelectedMoverId(null);
                        setSelectedSourceUnitId(null);
                        setDraggingCardInstanceId(cardInst.instance_id);
                      }}
                      onDragEnd={() => {
                        setDraggingCardInstanceId(null);
                        setDragOverTileKey(null);
                      }}
                      onHoverStart={() => {
                        if (mobile.isTouchDevice || mobile.isMobile) {
                          return;
                        }
                        setHoveredCardInstanceId(cardInst.instance_id);
                        if (!disabled) {
                          soundManager.play('card_hover');
                        }
                      }}
                      onHoverEnd={() => {
                        setHoveredCardInstanceId((prev) =>
                          prev === cardInst.instance_id ? null : prev,
                        );
                      }}
                    />
                  );
                })}
              </AnimatePresence>
              </div>
            </div>
          )}
        </div>

        {/* BOTTOM-RIGHT: Riveted End Turn / Start Battle Plate + Discard Stack */}
        <div
          className={`relative z-40 flex items-end shrink-0 ${
            mobile.isMobilePortrait
              ? 'order-3 gap-2'
              : mobile.isMobile
                ? 'gap-1.5'
                : 'gap-2.5 sm:gap-3.5'
          }`}
        >
          {isDeployment ? (
            <button
              type="button"
              data-testid="confirm-deployment-btn"
              onClick={() => {
                soundManager.play('turn_bell');
                setSelectedDeployUnitId(null);
                confirmCombatDeployment();
              }}
              className={`panel-chamfer border-2 border-emerald-300 bg-gradient-to-b from-emerald-600 to-emerald-800 font-black uppercase tracking-wider text-stone-950 shadow-[0_6px_18px_rgba(0,0,0,0.65)] transition hover:brightness-110 active:translate-y-0.5 cursor-pointer ${
                mobile.isMobile
                  ? 'px-3 py-2 text-xs'
                  : 'px-5 py-3 text-sm sm:text-base'
              }`}
            >
              {mobile.isMobile ? 'Fight!' : 'Start Battle'}
            </button>
          ) : (
            <button
              type="button"
              data-testid="end-turn-btn"
              disabled={combat.phase !== 'PLAYER_TURN' || inputLocked}
              onClick={() => {
                soundManager.play('turn_bell');
                setLogExpanded(false);
                setInspectedUnit(null);
                endCombatTurn();
              }}
              className={`panel-chamfer border-2 border-[#c29b59] bg-gradient-to-b from-[#3d4d59] via-[#2b3640] to-[#1b2229] font-black uppercase tracking-wider text-amber-100 shadow-[0_6px_18px_rgba(0,0,0,0.7)] transition hover:border-amber-300 hover:brightness-115 active:translate-y-0.5 disabled:opacity-45 cursor-pointer ${
                mobile.isMobile
                  ? 'px-3 py-2 text-xs'
                  : 'px-5 py-3 text-sm sm:text-base'
              }`}
            >
              End Turn
            </button>
          )}

          {/* Discard Pile Corner Anchor (Clickable) */}
          <button
            type="button"
            data-testid="discard-pile-counter"
            onClick={() => {
              soundManager.play('ui_click');
              setOpenPile((prev) => (prev === 'DISCARD' ? null : 'DISCARD'));
            }}
            title={`View Discard Pile (${combat.discard_pile.length} · Exhaust: ${combat.exhaust_pile.length})`}
            className={`panel-riveted relative flex flex-col items-center justify-center rounded-md transition hover:border-amber-300 hover:brightness-115 cursor-pointer ${
              mobile.isMobile ? 'h-10 w-10' : 'h-12 w-12 sm:h-14 sm:w-14'
            }`}
          >
            <DeckStackIcon className={`${mobile.isMobile ? 'h-4 w-4' : 'h-5 w-5'} opacity-80`} />
            <span className="font-mono text-[7.5px] sm:text-[8px] font-bold uppercase tracking-wider text-amber-200/80">
              {mobile.isMobile ? 'Disc' : 'Discard'}
            </span>
            <span className="absolute -bottom-1 -left-1 flex h-4 min-w-4 sm:h-5 sm:min-w-5 items-center justify-center rounded-full border border-amber-300 bg-rose-900 px-1 font-mono text-[10px] sm:text-[11px] font-black text-white shadow">
              {combat.discard_pile.length}
            </span>
          </button>
        </div>
      </footer>

      {/* Draw / Discard Pile Viewer Modal */}
      {openPile && (
        <div
          data-testid="pile-viewer-modal"
          onClick={() => setOpenPile(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="panel-riveted flex max-h-[82vh] w-full max-w-3xl flex-col rounded-lg border border-amber-700/70 bg-stone-950/95 p-4 text-stone-100 shadow-2xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800 pb-3">
              <div>
                <h3 className="stencil-heading text-base font-bold text-amber-200">
                  {openPile === 'DRAW'
                    ? `Draw Pile (${combat.draw_pile.length})`
                    : `Discard Pile (${combat.discard_pile.length})`}
                </h3>
                <p className="font-mono text-[11px] text-stone-400">
                  {openPile === 'DRAW'
                    ? 'Cards remaining in draw pile (sorted alphabetically — actual draw order is shuffled).'
                    : `Cards in discard pile (most recently discarded first). Exhausted this combat: ${combat.exhaust_pile.length}.`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="pile-tab-draw"
                  onClick={() => setOpenPile('DRAW')}
                  className={`rounded border px-2.5 py-1 font-mono text-xs font-bold transition cursor-pointer ${
                    openPile === 'DRAW'
                      ? 'border-amber-400 bg-amber-950/60 text-amber-200'
                      : 'border-stone-700 bg-stone-900 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  Draw ({combat.draw_pile.length})
                </button>
                <button
                  type="button"
                  data-testid="pile-tab-discard"
                  onClick={() => setOpenPile('DISCARD')}
                  className={`rounded border px-2.5 py-1 font-mono text-xs font-bold transition cursor-pointer ${
                    openPile === 'DISCARD'
                      ? 'border-amber-400 bg-amber-950/60 text-amber-200'
                      : 'border-stone-700 bg-stone-900 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  Discard ({combat.discard_pile.length})
                </button>
                <button
                  type="button"
                  data-testid="close-pile-viewer-btn"
                  onClick={() => setOpenPile(null)}
                  className="rounded border border-stone-700 bg-stone-900 px-2.5 py-1 font-mono text-xs text-stone-300 hover:border-amber-500 hover:text-amber-200 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="mt-3 overflow-y-auto pr-1">
              {(() => {
                const pileCards =
                  openPile === 'DRAW'
                    ? [...combat.draw_pile].sort((a, b) => {
                        const nameA = CARD_BY_ID.get(a.card_id)?.name ?? a.card_id;
                        const nameB = CARD_BY_ID.get(b.card_id)?.name ?? b.card_id;
                        return nameA.localeCompare(nameB);
                      })
                    : [...combat.discard_pile].reverse();

                if (pileCards.length === 0) {
                  return (
                    <div className="rounded border border-stone-800 bg-stone-900/50 py-10 text-center font-mono text-xs text-stone-400">
                      No cards currently in {openPile === 'DRAW' ? 'draw' : 'discard'} pile.
                    </div>
                  );
                }

                return (
                  <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                    {pileCards.map((cardInst) => {
                      const def = CARD_BY_ID.get(cardInst.card_id);
                      if (!def) {
                        return null;
                      }
                      const tagStyle = CARD_UNIT_TAG_STYLES[def.unit_tag];
                      const matching = getMatchingUnitNames(
                        def.unit_tag,
                        combat.player_units,
                        def.unit_id,
                      );
                      return (
                        <div
                          key={cardInst.instance_id}
                          data-testid={`pile-card-${def.id}`}
                          className={`flex flex-col justify-between rounded-md border border-stone-800 bg-stone-900/80 p-2.5 text-left ${tagStyle.accentBorderClass}`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-1">
                              <span className="text-xs font-bold text-stone-100">
                                {def.name}
                              </span>
                              <span className="shrink-0 rounded bg-amber-600/30 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                                {def.cp_cost === null ? '—' : `${def.cp_cost} CP`}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
                              <span
                                className={`rounded px-1.5 py-0.5 font-bold ${tagStyle.badgeClass}`}
                              >
                                {tagStyle.icon} {tagStyle.label}
                              </span>
                              {def.resource_cost.ammo && (
                                <span className="rounded bg-sky-950 px-1 py-0.5 text-sky-300">
                                  {def.resource_cost.ammo} Ammo
                                </span>
                              )}
                              {def.resource_cost.fuel && (
                                <span className="rounded bg-orange-950 px-1 py-0.5 text-orange-300">
                                  {def.resource_cost.fuel} Fuel
                                </span>
                              )}
                            </div>
                            <div className="truncate font-mono text-[10px] text-stone-400">
                              {matching.length > 0
                                ? `Unit: ${matching.join(', ')}`
                                : 'No matching unit'}
                            </div>
                            <CardDescription text={def.description} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
