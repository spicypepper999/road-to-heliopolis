import { create } from 'zustand';
import {
  CARD_BY_ID,
  ENCOUNTER_BY_ID,
  EVENT_BY_ID,
  MOD_BY_ID,
  RELICS,
  UNIT_BY_ID,
  UNITS,
} from '../data';
import {
  canPlayCard,
  confirmDeployment,
  createSeededRng,
  endPlayerTurn,
  initCombat,
  playCard,
  pruneDeadUnitCards,
  repositionDeploymentUnit,
  type CombatState,
  type PlayCardOptions,
} from '../engine/combat';
import {
  applyBivouacAction,
  applyCombatRewards,
  applyPostCombatUnitPassives,
  buySettlementCard,
  buySettlementMod,
  buySettlementSupply,
  calculateCombatRewards,
  createSettlementState,
  hireSettlementUnit,
  installModOnUnit,
  raidSettlement,
  repairUnitAtSettlement,
  resolveEventChoice,
  rollEventCardDraft,
  rollEventModDraft,
  sellCargoEmergency,
  travelAlongEdge,
  type BivouacAction,
  type CombatRewardBundle,
  type EventResolutionOptions,
  type SettlementState,
} from '../engine/economy';
import {
  generateSectorMap,
  getMapNode,
  resolveNodeEntry,
  type MapEdge,
  type SectorMap,
} from '../engine/map';
import type {
  CardInstance,
  GridCoordinate,
  RelativeTileCoordinate,
  RunState,
  SectorNumber,
  UnitInstance,
} from '../types';

const DEFAULT_LEAGUE_FORMATION: Record<string, GridCoordinate> = {
  unit_lg_halftrack: { side: 'PLAYER', lane: 1, row: 0 },
  unit_lg_rifles: { side: 'PLAYER', lane: 0, row: 0 },
  unit_lg_mortar: { side: 'PLAYER', lane: 0, row: 1 },
  unit_lg_hauler: { side: 'PLAYER', lane: 1, row: 1 },
};

export function createInitialLeagueRunState(): RunState {
  const starterUnits = UNITS.filter(
    (unit) => unit.faction_id === 'faction_league' && unit.is_starter,
  );

  const roster: UnitInstance[] = starterUnits.map((unit, index) => {
    const position: GridCoordinate = DEFAULT_LEAGUE_FORMATION[unit.id] ?? {
      side: 'PLAYER',
      lane: (index % 3) as 0 | 1 | 2,
      row: (Math.floor(index / 3) % 2) as 0 | 1,
    };

    return {
      instance_id: `${unit.id}_${index + 1}`,
      unit_id: unit.id,
      current_hull: unit.max_hull,
      max_hull: unit.max_hull,
      armor: unit.armor,
      shield: 0,
      position,
      mod_id: null,
      status_effects: [],
      cargo_assigned: unit.cargo_capacity ?? 0,
      cargo_threshold_triggered: false,
    };
  });

  const deck: CardInstance[] = [];
  let cardSerial = 1;
  // Every starter unit brings its 3 default cards
  for (const unit of starterUnits) {
    for (const cardId of unit.default_cards) {
      deck.push({
        instance_id: `${cardId}_${cardSerial}`,
        card_id: cardId,
        upgraded: false,
      });
      cardSerial += 1;
    }
  }
  // Plus 1 UNIVERSAL Shift Formation card for tactical repositioning from Turn 1
  deck.push({
    instance_id: `card_lg_shift_${cardSerial}`,
    card_id: 'card_lg_shift',
    upgraded: false,
  });

  const starterRelics = RELICS.filter(
    (relic) => relic.faction_id === 'faction_league' && relic.is_starter,
  ).map((relic) => relic.id);

  return {
    faction_id: 'faction_league',
    sector: 1,
    current_node_id: 's1_start',
    phase: 'MAP_NAVIGATION',
    max_cp: 3,
    resources: {
      scrap: 60,
      fuel: 20,
      supplies: 16,
      ammo: 12,
      cargo: 4,
      max_cargo: 4,
      bounty: 0,
    },
    roster,
    deck,
    relics: starterRelics,
    score_log: [],
  };
}

