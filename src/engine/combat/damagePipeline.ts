import { CARD_BY_ID, ENEMY_BY_ID, MOD_BY_ID, UNIT_BY_ID } from '../../data';
import type { DamageType, GridSide, UnitInstance } from '../../types';
import { doesUnitMatchCard } from './cardResolver';
import { getEnemyUnitAt, getPlayerUnitAt, ROW_FRONT, ROW_REAR } from './grid';
import { getStatusStacks, hasStatus } from './statusEffects';
import type {
  CombatEnemyState,
  CombatState,
  CombatUnitState,
} from './types';

export interface DamageRequest {
  baseDamage: number;
  flatAttackerBonus?: number;
  attackerSuppressed?: boolean;
  armorPierce?: number;
  damageType?: DamageType;
  isAoe?: boolean;
  ignoreArmor?: boolean;
  ignoreShield?: boolean;
}

export interface DamageResult {
  state: CombatState;
  finalDamageBeforeShield: number;
  shieldAbsorbed: number;
  hullDamage: number;
  cargoLost: number;
  targetDestroyed: boolean;
}

export function getEffectiveUnitArmor(
  state: CombatState,
  unit: CombatUnitState,
): number {
  let armor = unit.armor + unit.temp_armor;

  const mod = unit.mod_id ? MOD_BY_ID.get(unit.mod_id) : undefined;
  if (mod?.armor_bonus) {
    armor += mod.armor_bonus;
  }

  // Heavy Half-Track passive: Rear unit directly behind gains +1 Armor.
  if (unit.position.row === ROW_REAR) {
    const frontAlly = getPlayerUnitAt(state, unit.position.lane, ROW_FRONT);
    if (frontAlly && frontAlly.unit_id === 'unit_lg_halftrack') {
      armor += 1;
    }
  }

  const shredded = getStatusStacks(unit, 'SHREDDED');
  return Math.max(0, armor - shredded);
}

export function getEffectiveEnemyArmor(enemy: CombatEnemyState): number {
  const shredded = getStatusStacks(enemy, 'SHREDDED');
  return Math.max(0, enemy.armor - shredded);
}

/**
 * Computes effective armor for a persistent roster unit outside active combat
 * (base armor + installed mod armor bonus + Heavy Half-Track rear cover passive).
 */
export function getRosterUnitEffectiveArmor(
  roster: readonly UnitInstance[],
  unit: UnitInstance,
): number {
  let armor = unit.armor;

  const mod = unit.mod_id ? MOD_BY_ID.get(unit.mod_id) : undefined;
  if (mod?.armor_bonus) {
    armor += mod.armor_bonus;
  }

  // Heavy Half-Track passive: Rear unit directly behind gains +1 Armor.
  if (unit.position.row === ROW_REAR) {
    const frontAlly = roster.find(
      (candidate) =>
        candidate.current_hull > 0 &&
        candidate.position.lane === unit.position.lane &&
        candidate.position.row === ROW_FRONT,
    );
    if (frontAlly && frontAlly.unit_id === 'unit_lg_halftrack') {
      armor += 1;
    }
  }

  return Math.max(0, armor);
}

function isProtectedByFortifiedFront(
  state: CombatState,
  side: GridSide,
  lane: 0 | 1 | 2,
  row: 0 | 1,
): boolean {
  if (row !== ROW_REAR) {
    return false;
  }
  const frontUnit =
    side === 'PLAYER'
      ? getPlayerUnitAt(state, lane, ROW_FRONT)
      : getEnemyUnitAt(state, lane, ROW_FRONT);
  return frontUnit !== null && hasStatus(frontUnit, 'FORTIFIED');
}

