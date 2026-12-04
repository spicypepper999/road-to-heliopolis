import {
  CARD_BY_ID,
  ENCOUNTER_BY_ID,
  ENEMY_BY_ID,
  UNIT_BY_ID,
} from '../../data';
import type { RelativeTileCoordinate, RunState } from '../../types';
import {
  doesUnitMatchCard,
  drawCards,
  resolvePlayCard,
  validatePlayCard,
} from './cardResolver';
import { applyDamageToPlayerUnit } from './damagePipeline';
import {
  executeEnemyTurn,
  refreshDynamicEnemyIntents,
  rollAllEnemyIntents,
} from './enemyAi';
import {
  getAliveEnemyUnits,
  getAlivePlayerUnits,
  getPlayerUnitAt,
  isInBounds,
} from './grid';
import { createSeededRng, shuffleArray, type Rng } from './rng';
import {
  decayPlayerTurnStartStatuses,
  decayRoundEndTileStatuses,
  decayUnitTurnEndStatuses,
} from './statusEffects';
import type {
  CombatActionResult,
  CombatCardInstance,
  CombatEnemyState,
  CombatState,
  CombatUnitState,
  PlayCardOptions,
  PlayValidationResult,
} from './types';

function checkCombatOutcome(state: CombatState): CombatState {
  if (
    state.phase === 'VICTORY_ELIMINATION' ||
    state.phase === 'VICTORY_ESCAPED' ||
    state.phase === 'DEFEAT'
  ) {
    return state;
  }

  // Always evaluate defeat conditions before victory so simultaneous mutual destruction
  // (e.g., Spike Rammer recoil or Barricade killing the last enemy on the same blow that drops Cargo to 0)
  // resolves as DEFEAT per core_game_mechanics.md.
  if (
    state.resources.cargo <= 0 ||
    getAlivePlayerUnits(state).length === 0
  ) {
    return {
      ...state,
      phase: 'DEFEAT',
      temp_ammo: 0,
      log: [...state.log, 'Defeat: Caravan lost!'],
    };
  }

  if (getAliveEnemyUnits(state).length === 0) {
    return {
      ...state,
      phase: 'VICTORY_ELIMINATION',
      temp_ammo: 0,
      log: [...state.log, 'Combat Victory: All enemies eliminated!'],
    };
  }

  if (
    state.escape_target !== null &&
    state.escape_progress >= state.escape_target
  ) {
    return {
      ...state,
      phase: 'VICTORY_ESCAPED',
      temp_ammo: 0,
      log: [...state.log, 'Combat Victory: Caravan escaped!'],
    };
  }

  return state;
}

/**
 * Deletes all cards tied to units that have zero surviving eligible owners
 * (matching by `card.unit_id` when set, otherwise by `card.unit_tag`).
 * UNIVERSAL and STATUS cards are always preserved.
 */
export function pruneDeadUnitCards<T extends { card_id: string }>(
  deck: readonly T[],
  playerUnits: readonly Pick<CombatUnitState, 'unit_id' | 'current_hull'>[],
): T[] {
  const aliveUnits = playerUnits.filter((u) => u.current_hull > 0);

  return deck.filter((cardInst) => {
    const def = CARD_BY_ID.get(cardInst.card_id);
    if (!def || def.unit_tag === 'UNIVERSAL' || def.unit_tag === 'STATUS') {
      return true;
    }
    return aliveUnits.some((unit) => doesUnitMatchCard(unit, def));
  });
}

function startPlayerTurn(initialState: CombatState, rng: Rng): CombatState {
  let state: CombatState = {
    ...initialState,
    phase: 'PLAYER_TURN',
    cp: initialState.max_cp,
    lane_fire_count: [0, 0, 0],
    repeat_next_armored_or_artillery: false,
    // next_artillery_discount (Forward Observer) intentionally persists across turns until consumed by an ARTILLERY card
    war_economy_triggered_this_turn: false,
    diesel_injector_used_this_turn: false,
    player_units: initialState.player_units.map((u) =>
      u.current_hull > 0 ? decayPlayerTurnStartStatuses(u) : u,
    ),
  };

  // Turn 1 Relic: League Standard (+1 CP on Turn 1)
  if (state.turn === 1 && state.relics.includes('relic_league_standard')) {
    state = {
      ...state,
      cp: state.cp + 1,
      log: [...state.log, 'League Standard granted +1 CP on Turn 1.'],
    };
  }

  // ON_TURN_START Unit Passives: Bullion Hauler (+1 Shield if undamaged this combat)
  state = {
    ...state,
    player_units: state.player_units.map((u) =>
      u.current_hull > 0 &&
      u.unit_id === 'unit_lg_hauler' &&
      !u.damaged_this_combat
        ? { ...u, shield: u.shield + 1 }
        : u,
    ),
  };

  // Command Car passive: Draw +1 card on Turn 1 (base draw is 6 cards per round)
  const hasCommandCar =
    state.turn === 1 &&
    getAlivePlayerUnits(state).some((u) => u.unit_id === 'unit_lg_command');
  const drawCount = 6 + (hasCommandCar ? 1 : 0);

  state = drawCards(state, drawCount, rng);
  return state;
}