export interface CampaignStats {
  sectors_cleared: number;
  skirmishes_won: number;
  elites_won: number;
  bosses_won: number;
  escapes_used: number;
}

export interface GameStoreState {
  seed: number;
  rngStep: number;
  run: RunState;
  sectorMap: SectorMap;
  visitedNodeIds: string[];
  visitedEdgeIds: string[];
  visitedEventIds: string[];
  lastEncounterId: string | null;
  lastEdge: MapEdge | null;
  combat: CombatState | null;
  combatEventBatchId: number;
  selectedCardInstanceId: string | null;
  settlement: SettlementState | null;
  activeEventId: string | null;
  lastEventSummary: string | null;
  pendingModDraftIds: string[] | null;
  pendingRewards: CombatRewardBundle | null;
  pendingDoubleScrapAndFuel: boolean;
  stats: CampaignStats;
  statusBanner: string | null;

  resetRun: (seed?: number) => void;
  getAvailableEdges: () => MapEdge[];
  travelToNode: (edge: MapEdge) => void;
  repositionUnitInDeployment: (
    unitInstanceId: string,
    destination: RelativeTileCoordinate,
  ) => void;
  confirmCombatDeployment: () => void;
  selectCard: (cardInstanceId: string | null) => void;
  playSelectedCard: (options?: PlayCardOptions) => void;
  endCombatTurn: () => void;
  finalizeCombatOutcome: () => void;
  claimCombatRewards: (
    selectedCardId: string | 'SKIP',
    modTargetUnitId?: string | 'SKIP',
  ) => void;

  buySupply: (resource: 'fuel' | 'supplies' | 'ammo', qty?: number) => void;
  repairUnit: (unitInstanceId: string, steps?: number) => void;
  buyCard: (cardId: string) => void;
  buyMod: (modId: string, unitInstanceId: string) => void;
  hireUnit: (position: RelativeTileCoordinate) => void;
  sellCargo: () => void;
  raidCurrentSettlement: () => void;
  leaveSettlement: () => void;

  chooseEventOption: (
    choiceId: string,
    options?: EventResolutionOptions,
  ) => void;
  claimEventMod: (modId: string, targetUnitInstanceId: string) => void;
  skipEventMod: () => void;
  dismissEventSummary: () => void;

  chooseBivouacAction: (action: BivouacAction) => void;
}

export function generateRandomRunSeed(): number {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return ((buf[0] ?? 1) % 900_000_000) + 100_000_000;
  }
  return Math.floor(Math.random() * 900_000_000) + 100_000_000;
}

/**
 * Parses a user-entered custom seed string into a deterministic 32-bit unsigned
 * integer, or returns undefined when blank so the store falls back to a random seed.
 * Numeric strings (with optional leading `#`) preserve their exact uint32 value;
 * non-numeric strings are hashed deterministically via FNV-1a.
 */