function computeMitigatedDamage(
  rawBaseDamage: number,
  flatAttackerBonus: number,
  attackerSuppressed: boolean,
  defenderMarked: boolean,
  effectiveArmor: number,
  armorPierce: number,
  ignoreArmor: boolean,
): number {
  // 1. Base Damage
  let dmg = Math.max(0, rawBaseDamage);

  // 2. Attacker Modifiers (flat bonuses -> SUPPRESSED x0.5 floor)
  dmg = Math.max(0, dmg + flatAttackerBonus);
  if (attackerSuppressed) {
    dmg = Math.floor(dmg * 0.5);
  }

  // 3. Defender Modifiers (MARKED x1.5 floor)
  if (defenderMarked) {
    dmg = Math.floor(dmg * 1.5);
  }

  // 4. Armor Mitigation
  if (!ignoreArmor) {
    const netArmor = Math.max(0, effectiveArmor - armorPierce);
    dmg = Math.max(0, dmg - netArmor);
  }

  return dmg;
}

/**
 * Executes the full 7-step damage & cargo pipeline against a player unit.
 */
export function applyDamageToPlayerUnit(
  state: CombatState,
  unitInstanceId: string,
  request: DamageRequest,
): DamageResult {
  const target = state.player_units.find(
    (u) => u.instance_id === unitInstanceId,
  );
  if (!target || target.current_hull <= 0) {
    return {
      state,
      finalDamageBeforeShield: 0,
      shieldAbsorbed: 0,
      hullDamage: 0,
      cargoLost: 0,
      targetDestroyed: false,
    };
  }

  // FORTIFIED protection: Rear unit behind a FORTIFIED front unit takes 0 AoE damage.
  if (
    request.isAoe &&
    isProtectedByFortifiedFront(
      state,
      'PLAYER',
      target.position.lane,
      target.position.row,
    )
  ) {
    return {
      state: {
        ...state,
        log: [
          ...state.log,
          `${target.unit_id} took 0 AoE damage (FORTIFIED cover).`,
        ],
      },
      finalDamageBeforeShield: 0,
      shieldAbsorbed: 0,
      hullDamage: 0,
      cargoLost: 0,
      targetDestroyed: false,
    };
  }

  const totalArmor = getEffectiveUnitArmor(state, target);
  const preArmorDamage = computeMitigatedDamage(
    request.baseDamage,
    request.flatAttackerBonus ?? 0,
    request.attackerSuppressed ?? false,
    hasStatus(target, 'MARKED'),
    0,
    0,
    true,
  );
  const damageAfterArmor = computeMitigatedDamage(
    request.baseDamage,
    request.flatAttackerBonus ?? 0,
    request.attackerSuppressed ?? false,
    hasStatus(target, 'MARKED'),
    totalArmor,
    request.armorPierce ?? 0,
    request.ignoreArmor ?? false,
  );
  const armorBlocked = Math.max(0, preArmorDamage - damageAfterArmor);

  // 5. Shield Absorption
  const shieldAbsorbed = request.ignoreShield
    ? 0
    : Math.min(target.shield, damageAfterArmor);
  const newShield = target.shield - shieldAbsorbed;
  const hullDamage = damageAfterArmor - shieldAbsorbed;

  // 6. Hull Damage
  const newHull = Math.max(0, target.current_hull - hullDamage);
  const targetDestroyed = newHull === 0;

  // 7. Cargo Integrity Check (Supply Trucks Only)
  let cargoLost = 0;
  let newCargoAssigned = target.cargo_assigned;
  let newThresholdTriggered = target.cargo_threshold_triggered;

  const def = UNIT_BY_ID.get(target.unit_id);
  const mod = target.mod_id ? MOD_BY_ID.get(target.mod_id) : undefined;
  if (def?.tags.includes('SUPPLY') && newCargoAssigned > 0) {
    const thresholdRatio =
      mod?.cargo_threshold_ratio ?? def.cargo_threshold_ratio ?? 0.5;
    const thresholdHull = target.max_hull * thresholdRatio;

    if (newHull === 0) {
      cargoLost = newCargoAssigned;
      newCargoAssigned = 0;
      newThresholdTriggered = true;
    } else if (newHull < thresholdHull && !newThresholdTriggered) {
      cargoLost = 1;
      newCargoAssigned -= 1;
      newThresholdTriggered = true;
    }
  }

  const nextUnits = state.player_units.map((u) =>
    u.instance_id === unitInstanceId
      ? {
          ...u,
          shield: newShield,
          current_hull: newHull,
          damaged_this_combat: u.damaged_this_combat || hullDamage > 0,
          cargo_assigned: newCargoAssigned,
          cargo_threshold_triggered: newThresholdTriggered,
        }
      : u,
  );

  const nextResources =
    cargoLost > 0
      ? {
          ...state.resources,
          cargo: Math.max(0, state.resources.cargo - cargoLost),
        }
      : state.resources;

  const logEntries = [
    ...state.log,
    `${target.unit_id} took ${hullDamage} hull dmg (${shieldAbsorbed} shielded).`,
  ];
  const emittedEvents: CombatState['last_events'] = [
    ...state.last_events,
    {
      type: 'DAMAGE_RESOLVED',
      targetSide: 'PLAYER',
      targetInstanceId: target.instance_id,
      coord: { lane: target.position.lane, row: target.position.row },
      rawDamage: preArmorDamage,
      armorBlocked,
      shieldAbsorbed,
      hullDamage,
      isAoe: request.isAoe ?? false,
    },
  ];
  if (cargoLost > 0) {
    logEntries.push(`Lost ${cargoLost} Cargo from ${target.unit_id}!`);
    emittedEvents.push({
      type: 'CARGO_LOST',
      unitInstanceId: target.instance_id,
      coord: { lane: target.position.lane, row: target.position.row },
      amount: cargoLost,
      remainingCargo: nextResources.cargo,
    });
  }
  let nextHand = state.hand;
  let nextDrawPile = state.draw_pile;
  let nextDiscardPile = state.discard_pile;
  let nextExhaustPile = state.exhaust_pile;

  if (targetDestroyed) {
    emittedEvents.push({
      type: 'UNIT_DESTROYED',
      targetSide: 'PLAYER',
      targetInstanceId: target.instance_id,
      unitId: target.unit_id,
      coord: { lane: target.position.lane, row: target.position.row },
    });

    const aliveAfter = nextUnits.filter((u) => u.current_hull > 0);
    const keepCard = (cardInst: { card_id: string }): boolean => {
      const def = CARD_BY_ID.get(cardInst.card_id);
      if (!def || def.unit_tag === 'UNIVERSAL' || def.unit_tag === 'STATUS') {
        return true;
      }
      return aliveAfter.some((u) => doesUnitMatchCard(u, def));
    };

    const beforeTotal =
      state.hand.length +
      state.draw_pile.length +
      state.discard_pile.length +
      state.exhaust_pile.length;
    nextHand = state.hand.filter(keepCard);
    nextDrawPile = state.draw_pile.filter(keepCard);
    nextDiscardPile = state.discard_pile.filter(keepCard);
    nextExhaustPile = state.exhaust_pile.filter(keepCard);
    const removedCount =
      beforeTotal -
      (nextHand.length +
        nextDrawPile.length +
        nextDiscardPile.length +
        nextExhaustPile.length);
    if (removedCount > 0) {
      logEntries.push(
        `Deleted ${removedCount} card(s) tied to destroyed ${target.unit_id}.`,
      );
    }
  }

  return {
    state: {
      ...state,
      player_units: nextUnits,
      hand: nextHand,
      draw_pile: nextDrawPile,
      discard_pile: nextDiscardPile,
      exhaust_pile: nextExhaustPile,
      resources: nextResources,
      last_events: emittedEvents,
      log: logEntries,
    },
    finalDamageBeforeShield: damageAfterArmor,
    shieldAbsorbed,
    hullDamage,
    cargoLost,
    targetDestroyed,
  };
}