export interface InitCombatOptions {
  /** When true, pauses in DEPLOYMENT phase so the player can adjust formation before Turn 1 starts. */
  startInDeployment?: boolean;
  /** When true (e.g. evt_signal_flare ambush), enemies execute an opening turn before Player Turn 1. */
  enemyActsFirst?: boolean;
}

function runEnemyAmbushTurn(initialState: CombatState, rng: Rng): CombatState {
  let state: CombatState = {
    ...initialState,
    phase: 'ENEMY_TURN',
    pending_enemy_ambush: false,
    last_events: [],
    log: [...initialState.log, 'Ambush! Enemies act before Player Turn 1!'],
  };

  state = executeEnemyTurn(state, rng);
  state = checkCombatOutcome(state);
  if (
    state.phase === 'DEFEAT' ||
    state.phase === 'VICTORY_ELIMINATION' ||
    state.phase === 'VICTORY_ESCAPED'
  ) {
    return state;
  }

  state = {
    ...state,
    tile_statuses: decayRoundEndTileStatuses(state.tile_statuses),
  };
  state = rollAllEnemyIntents(state, rng);
  return startPlayerTurn(state, rng);
}

/**
 * Initializes a deterministic combat encounter from RunState and Encounter ID.
 */
export function initCombat(
  runState: RunState,
  encounterId: string,
  rng: Rng = createSeededRng(1),
  options: InitCombatOptions = {},
): CombatState {
  const encounter = ENCOUNTER_BY_ID.get(encounterId);
  if (!encounter) {
    throw new Error(`Unknown encounter_id: ${encounterId}`);
  }

  const playerUnits: CombatUnitState[] = runState.roster.map((unit) => ({
    ...unit,
    position: { ...unit.position },
    status_effects: [...unit.status_effects],
    shield: 0,
    starting_hull: unit.current_hull,
    damaged_this_combat: false,
    temp_armor: 0,
    has_fired_this_combat: false,
  }));

  const enemyUnits: CombatEnemyState[] = encounter.spawns.map(
    (spawn, index) => {
      const def = ENEMY_BY_ID.get(spawn.enemy_id);
      if (!def) {
        throw new Error(`Unknown enemy_id: ${spawn.enemy_id}`);
      }
      const maxHull = spawn.hull_override ?? def.max_hull;
      const armor = spawn.armor_override ?? def.armor;
      return {
        instance_id: `${def.id}_${index + 1}`,
        enemy_id: def.id,
        current_hull: maxHull,
        max_hull: maxHull,
        armor,
        shield: 0,
        position: {
          side: 'ENEMY',
          lane: spawn.position.lane,
          row: spawn.position.row,
        },
        occupied_lanes: spawn.occupied_positions?.map((p) => p.lane),
        status_effects: [],
        turn_counter: 0,
        current_intent: null,
      };
    },
  );

  // Build draw pile, deleting any cards tied to dead units
  let drawPile: CombatCardInstance[] = pruneDeadUnitCards(
    runState.deck.map((c) => ({ ...c })),
    playerUnits,
  );

  // Zero Supplies Penalty: shuffle 2 copies of EXHAUSTION into draw pile
  if (runState.resources.supplies <= 0) {
    drawPile.push(
      { instance_id: 'card_exhaustion_1', card_id: 'card_exhaustion', upgraded: false },
      { instance_id: 'card_exhaustion_2', card_id: 'card_exhaustion', upgraded: false },
    );
  }

  drawPile = shuffleArray(drawPile, rng);

  let state: CombatState = {
    encounter_id: encounter.id,
    faction_id: runState.faction_id,
    turn: 1,
    phase: options.startInDeployment ? 'DEPLOYMENT' : 'PLAYER_TURN',
    cp: runState.max_cp,
    max_cp: runState.max_cp,
    resources: { ...runState.resources },
    temp_ammo: 0,
    player_units: playerUnits,
    enemy_units: enemyUnits,
    tile_statuses: [],
    draw_pile: drawPile,
    hand: [],
    discard_pile: [],
    exhaust_pile: [],
    lane_fire_count: [0, 0, 0],
    escape_progress: 0,
    escape_target: encounter.escape_target,
    relics: [...runState.relics],
    active_powers: [],
    repeat_next_armored_or_artillery: false,
    next_artillery_discount: null,
    war_economy_triggered_this_turn: false,
    diesel_injector_used_this_turn: false,
    pending_enemy_ambush: Boolean(options.enemyActsFirst),
    enemy_kill_log: [],
    last_events: [],
    log: [
      options.startInDeployment
        ? options.enemyActsFirst
          ? `Ambush deployment: ${encounter.name} (${encounter.id}). Enemies act first once battle begins!`
          : `Deployment phase: ${encounter.name} (${encounter.id}). Position caravan units before Turn 1.`
        : `Combat started: ${encounter.name} (${encounter.id}).`,
    ],
  };

  state = rollAllEnemyIntents(state, rng);
  if (options.startInDeployment) {
    return state;
  }
  if (options.enemyActsFirst) {
    return runEnemyAmbushTurn(state, rng);
  }
  state = startPlayerTurn(state, rng);
  return state;
}