export function parseRunSeed(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return undefined;
  }

  const withoutHash = trimmed.startsWith('#') ? trimmed.slice(1).trim() : trimmed;
  if (/^\d+$/.test(withoutHash)) {
    const parsed = Number(withoutHash);
    if (Number.isSafeInteger(parsed)) {
      return parsed >>> 0;
    }
  }

  // Deterministic 32-bit FNV-1a hash for alphanumeric or oversized seeds
  let hash = 0x811c9dc5;
  for (let i = 0; i < trimmed.length; i += 1) {
    hash ^= trimmed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function createInitialStoreSlice(seed = generateRandomRunSeed()) {
  const run = createInitialLeagueRunState();
  const sectorMap = generateSectorMap(1, seed);
  return {
    seed,
    rngStep: 1,
    run,
    sectorMap,
    visitedNodeIds: [] as string[],
    visitedEdgeIds: [] as string[],
    visitedEventIds: [] as string[],
    lastEncounterId: null as string | null,
    lastEdge: null as MapEdge | null,
    combat: null as CombatState | null,
    combatEventBatchId: 0,
    selectedCardInstanceId: null as string | null,
    settlement: null as SettlementState | null,
    activeEventId: null as string | null,
    lastEventSummary: null as string | null,
    pendingModDraftIds: null as string[] | null,
    pendingRewards: null as CombatRewardBundle | null,
    pendingDoubleScrapAndFuel: false,
    stats: {
      sectors_cleared: 0,
      skirmishes_won: 0,
      elites_won: 0,
      bosses_won: 0,
      escapes_used: 0,
    },
    statusBanner: null as string | null,
  };
}

function syncCombatOutcomeToRun(
  run: RunState,
  combat: CombatState,
  stats: CampaignStats,
  lastEdge: MapEdge | null,
  doubleScrapAndFuel: boolean,
  rngSeed: number,
): {
  run: RunState;
  stats: CampaignStats;
  pendingRewards: CombatRewardBundle | null;
  statusBanner: string;
} {
  // Sync surviving unit hull & combat resources back to persistent RunState
  const syncedRoster = run.roster.map((unit) => {
    const combatUnit = combat.player_units.find(
      (cu) => cu.instance_id === unit.instance_id,
    );
    if (!combatUnit) {
      return unit;
    }
    return {
      ...unit,
      current_hull: combatUnit.current_hull,
      position: { ...combatUnit.position },
      shield: 0,
      status_effects: [],
      cargo_assigned: combatUnit.cargo_assigned,
      cargo_threshold_triggered: false,
    };
  });

  const nextRoster =
    combat.phase === 'DEFEAT'
      ? syncedRoster
      : applyPostCombatUnitPassives(syncedRoster);

  const baseRun: RunState = {
    ...run,
    resources: { ...combat.resources },
    roster: nextRoster,
    deck: pruneDeadUnitCards(run.deck, nextRoster),
  };

  const isDefeat =
    combat.phase === 'DEFEAT' ||
    baseRun.resources.cargo <= 0 ||
    !nextRoster.some((u) => u.current_hull > 0);

  if (isDefeat) {
    return {
      run: { ...baseRun, phase: 'GAME_OVER' },
      stats,
      pendingRewards: null,
      statusBanner: 'Caravan destroyed — Run ended in defeat.',
    };
  }

  const encounter = ENCOUNTER_BY_ID.get(combat.encounter_id);
  const outcome =
    combat.phase === 'VICTORY_ESCAPED'
      ? 'VICTORY_ESCAPED'
      : 'VICTORY_ELIMINATION';

  const nextStats: CampaignStats = { ...stats };
  if (outcome === 'VICTORY_ESCAPED') {
    nextStats.escapes_used += 1;
  } else if (encounter) {
    if (encounter.node_type === 'NODE_SKIRMISH') {
      nextStats.skirmishes_won += 1;
    } else if (encounter.node_type === 'NODE_ELITE') {
      nextStats.elites_won += 1;
    } else if (encounter.node_type === 'NODE_BOSS') {
      nextStats.bosses_won += 1;
    }
  }

  const bountyCleared =
    outcome === 'VICTORY_ELIMINATION' &&
    combat.encounter_id === 'enc_el_bounty' &&
    baseRun.resources.bounty > 0;
  const postVictoryRun: RunState = bountyCleared
    ? {
        ...baseRun,
        resources: {
          ...baseRun.resources,
          bounty: Math.max(0, baseRun.resources.bounty - 1),
        },
      }
    : baseRun;

  const rewards = encounter
    ? calculateCombatRewards(
        postVictoryRun,
        encounter,
        outcome,
        combat.enemy_kill_log,
        createSeededRng(rngSeed),
        {
          incomingTerrain: lastEdge?.terrain,
          doubleScrapAndFuel,
        },
      )
    : null;

  return {
    run: { ...postVictoryRun, phase: 'POST_NODE_REWARDS' },
    stats: nextStats,
    pendingRewards: rewards,
    statusBanner:
      outcome === 'VICTORY_ESCAPED'
        ? 'Caravan escaped! Preserved hull and cargo (0 salvage).'
        : bountyCleared
          ? 'Bounty Hunters defeated! Bounty reduced by 1 — claim your salvage.'
          : 'Combat Victory! Claim your salvage and card draft.',
  };
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  ...createInitialStoreSlice(),

  resetRun: (seed?: number) => {
    set(createInitialStoreSlice(seed ?? generateRandomRunSeed()));
  },

  getAvailableEdges: () => {
    const { run, sectorMap } = get();
    if (run.current_node_id === `s${run.sector}_start`) {
      return sectorMap.entry_edges;
    }
    const current = getMapNode(sectorMap, run.current_node_id);
    return current?.outgoing_edges ?? [];
  },

  travelToNode: (edge: MapEdge) => {
    const state = get();
    if (state.run.phase !== 'MAP_NAVIGATION') {
      return;
    }

    const available = state.getAvailableEdges();
    if (!available.some((e) => e.id === edge.id)) {
      return;
    }

    const targetNode = getMapNode(state.sectorMap, edge.to_node_id);
    if (!targetNode) {
      return;
    }

    const rawTravelRes = travelAlongEdge(state.run, edge);
    const travelRes = {
      ...rawTravelRes,
      runState: {
        ...rawTravelRes.runState,
        deck: pruneDeadUnitCards(
          rawTravelRes.runState.deck,
          rawTravelRes.runState.roster,
        ),
      },
    };
    const nextRngStep = state.rngStep + 1;
    const rng = createSeededRng(state.seed + nextRngStep * 31);

    if (travelRes.runState.phase === 'GAME_OVER') {
      set({
        run: travelRes.runState,
        lastEdge: edge,
        rngStep: nextRngStep,
        statusBanner: 'Caravan lost during desert transit!',
      });
      return;
    }

    const entry = resolveNodeEntry(travelRes.runState, targetNode, rng, {
      incomingEdge: edge,
      visitedEventIds: state.visitedEventIds,
      lastEncounterId: state.lastEncounterId,
    });

    const upkeepNote = `Traveled via ${edge.terrain.replace('_', ' ')} (-${travelRes.upkeep.fuel_cost} Fuel, -${travelRes.upkeep.supply_cost} Supplies).`;
    const deficitNote =
      travelRes.fuel_deficit_triggered || travelRes.supply_deficit_triggered
        ? ' Deficit hull damage taken!'
        : '';

    const updatedRun: RunState = {
      ...travelRes.runState,
      phase: entry.next_phase,
    };

    const visitedNodeIds = [...state.visitedNodeIds, targetNode.id];
    const visitedEdgeIds = [...state.visitedEdgeIds, edge.id];

    if (entry.next_phase === 'COMBAT_STATE' && entry.encounter_id) {
      const combatState = initCombat(
        updatedRun,
        entry.encounter_id,
        createSeededRng(state.seed + nextRngStep * 97),
        { startInDeployment: true },
      );
      set({
        run: updatedRun,
        visitedNodeIds,
        visitedEdgeIds,
        lastEncounterId: entry.encounter_id,
        lastEdge: edge,
        rngStep: nextRngStep + 1,
        combat: combatState,
        selectedCardInstanceId: null,
        pendingDoubleScrapAndFuel: false,
        statusBanner: entry.bounty_ambush_triggered
          ? `${upkeepNote} BOUNTY HUNTER AMBUSH!${deficitNote}`
          : `${upkeepNote}${deficitNote}`,
      });
      return;
    }

    if (entry.next_phase === 'SETTLEMENT_STATE') {
      const settlement = createSettlementState(
        updatedRun,
        createSeededRng(state.seed + nextRngStep * 53),
      );
      set({
        run: updatedRun,
        visitedNodeIds,
        visitedEdgeIds,
        lastEdge: edge,
        rngStep: nextRngStep + 1,
        settlement,
        statusBanner: `${upkeepNote}${deficitNote}`,
      });
      return;
    }

    if (entry.next_phase === 'EVENT_STATE' && entry.event_id) {
      set({
        run: updatedRun,
        visitedNodeIds,
        visitedEdgeIds,
        visitedEventIds: [...state.visitedEventIds, entry.event_id],
        lastEdge: edge,
        rngStep: nextRngStep + 1,
        activeEventId: entry.event_id,
        lastEventSummary: null,
        statusBanner: `${upkeepNote}${deficitNote}`,
      });
      return;
    }

    // BIVOUAC_STATE
    set({
      run: updatedRun,
      visitedNodeIds,
      visitedEdgeIds,
      lastEdge: edge,
      rngStep: nextRngStep + 1,
      statusBanner: `${upkeepNote}${deficitNote}`,
    });
  },

  repositionUnitInDeployment: (unitInstanceId, destination) => {
    const state = get();
    if (!state.combat || state.combat.phase !== 'DEPLOYMENT') {
      return;
    }
    try {
      const nextCombat = repositionDeploymentUnit(
        state.combat,
        unitInstanceId,
        destination,
      );
      set({
        combat: nextCombat,
        combatEventBatchId: state.combatEventBatchId + 1,
        statusBanner: null,
      });
    } catch (err) {
      set({
        statusBanner:
          err instanceof Error ? err.message : 'Unable to reposition unit.',
      });
    }
  },

  confirmCombatDeployment: () => {
    const state = get();
    if (!state.combat || state.combat.phase !== 'DEPLOYMENT') {
      return;
    }
    const wasAmbush = Boolean(state.combat.pending_enemy_ambush);
    const nextRngStep = state.rngStep + 1;
    const nextCombat = confirmDeployment(
      state.combat,
      createSeededRng(state.seed + nextRngStep * 13),
    );
    // Persist the player's adjusted formation coordinates to RunState.roster
    const updatedRoster = state.run.roster.map((unit) => {
      const deployed = nextCombat.player_units.find(
        (u) => u.instance_id === unit.instance_id,
      );
      return deployed ? { ...unit, position: { ...deployed.position } } : unit;
    });

    const isTerminal =
      nextCombat.phase === 'VICTORY_ELIMINATION' ||
      nextCombat.phase === 'VICTORY_ESCAPED' ||
      nextCombat.phase === 'DEFEAT';

    set({
      combat: nextCombat,
      combatEventBatchId:
        nextCombat.last_events.length > 0
          ? state.combatEventBatchId + 1
          : state.combatEventBatchId,
      run: { ...state.run, roster: updatedRoster },
      rngStep: nextRngStep,
      statusBanner: isTerminal
        ? nextCombat.phase === 'DEFEAT'
          ? 'Ambush overwhelmed the caravan...'
          : 'Hostiles eliminated!'
        : wasAmbush
          ? 'Raider ambush struck first — Turn 1 started.'
          : 'Formation confirmed — Turn 1 started.',
    });
  },

  selectCard: (cardInstanceId) => {
    set({ selectedCardInstanceId: cardInstanceId });
  },

  playSelectedCard: (options = {}) => {
    const state = get();
    if (!state.combat || !state.selectedCardInstanceId) {
      return;
    }

    const validation = canPlayCard(
      state.combat,
      state.selectedCardInstanceId,
      options,
    );
    if (!validation.valid) {
      set({ statusBanner: validation.reason ?? 'Cannot play that card.' });
      return;
    }

    const nextRngStep = state.rngStep + 1;
    const rng = createSeededRng(state.seed + nextRngStep * 17);
    const nextCombat = playCard(
      state.combat,
      state.selectedCardInstanceId,
      options,
      rng,
    );

    if (
      nextCombat.phase === 'VICTORY_ELIMINATION' ||
      nextCombat.phase === 'VICTORY_ESCAPED' ||
      nextCombat.phase === 'DEFEAT'
    ) {
      set({
        combat: nextCombat,
        combatEventBatchId: state.combatEventBatchId + 1,
        selectedCardInstanceId: null,
        rngStep: nextRngStep,
        statusBanner:
          nextCombat.phase === 'DEFEAT'
            ? 'Caravan destroyed...'
            : nextCombat.phase === 'VICTORY_ESCAPED'
              ? 'Convoy escaped!'
              : 'All hostiles eliminated!',
      });
      return;
    }

    set({
      combat: nextCombat,
      combatEventBatchId: state.combatEventBatchId + 1,
      selectedCardInstanceId: null,
      rngStep: nextRngStep,
      statusBanner: null,
    });
  },

  endCombatTurn: () => {
    const state = get();
    if (!state.combat || state.combat.phase !== 'PLAYER_TURN') {
      return;
    }
    const nextRngStep = state.rngStep + 1;
    const rng = createSeededRng(state.seed + nextRngStep * 23);
    const nextCombat = endPlayerTurn(state.combat, rng);

    if (
      nextCombat.phase === 'VICTORY_ELIMINATION' ||
      nextCombat.phase === 'VICTORY_ESCAPED' ||
      nextCombat.phase === 'DEFEAT'
    ) {
      set({
        combat: nextCombat,
        combatEventBatchId: state.combatEventBatchId + 1,
        selectedCardInstanceId: null,
        rngStep: nextRngStep,
        statusBanner:
          nextCombat.phase === 'DEFEAT'
            ? 'Caravan destroyed...'
            : nextCombat.phase === 'VICTORY_ESCAPED'
              ? 'Convoy escaped!'
              : 'All hostiles eliminated!',
      });
      return;
    }

    set({
      combat: nextCombat,
      combatEventBatchId: state.combatEventBatchId + 1,
      selectedCardInstanceId: null,
      rngStep: nextRngStep,
      statusBanner: `Turn ${nextCombat.turn} started.`,
    });
  },

  finalizeCombatOutcome: () => {
    const state = get();
    if (!state.combat || state.run.phase !== 'COMBAT_STATE') {
      return;
    }
    if (
      state.combat.phase !== 'VICTORY_ELIMINATION' &&
      state.combat.phase !== 'VICTORY_ESCAPED' &&
      state.combat.phase !== 'DEFEAT'
    ) {
      return;
    }
    const synced = syncCombatOutcomeToRun(
      state.run,
      state.combat,
      state.stats,
      state.lastEdge,
      state.pendingDoubleScrapAndFuel,
      state.seed + state.rngStep * 41,
    );
    set({
      selectedCardInstanceId: null,
      run: synced.run,
      stats: synced.stats,
      pendingRewards: synced.pendingRewards,
      pendingDoubleScrapAndFuel: false,
      statusBanner: synced.statusBanner,
    });
  },

  claimCombatRewards: (selectedCardId, modTargetUnitId) => {
    const state = get();
    if (!state.pendingRewards) {
      set({
        combat: null,
        run: { ...state.run, phase: 'MAP_NAVIGATION' },
      });
      return;
    }

    const rewardedRun = applyCombatRewards(
      state.run,
      state.pendingRewards,
      selectedCardId,
      modTargetUnitId,
    );

    if (state.pendingRewards.advances_sector) {
      const nextStats = {
        ...state.stats,
        sectors_cleared: state.stats.sectors_cleared + 1,
      };
      if (state.run.sector === 3) {
        set({
          run: { ...rewardedRun, phase: 'VICTORY_SCORE' },
          stats: nextStats,
          combat: null,
          pendingRewards: null,
          statusBanner: 'Heliopolis reached! Campaign Victory!',
        });
        return;
      }

      const nextSector = (state.run.sector + 1) as SectorNumber;
      const nextMap = generateSectorMap(nextSector, state.seed + nextSector * 101);
      set({
        run: {
          ...rewardedRun,
          sector: nextSector,
          current_node_id: `s${nextSector}_start`,
          phase: 'MAP_NAVIGATION',
        },
        sectorMap: nextMap,
        visitedNodeIds: [],
        visitedEdgeIds: [],
        stats: nextStats,
        combat: null,
        pendingRewards: null,
        statusBanner: `Entered Sector ${nextSector}: ${nextMap.name}.`,
      });
      return;
    }

    set({
      run: { ...rewardedRun, phase: 'MAP_NAVIGATION' },
      combat: null,
      pendingRewards: null,
      statusBanner: 'Salvage stowed. Select your next route.',
    });
  },

  buySupply: (resource, qty = 1) => {
    const state = get();
    if (!state.settlement) {
      return;
    }
    try {
      const nextRun = buySettlementSupply(
        state.run,
        state.settlement,
        resource,
        qty,
      );
      set({ run: nextRun, statusBanner: `Purchased +${qty} ${resource}.` });
    } catch (err) {
      set({ statusBanner: err instanceof Error ? err.message : 'Purchase failed.' });
    }
  },

  repairUnit: (unitInstanceId, steps = 1) => {
    const state = get();
    if (!state.settlement) {
      return;
    }
    try {
      const nextRun = repairUnitAtSettlement(
        state.run,
        state.settlement,
        unitInstanceId,
        steps,
      );
      set({ run: nextRun, statusBanner: 'Field repairs completed.' });
    } catch (err) {
      set({ statusBanner: err instanceof Error ? err.message : 'Repair failed.' });
    }
  },

  buyCard: (cardId) => {
    const state = get();
    if (!state.settlement) {
      return;
    }
    try {
      const res = buySettlementCard(state.run, state.settlement, cardId);
      const cardName = CARD_BY_ID.get(cardId)?.name ?? cardId;
      set({
        run: res.runState,
        settlement: res.settlement,
        statusBanner: `Added ${cardName} to deck.`,
      });
    } catch (err) {
      set({ statusBanner: err instanceof Error ? err.message : 'Purchase failed.' });
    }
  },

  buyMod: (modId, unitInstanceId) => {
    const state = get();
    if (!state.settlement) {
      return;
    }
    try {
      const res = buySettlementMod(
        state.run,
        state.settlement,
        modId,
        unitInstanceId,
      );
      const modName = MOD_BY_ID.get(modId)?.name ?? modId;
      const targetUnit = state.run.roster.find(
        (u) => u.instance_id === unitInstanceId,
      );
      const unitName = targetUnit
        ? UNIT_BY_ID.get(targetUnit.unit_id)?.name ?? targetUnit.unit_id
        : 'unit';
      set({
        run: res.runState,
        settlement: res.settlement,
        statusBanner: `Installed ${modName} on ${unitName}.`,
      });
    } catch (err) {
      set({ statusBanner: err instanceof Error ? err.message : 'Mod install failed.' });
    }
  },

  hireUnit: (position) => {
    const state = get();
    if (!state.settlement) {
      return;
    }
    try {
      const res = hireSettlementUnit(state.run, state.settlement, position);
      set({
        run: res.runState,
        settlement: res.settlement,
        statusBanner: 'New unit hired to caravan roster.',
      });
    } catch (err) {
      set({ statusBanner: err instanceof Error ? err.message : 'Hire failed.' });
    }
  },

  sellCargo: () => {
    const state = get();
    if (!state.settlement) {
      return;
    }
    try {
      const nextRun = sellCargoEmergency(state.run, state.settlement);
      set({
        run: nextRun,
        statusBanner: 'Sold 1 Cargo Crate for +80 Scrap.',
      });
    } catch (err) {
      set({ statusBanner: err instanceof Error ? err.message : 'Sale failed.' });
    }
  },

  raidCurrentSettlement: () => {
    const state = get();
    if (!state.settlement) {
      return;
    }
    const nextRngStep = state.rngStep + 1;
    const rng = createSeededRng(state.seed + nextRngStep * 61);
    const res = raidSettlement(state.run, state.settlement, rng);

    if (res.militia_ambush_triggered && res.encounter_id) {
      const combat = initCombat(
        res.runState,
        res.encounter_id,
        createSeededRng(state.seed + nextRngStep * 71),
        { startInDeployment: true },
      );
      set({
        run: res.runState,
        settlement: null,
        combat,
        rngStep: nextRngStep,
        statusBanner:
          'Settlement raided! Town Militia Ambush triggered (+2 Bounty).',
      });
      return;
    }

    set({
      run: res.runState,
      settlement: null,
      rngStep: nextRngStep,
      statusBanner:
        'Settlement raided cleanly! Escaped with supplies (+1 Bounty).',
    });
  },

  leaveSettlement: () => {
    const state = get();
    set({
      settlement: null,
      run: { ...state.run, phase: 'MAP_NAVIGATION' },
      statusBanner: 'Departed settlement.',
    });
  },

  chooseEventOption: (choiceId, options = {}) => {
    const state = get();
    if (!state.activeEventId) {
      return;
    }
    const event = EVENT_BY_ID.get(state.activeEventId);
    if (!event) {
      return;
    }

    try {
      const nextRngStep = state.rngStep + 1;
      const rng = createSeededRng(state.seed + nextRngStep * 83);
      const rawRes = resolveEventChoice(state.run, event, choiceId, rng, options);
      const res = {
        ...rawRes,
        runState: {
          ...rawRes.runState,
          deck: pruneDeadUnitCards(rawRes.runState.deck, rawRes.runState.roster),
        },
      };

      if (res.triggered_encounter_id) {
        let ambushRunState = res.runState;
        if (res.granted_mod_id) {
          const compat = ambushRunState.roster.find((u) => {
            if (u.current_hull <= 0) return false;
            try {
              installModOnUnit(ambushRunState, res.granted_mod_id!, u.instance_id);
              return true;
            } catch {
              return false;
            }
          });
          if (compat) {
            ambushRunState = installModOnUnit(
              ambushRunState,
              res.granted_mod_id,
              compat.instance_id,
            );
          }
        }
        const combat = initCombat(
          ambushRunState,
          res.triggered_encounter_id,
          createSeededRng(state.seed + nextRngStep * 89),
          {
            startInDeployment: true,
            enemyActsFirst: res.enemy_acts_first,
          },
        );
        set({
          run: ambushRunState,
          activeEventId: null,
          lastEventSummary: null,
          pendingModDraftIds: null,
          combat,
          pendingDoubleScrapAndFuel: res.double_scrap_and_fuel ?? false,
          rngStep: nextRngStep,
          statusBanner: res.outcome.description,
        });
        return;
      }

      let eventRewards: CombatRewardBundle | null = null;
      if (res.grant_card_draft) {
        const draftIds = rollEventCardDraft(
          res.runState.faction_id,
          res.grant_card_draft,
          createSeededRng(state.seed + nextRngStep * 93),
          res.runState.roster,
        );
        eventRewards = {
          scrap: 0,
          fuel: 0,
          supplies: 0,
          ammo: 0,
          card_draft_ids: draftIds,
          relic_id: null,
          mod_id: null,
          advances_sector: false,
        };
      }

      let eventModDraftIds: string[] | null = null;
      if (res.grant_mod_draft) {
        eventModDraftIds = rollEventModDraft(
          res.runState.roster,
          createSeededRng(state.seed + nextRngStep * 97),
        );
      } else if (res.granted_mod_id) {
        eventModDraftIds = [res.granted_mod_id];
      }

      set({
        run: res.runState,
        rngStep: nextRngStep,
        lastEventSummary: res.outcome.description,
        pendingModDraftIds: eventModDraftIds,
        pendingRewards: eventRewards,
        statusBanner: res.outcome.description,
      });
    } catch (err) {
      set({ statusBanner: err instanceof Error ? err.message : 'Choice unavailable.' });
    }
  },

  claimEventMod: (modId, targetUnitInstanceId) => {
    const state = get();
    try {
      const updatedRun = installModOnUnit(
        state.run,
        modId,
        targetUnitInstanceId,
      );
      const modName = MOD_BY_ID.get(modId)?.name ?? modId;
      const targetUnit = state.run.roster.find(
        (u) => u.instance_id === targetUnitInstanceId,
      );
      const unitName = targetUnit
        ? UNIT_BY_ID.get(targetUnit.unit_id)?.name ?? targetUnit.unit_id
        : 'unit';
      set({
        run:
          state.pendingRewards && updatedRun.phase !== 'GAME_OVER'
            ? { ...updatedRun, phase: 'POST_NODE_REWARDS' }
            : updatedRun,
        activeEventId: null,
        lastEventSummary: null,
        pendingModDraftIds: null,
        statusBanner: `Installed ${modName} on ${unitName}.`,
      });
    } catch (err) {
      set({
        statusBanner:
          err instanceof Error ? err.message : 'Unable to install mod.',
      });
    }
  },

  skipEventMod: () => {
    const state = get();
    set({
      activeEventId: null,
      lastEventSummary: null,
      pendingModDraftIds: null,
      run:
        state.pendingRewards && state.run.phase !== 'GAME_OVER'
          ? { ...state.run, phase: 'POST_NODE_REWARDS' }
          : state.run,
    });
  },

  dismissEventSummary: () => {
    const state = get();
    set({
      activeEventId: null,
      lastEventSummary: null,
      pendingModDraftIds: null,
      run:
        state.pendingRewards && state.run.phase !== 'GAME_OVER'
          ? { ...state.run, phase: 'POST_NODE_REWARDS' }
          : state.run,
    });
  },

  chooseBivouacAction: (action) => {
    const state = get();
    try {
      const nextRun = applyBivouacAction(state.run, action);
      set({
        run: nextRun,
        statusBanner: 'Bivouac rest completed.',
      });
    } catch (err) {
      set({ statusBanner: err instanceof Error ? err.message : 'Action failed.' });
    }
  },
}));