/**
 * Executes the damage pipeline against an enemy unit.
 */
export function applyDamageToEnemyUnit(
  state: CombatState,
  enemyInstanceId: string,
  request: DamageRequest,
): DamageResult {
  const target = state.enemy_units.find(
    (e) => e.instance_id === enemyInstanceId,
  );
  if (!target || target.current_hull <= 0) {
    return {
      state,
      finalDamageBeforeShield: 0,
      shieldAbsorbed: 0,
      hullDamage: 0,
      cargoLost: 0,
      targetDestroyed: false,
    };
  }

  if (
    request.isAoe &&
    isProtectedByFortifiedFront(
      state,
      'ENEMY',
      target.position.lane,
      target.position.row,
    )
  ) {
    return {
      state,
      finalDamageBeforeShield: 0,
      shieldAbsorbed: 0,
      hullDamage: 0,
      cargoLost: 0,
      targetDestroyed: false,
    };
  }

  const totalArmor = getEffectiveEnemyArmor(target);
  const preArmorDamage = computeMitigatedDamage(
    request.baseDamage,
    request.flatAttackerBonus ?? 0,
    request.attackerSuppressed ?? false,
    hasStatus(target, 'MARKED'),
    0,
    0,
    true,
  );
  const damageAfterArmor = computeMitigatedDamage(
    request.baseDamage,
    request.flatAttackerBonus ?? 0,
    request.attackerSuppressed ?? false,
    hasStatus(target, 'MARKED'),
    totalArmor,
    request.armorPierce ?? 0,
    request.ignoreArmor ?? false,
  );
  const armorBlocked = Math.max(0, preArmorDamage - damageAfterArmor);

  // 5. Shield Absorption
  const shieldAbsorbed = request.ignoreShield
    ? 0
    : Math.min(target.shield, damageAfterArmor);
  const newShield = target.shield - shieldAbsorbed;
  const hullDamage = damageAfterArmor - shieldAbsorbed;

  // 6. Hull Damage
  const newHull = Math.max(0, target.current_hull - hullDamage);
  const targetDestroyed = newHull === 0;

  const nextEnemies = state.enemy_units.map((e) =>
    e.instance_id === enemyInstanceId
      ? {
          ...e,
          shield: newShield,
          current_hull: newHull,
        }
      : e,
  );

  let nextKillLog = state.enemy_kill_log;
  if (targetDestroyed) {
    const def = ENEMY_BY_ID.get(target.enemy_id);
    nextKillLog = [
      ...state.enemy_kill_log,
      {
        enemy_id: target.enemy_id,
        tags: def ? [...def.tags] : [],
        killed_by_incendiary: request.damageType === 'INCENDIARY',
      },
    ];
  }

  const emittedEvents: CombatState['last_events'] = [
    ...state.last_events,
    {
      type: 'DAMAGE_RESOLVED',
      targetSide: 'ENEMY',
      targetInstanceId: target.instance_id,
      coord: { lane: target.position.lane, row: target.position.row },
      rawDamage: preArmorDamage,
      armorBlocked,
      shieldAbsorbed,
      hullDamage,
      isAoe: request.isAoe ?? false,
    },
  ];
  if (targetDestroyed) {
    emittedEvents.push({
      type: 'UNIT_DESTROYED',
      targetSide: 'ENEMY',
      targetInstanceId: target.instance_id,
      unitId: target.enemy_id,
      coord: { lane: target.position.lane, row: target.position.row },
    });
  }

  return {
    state: {
      ...state,
      enemy_units: nextEnemies,
      enemy_kill_log: nextKillLog,
      last_events: emittedEvents,
      log: [
        ...state.log,
        `${target.enemy_id} took ${hullDamage} hull dmg (${shieldAbsorbed} shielded).`,
      ],
    },
    finalDamageBeforeShield: damageAfterArmor,
    shieldAbsorbed,
    hullDamage,
    cargoLost: 0,
    targetDestroyed,
  };
}