/**
 * Freely moves or swaps an alive player unit anywhere on the 3x2 player grid
 * during the pre-battle DEPLOYMENT phase, dynamically refreshing enemy flank telegraphs.
 */
export function repositionDeploymentUnit(
  state: CombatState,
  unitInstanceId: string,
  destination: RelativeTileCoordinate,
): CombatState {
  if (state.phase !== 'DEPLOYMENT') {
    throw new Error('Units can only be freely repositioned during DEPLOYMENT.');
  }
  if (!isInBounds(destination.lane, destination.row)) {
    throw new Error('Destination tile is out of bounds.');
  }

  const mover = state.player_units.find(
    (u) => u.instance_id === unitInstanceId && u.current_hull > 0,
  );
  if (!mover) {
    throw new Error(`Alive player unit not found: ${unitInstanceId}`);
  }

  if (
    mover.position.lane === destination.lane &&
    mover.position.row === destination.row
  ) {
    return state;
  }

  const occupant = getPlayerUnitAt(state, destination.lane, destination.row);
  const oldPos = { ...mover.position };
  const newPos = {
    side: 'PLAYER' as const,
    lane: destination.lane,
    row: destination.row,
  };

  const nextUnits = state.player_units.map((u) => {
    if (u.instance_id === mover.instance_id) {
      return { ...u, position: newPos };
    }
    if (occupant && u.instance_id === occupant.instance_id) {
      return { ...u, position: oldPos };
    }
    return u;
  });

  const updated: CombatState = {
    ...state,
    player_units: nextUnits,
    last_events: [
      occupant
        ? {
            type: 'UNITS_SWAPPED',
            side: 'PLAYER',
            unitAId: mover.instance_id,
            unitBId: occupant.instance_id,
            posA: { lane: oldPos.lane, row: oldPos.row },
            posB: { lane: destination.lane, row: destination.row },
          }
        : {
            type: 'UNIT_MOVED',
            side: 'PLAYER',
            unitInstanceId: mover.instance_id,
            unitId: mover.unit_id,
            from: { lane: oldPos.lane, row: oldPos.row },
            to: { lane: destination.lane, row: destination.row },
          },
    ],
    log: [
      ...state.log,
      occupant
        ? `Deployment: swapped ${mover.unit_id} and ${occupant.unit_id}.`
        : `Deployment: moved ${mover.unit_id} to (L${destination.lane},${destination.row === 0 ? 'F' : 'R'}).`,
    ],
  };

  return refreshDynamicEnemyIntents(updated);
}

/**
 * Confirms pre-battle unit placement and starts Turn 1 (applying Turn 1 relics/passives
 * and drawing the opening hand).
 */
export function confirmDeployment(
  state: CombatState,
  rng: Rng = createSeededRng(1),
): CombatState {
  if (state.phase !== 'DEPLOYMENT') {
    return state;
  }
  const refreshed = refreshDynamicEnemyIntents({
    ...state,
    log: [...state.log, 'Formation locked. Turn 1 begins!'],
  });
  if (refreshed.pending_enemy_ambush) {
    return runEnemyAmbushTurn(refreshed, rng);
  }
  return startPlayerTurn(refreshed, rng);
}

export function canPlayCard(
  state: CombatState,
  cardInstanceId: string,
  options: PlayCardOptions = {},
): PlayValidationResult {
  const cardInst = state.hand.find((c) => c.instance_id === cardInstanceId);
  const card = cardInst ? CARD_BY_ID.get(cardInst.card_id) : undefined;
  // Zero Fuel Lock on Escape Track cards if fuel == 0
  if (
    card &&
    card.effects.some((e) => e.type === 'ESCAPE_PROGRESS') &&
    state.resources.fuel <= 0
  ) {
    return {
      valid: false,
      reason: 'Zero Fuel Lock: escape_progress cannot increase when fuel == 0.',
    };
  }
  return validatePlayCard(state, cardInstanceId, options);
}

export function playCard(
  state: CombatState,
  cardInstanceId: string,
  options: PlayCardOptions = {},
  rng: Rng = createSeededRng(1),
): CombatState {
  const check = canPlayCard(state, cardInstanceId, options);
  if (!check.valid) {
    throw new Error(check.reason ?? 'Invalid card play.');
  }
  const resetState: CombatState = { ...state, last_events: [] };
  const nextState = resolvePlayCard(resetState, cardInstanceId, options, rng);
  return checkCombatOutcome(refreshDynamicEnemyIntents(nextState));
}

export function playCardWithEvents(
  state: CombatState,
  cardInstanceId: string,
  options: PlayCardOptions = {},
  rng: Rng = createSeededRng(1),
): CombatActionResult {
  const nextState = playCard(state, cardInstanceId, options, rng);
  return { state: nextState, events: nextState.last_events };
}

export function endPlayerTurn(
  initialState: CombatState,
  rng: Rng = createSeededRng(1),
): CombatState {
  if (initialState.phase !== 'PLAYER_TURN') {
    return initialState;
  }

  let state: CombatState = { ...initialState, last_events: [] };

  // 1. Trigger ON_TURN_END hand effects (OVERHEAT deals 2 Hull damage to random friendly VEHICLE)
  const overheatsInHand = state.hand.filter(
    (c) => c.card_id === 'card_overheat',
  );
  for (const _overheat of overheatsInHand) {
    const aliveVehicles = getAlivePlayerUnits(state).filter((u) =>
      UNIT_BY_ID.get(u.unit_id)?.tags.includes('VEHICLE'),
    );
    if (aliveVehicles.length > 0) {
      const chosen =
        aliveVehicles[Math.floor(rng.next() * aliveVehicles.length)] ??
        aliveVehicles[0];
      if (chosen) {
        const res = applyDamageToPlayerUnit(state, chosen.instance_id, {
          baseDamage: 2,
          ignoreArmor: true,
          ignoreShield: true,
        });
        state = res.state;
      }
    }
  }

  // 2. Discard remaining hand (except RETAIN cards)
  const retained: CombatCardInstance[] = [];
  const discarded: CombatCardInstance[] = [];
  for (const cardInst of state.hand) {
    const def = CARD_BY_ID.get(cardInst.card_id);
    if (def?.keywords.includes('RETAIN')) {
      retained.push(cardInst);
    } else {
      discarded.push(cardInst);
    }
  }

  // 3. Decrement temporary player statuses at player turn end
  state = {
    ...state,
    hand: retained,
    discard_pile: [...state.discard_pile, ...discarded],
    player_units: state.player_units.map((u) =>
      u.current_hull > 0 ? decayUnitTurnEndStatuses(u) : u,
    ),
  };

  state = checkCombatOutcome(state);
  if (state.phase !== 'PLAYER_TURN') {
    return state;
  }

  // 4. Execute Enemy Turn
  state = executeEnemyTurn(state, rng);

  // 5. Round-end tile status decay (SMOKE)
  state = {
    ...state,
    tile_statuses: decayRoundEndTileStatuses(state.tile_statuses),
  };

  // 6. Check defeat/victory conditions
  state = checkCombatOutcome(state);
  if (
    state.phase === 'DEFEAT' ||
    state.phase === 'VICTORY_ELIMINATION' ||
    state.phase === 'VICTORY_ESCAPED'
  ) {
    return state;
  }

  // 7. Roll Next Turn Enemy Intents and start next Player Turn
  state = rollAllEnemyIntents(state, rng);
  state = {
    ...state,
    turn: state.turn + 1,
    last_events: [
      ...state.last_events,
      { type: 'TURN_STARTED', turn: state.turn + 1, side: 'PLAYER' },
    ],
  };
  state = startPlayerTurn(state, rng);

  return state;
}

export function endPlayerTurnWithEvents(
  initialState: CombatState,
  rng: Rng = createSeededRng(1),
): CombatActionResult {
  const nextState = endPlayerTurn(initialState, rng);
  return { state: nextState, events: nextState.last_events };
}
