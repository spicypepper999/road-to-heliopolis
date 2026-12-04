import { CARD_BY_ID, MOD_BY_ID, UNIT_BY_ID } from '../../data';
import type {
  CardDefinition,
  LaneIndex,
  RelativeTileCoordinate,
  RowIndex,
} from '../../types';
import {
  applyDamageToEnemyUnit,
  getEffectiveEnemyArmor,
  getEffectiveUnitArmor,
} from './damagePipeline';
import {
  canUnitMove,
  getAlivePlayerUnits,
  getCrossTiles,
  getEnemyUnitAt,
  getPlayerUnitAt,
  getValidEnemyTargets,
  hasSmokeOnTile,
  isAdjacentIncludingDiagonal,
  isOrthogonallyAdjacent,
  movePlayerUnit,
  resolveDirectLaneTarget,
  resolveDirectSameLaneTarget,
  ROW_FRONT,
  ROW_REAR,
  swapPlayerUnits,
} from './grid';
import {
  getRigidDoctrineMovePenalty,
  isMovementCard,
  recordLeagueLaneFire,
} from './passives';
import { shuffleArray, type Rng } from './rng';
import { applyStatusEffect, hasStatus } from './statusEffects';
import type {
  CombatCardInstance,
  CombatState,
  CombatUnitState,
  PlayCardOptions,
  PlayValidationResult,
  PredictedDamage,
} from './types';

/**
 * Resolves the effective CardDefinition for a card instance, applying its `upgrade`
 * overrides whenever `upgraded === true`.
 */
export function getEffectiveCardDef(
  card: CardDefinition,
  upgraded: boolean,
): CardDefinition {
  if (!upgraded || !card.upgrade) {
    return card;
  }
  return {
    ...card,
    cp_cost:
      card.upgrade.cp_cost !== undefined ? card.upgrade.cp_cost : card.cp_cost,
    resource_cost: card.upgrade.resource_cost ?? card.resource_cost,
    keywords: card.upgrade.keywords ?? card.keywords,
    description: card.upgrade.description,
    effects: card.upgrade.effects,
  };
}

/**
 * Returns true if the given friendly unit is eligible to own/activate `card`.
 * - If `card.unit_id` is set, only that exact unit matches.
 * - `UNIVERSAL` and `STATUS` cards are not owned by a specific unit tag.
 * - Otherwise, any unit possessing `card.unit_tag` matches.
 */
export function doesUnitMatchCard(
  unit: { unit_id: string },
  card: CardDefinition,
): boolean {
  if (card.unit_id) {
    return unit.unit_id === card.unit_id;
  }
  if (card.unit_tag === 'UNIVERSAL' || card.unit_tag === 'STATUS') {
    return false;
  }
  const def = UNIT_BY_ID.get(unit.unit_id);
  return def ? def.tags.includes(card.unit_tag) : false;
}

function resolveSourceUnit(
  state: CombatState,
  card: CardDefinition,
  options: PlayCardOptions,
): CombatUnitState | null {
  if (options.sourceUnitId) {
    const explicit = state.player_units.find(
      (u) => u.instance_id === options.sourceUnitId && u.current_hull > 0,
    );
    if (!explicit) {
      return null;
    }
    if (card.unit_tag !== 'UNIVERSAL' && card.unit_tag !== 'STATUS') {
      if (!doesUnitMatchCard(explicit, card)) {
        return null;
      }
    }
    return explicit;
  }

  if (card.unit_tag === 'UNIVERSAL' || card.unit_tag === 'STATUS') {
    return null;
  }

  const matching = getAlivePlayerUnits(state).filter((u) =>
    doesUnitMatchCard(u, card),
  );
  if (
    card.targeting === 'DIRECT_SAME_LANE' ||
    card.targeting === 'DIRECT_ADJACENT_LANE'
  ) {
    const clearUnit = matching.find(
      (u) => !hasSmokeOnTile(state, 'PLAYER', u.position.lane, u.position.row),
    );
    if (clearUnit) {
      return clearUnit;
    }
  }
  return matching[0] ?? null;
}

function getEffectiveCosts(
  state: CombatState,
  card: CardDefinition,
  sourceUnit: CombatUnitState | null,
  movingUnits: readonly CombatUnitState[],
): { cp: number; ammo: number; fuel: number; supplies: number } {
  let cp = card.cp_cost ?? 0;
  let ammo = card.resource_cost.ammo ?? 0;
  let fuel = card.resource_cost.fuel ?? 0;
  const supplies = card.resource_cost.supplies ?? 0;

  // PASSIVE_RIGID_DOCTRINE movement CP penalty
  cp += getRigidDoctrineMovePenalty(state, card, movingUnits);

  // Siege Howitzer passive: damage-dealing ARTILLERY cards cost +1 Ammo when fired by this unit
  if (
    sourceUnit?.unit_id === 'unit_lg_howitzer' &&
    card.unit_tag === 'ARTILLERY' &&
    card.effects.some((e) => e.type === 'DAMAGE')
  ) {
    ammo += 1;
  }

  // Forward Observer discount for next ARTILLERY card
  if (card.unit_tag === 'ARTILLERY' && state.next_artillery_discount) {
    cp = Math.max(0, cp - state.next_artillery_discount.cp);
    ammo = Math.max(0, ammo - state.next_artillery_discount.ammo);
  }

  // mod_autoloader: First attack each combat from this unit costs 0 Ammo
  if (sourceUnit && !sourceUnit.has_fired_this_combat && ammo > 0) {
    const mod = sourceUnit.mod_id ? MOD_BY_ID.get(sourceUnit.mod_id) : undefined;
    if (mod?.first_attack_free_ammo) {
      ammo = 0;
    }
  }

  // relic_diesel_injector: First VEHICLE card played each turn that costs Fuel costs 0 Fuel
  if (
    fuel > 0 &&
    !state.diesel_injector_used_this_turn &&
    state.relics.includes('relic_diesel_injector') &&
    card.unit_tag === 'VEHICLE'
  ) {
    fuel = 0;
  }

  return { cp, ammo, fuel, supplies };
}

function getTotalAvailableAmmo(state: CombatState): number {
  return state.temp_ammo + state.resources.ammo;
}

export function drawCards(
  initialState: CombatState,
  count: number,
  rng: Rng,
): CombatState {
  let state = initialState;
  const ironDisciplineActive = state.active_powers.includes(
    'card_lg_iron_discipline',
  );

  let remainingToDraw = count;
  let safetyCounter = 0;

  while (remainingToDraw > 0 && safetyCounter < 50) {
    safetyCounter += 1;

    if (state.draw_pile.length === 0) {
      if (state.discard_pile.length === 0) {
        break;
      }
      state = {
        ...state,
        draw_pile: shuffleArray(state.discard_pile, rng),
        discard_pile: [],
      };
    }

    const [drawn, ...restDraw] = state.draw_pile;
    if (!drawn) {
      break;
    }

    if (
      ironDisciplineActive &&
      (drawn.card_id === 'card_gridlock' || drawn.card_id === 'card_overheat')
    ) {
      state = {
        ...state,
        draw_pile: restDraw,
        exhaust_pile: [...state.exhaust_pile, drawn],
        log: [
          ...state.log,
          `Iron Discipline auto-exhausted ${drawn.card_id} and drew a replacement.`,
        ],
      };
      // Replacement draw keeps remainingToDraw unchanged
      continue;
    }

    state = {
      ...state,
      draw_pile: restDraw,
      hand: [...state.hand, drawn],
    };
    remainingToDraw -= 1;
  }

  return state;
}

export function validatePlayCard(
  state: CombatState,
  cardInstanceId: string,
  options: PlayCardOptions = {},
): PlayValidationResult {
  if (state.phase !== 'PLAYER_TURN') {
    return { valid: false, reason: 'Cards can only be played during PLAYER_TURN.' };
  }

  const cardInst = state.hand.find((c) => c.instance_id === cardInstanceId);
  if (!cardInst) {
    return { valid: false, reason: 'Card is not in hand.' };
  }

  const baseCard = CARD_BY_ID.get(cardInst.card_id);
  if (!baseCard) {
    return { valid: false, reason: `Unknown card definition: ${cardInst.card_id}` };
  }
  const card = getEffectiveCardDef(baseCard, cardInst.upgraded);

  if (card.keywords.includes('UNPLAYABLE') || card.cp_cost === null) {
    return { valid: false, reason: `${card.name} is unplayable.` };
  }

  // GRIDLOCK in hand prevents movement cards while in hand
  const hasGridlockInHand = state.hand.some(
    (c) => c.card_id === 'card_gridlock' && c.instance_id !== cardInstanceId,
  );
  if (hasGridlockInHand && isMovementCard(card)) {
    return {
      valid: false,
      reason: 'GRIDLOCK in hand prevents playing movement cards.',
    };
  }

  const sourceUnit = resolveSourceUnit(state, card, options);
  if (card.unit_tag !== 'UNIVERSAL' && card.unit_tag !== 'STATUS') {
    if (!sourceUnit) {
      return {
        valid: false,
        reason: `No alive unit matching tag ${card.unit_tag}.`,
      };
    }
    if (hasStatus(sourceUnit, 'STUNNED')) {
      return { valid: false, reason: `${sourceUnit.unit_id} is STUNNED.` };
    }
  }

  // Gather moving units for Rigid Doctrine & movement validation
  const movingUnits: CombatUnitState[] = [];
  if (isMovementCard(card)) {
    const primaryMover =
      (options.targetUnitId
        ? state.player_units.find(
            (u) => u.instance_id === options.targetUnitId && u.current_hull > 0,
          )
        : sourceUnit) ?? null;

    if (!primaryMover) {
      // For UNIVERSAL movement cards (e.g., Shift Formation) evaluated in hand before a unit is selected,
      // allow selecting the card as long as at least one alive unit can legally move/swap and is affordable.
      if (card.unit_tag === 'UNIVERSAL' && !options.targetUnitId) {
        const movableUnits = getAlivePlayerUnits(state).filter(
          (u) => canUnitMove(state, u).allowed,
        );
        if (movableUnits.length === 0) {
          return {
            valid: false,
            reason: 'No alive unit can move.',
          };
        }
        const affordableUnits = movableUnits
          .map((u) => ({ unit: u, costs: getEffectiveCosts(state, card, null, [u]) }))
          .filter(
            ({ costs: uCosts }) =>
              state.cp >= uCosts.cp &&
              getTotalAvailableAmmo(state) >= uCosts.ammo &&
              state.resources.fuel >= uCosts.fuel &&
              state.resources.supplies >= uCosts.supplies,
          )
          .sort((a, b) => a.costs.cp - b.costs.cp);
        const cheapestAffordable = affordableUnits[0];
        if (!cheapestAffordable) {
          const cheapestAny = movableUnits
            .map((u) => getEffectiveCosts(state, card, null, [u]))
            .sort((a, b) => a.cp - b.cp)[0];
          return {
            valid: false,
            reason: 'Insufficient CP or resources to move any unit.',
            effectiveCpCost: cheapestAny?.cp,
            effectiveResourceCost: cheapestAny
              ? {
                  ammo: cheapestAny.ammo,
                  fuel: cheapestAny.fuel,
                  supplies: cheapestAny.supplies,
                }
              : undefined,
          };
        }
        movingUnits.push(cheapestAffordable.unit);
      } else {
        return {
          valid: false,
          reason: 'Movement card requires a valid unit to move.',
        };
      }
    } else {
      const moveCheck = canUnitMove(state, primaryMover);
      if (!moveCheck.allowed) {
        return { valid: false, reason: moveCheck.reason };
      }
      movingUnits.push(primaryMover);

      if (options.destinationTile) {
        const occupant = getPlayerUnitAt(
          state,
          options.destinationTile.lane,
          options.destinationTile.row,
        );
        const allowsSwap = card.effects.some((e) => e.type === 'SWAP');
        const validDistance =
          occupant && allowsSwap
            ? isAdjacentIncludingDiagonal(
                primaryMover.position,
                options.destinationTile,
              )
            : isOrthogonallyAdjacent(
                primaryMover.position,
                options.destinationTile,
              );
        if (!validDistance) {
          return {
            valid: false,
            reason:
              occupant && allowsSwap
                ? 'Swap target must be adjacent (orthogonally or diagonally).'
                : 'Destination tile must be orthogonally adjacent.',
          };
        }
        if (occupant) {
          if (!allowsSwap) {
            return { valid: false, reason: 'Destination tile is occupied.' };
          }
          const swapCheck = canUnitMove(state, occupant);
          if (!swapCheck.allowed) {
            return { valid: false, reason: swapCheck.reason };
          }
          movingUnits.push(occupant);
        }
      }
    }
  }

  // Target validation for enemy-targeted cards
  if (
    card.targeting === 'DIRECT_SAME_LANE' ||
    card.targeting === 'DIRECT_ADJACENT_LANE' ||
    card.targeting === 'INDIRECT_ANY' ||
    card.targeting === 'INDIRECT_AOE_CROSS' ||
    card.targeting === 'ENEMY_ANY'
  ) {
    if (
      (card.targeting === 'DIRECT_SAME_LANE' ||
        card.targeting === 'DIRECT_ADJACENT_LANE') &&
      sourceUnit &&
      hasSmokeOnTile(
        state,
        'PLAYER',
        sourceUnit.position.lane,
        sourceUnit.position.row,
      )
    ) {
      return {
        valid: false,
        reason: 'Cannot fire DIRECT attacks while in SMOKE.',
      };
    }
    const sourceLane: LaneIndex = sourceUnit ? sourceUnit.position.lane : 1;
    const validTargets = getValidEnemyTargets(state, card.targeting, sourceLane);
    if (validTargets.length === 0) {
      return {
        valid: false,
        reason: `No valid enemy targets for ${card.targeting}.`,
      };
    }
    if (options.targetTile) {
      const match = validTargets.some(
        (t) =>
          t.lane === options.targetTile!.lane &&
          t.row === options.targetTile!.row,
      );
      if (!match) {
        return {
          valid: false,
          reason: `Target (${options.targetTile.lane},${options.targetTile.row}) is not a valid target for ${card.targeting}.`,
        };
      }
    }
  }

  const costs = getEffectiveCosts(state, card, sourceUnit, movingUnits);
  const effectiveResourceCost = {
    ammo: costs.ammo,
    fuel: costs.fuel,
    supplies: costs.supplies,
  };
  if (state.cp < costs.cp) {
    return {
      valid: false,
      reason: `Insufficient CP (need ${costs.cp}, have ${state.cp}).`,
      effectiveCpCost: costs.cp,
      effectiveResourceCost,
    };
  }
  if (getTotalAvailableAmmo(state) < costs.ammo) {
    return {
      valid: false,
      reason: `Insufficient Ammo (need ${costs.ammo}, have ${getTotalAvailableAmmo(state)}).`,
      effectiveCpCost: costs.cp,
      effectiveResourceCost,
    };
  }
  if (state.resources.fuel < costs.fuel) {
    return {
      valid: false,
      reason: `Insufficient Fuel (need ${costs.fuel}, have ${state.resources.fuel}).`,
      effectiveCpCost: costs.cp,
      effectiveResourceCost,
    };
  }
  if (state.resources.supplies < costs.supplies) {
    return {
      valid: false,
      reason: `Insufficient Supplies (need ${costs.supplies}, have ${state.resources.supplies}).`,
      effectiveCpCost: costs.cp,
      effectiveResourceCost,
    };
  }

  return {
    valid: true,
    effectiveCpCost: costs.cp,
    effectiveResourceCost,
  };
}

function getStaticUnitDamageBonus(
  state: CombatState,
  card: CardDefinition,
  sourceUnit: CombatUnitState | null,
  targetRow: RowIndex,
): number {
  let bonus = 0;

  if (sourceUnit) {
    const mod = sourceUnit.mod_id ? MOD_BY_ID.get(sourceUnit.mod_id) : undefined;
    if (mod?.base_damage_bonus) {
      bonus += mod.base_damage_bonus;
    }
    if (
      sourceUnit.unit_id === 'unit_lg_howitzer' &&
      card.unit_tag === 'ARTILLERY'
    ) {
      bonus += 4;
    }
  }

  if (
    card.unit_tag === 'ARTILLERY' &&
    state.active_powers.includes('card_lg_siege_protocol')
  ) {
    bonus += 4;
  }

  if (
    (card.targeting === 'INDIRECT_ANY' ||
      card.targeting === 'INDIRECT_AOE_CROSS') &&
    targetRow === ROW_REAR &&
    state.relics.includes('relic_artillery_tables')
  ) {
    bonus += 2;
  }

  return bonus;
}

function applySiegeProtocolShred(
  state: CombatState,
  card: CardDefinition,
  enemyInstanceId: string,
): CombatState {
  if (
    card.unit_tag !== 'ARTILLERY' ||
    !state.active_powers.includes('card_lg_siege_protocol')
  ) {
    return state;
  }
  const target = state.enemy_units.find(
    (e) => e.instance_id === enemyInstanceId && e.current_hull > 0,
  );
  if (!target) {
    return state;
  }
  return {
    ...state,
    enemy_units: state.enemy_units.map((e) =>
      e.instance_id === enemyInstanceId && e.current_hull > 0
        ? {
            ...e,
            status_effects: applyStatusEffect(e, 'SHREDDED', 1),
          }
        : e,
    ),
    last_events: [
      ...state.last_events,
      {
        type: 'STATUS_APPLIED',
        targetSide: 'ENEMY',
        targetInstanceId: target.instance_id,
        coord: { lane: target.position.lane, row: target.position.row },
        statusId: 'SHREDDED',
        stacks: 1,
      },
    ],
  };
}

function resolveCardEffectsOnce(
  initialState: CombatState,
  card: CardDefinition,
  sourceUnit: CombatUnitState | null,
  options: PlayCardOptions,
  rng: Rng,
): CombatState {
  let state = initialState;

  // Resolve default enemy target tile if omitted
  const sourceLane: LaneIndex = sourceUnit ? sourceUnit.position.lane : 1;
  let resolvedEnemyTile: RelativeTileCoordinate | undefined = options.targetTile;
  if (
    !resolvedEnemyTile &&
    (card.targeting === 'DIRECT_SAME_LANE' ||
      card.targeting === 'DIRECT_ADJACENT_LANE' ||
      card.targeting === 'INDIRECT_ANY' ||
      card.targeting === 'INDIRECT_AOE_CROSS' ||
      card.targeting === 'ENEMY_ANY')
  ) {
    resolvedEnemyTile = getValidEnemyTargets(state, card.targeting, sourceLane)[0];
  }

  for (const effect of card.effects) {
    switch (effect.type) {
      case 'DAMAGE': {
        const hits = effect.hits ?? 1;
        const suppressed = sourceUnit ? hasStatus(sourceUnit, 'SUPPRESSED') : false;

        // Special case: Rolling Barrage hits all 3 tiles in selected enemy row
        if (card.id === 'card_lg_rolling_barrage') {
          const row: RowIndex = options.targetRow ?? resolvedEnemyTile?.row ?? ROW_FRONT;
          for (const lane of [0, 1, 2] as const) {
            const enemy = getEnemyUnitAt(state, lane, row);
            if (!enemy) {
              continue;
            }
            const massed = sourceUnit
              ? recordLeagueLaneFire(state, lane, sourceUnit)
              : { state, massedFireBonus: 0 };
            state = massed.state;
            const staticBonus = getStaticUnitDamageBonus(state, card, sourceUnit, row);
            const res = applyDamageToEnemyUnit(state, enemy.instance_id, {
              baseDamage: effect.value ?? 0,
              flatAttackerBonus: staticBonus + massed.massedFireBonus,
              attackerSuppressed: suppressed,
              armorPierce: effect.armor_pierce ?? 0,
              damageType: effect.damage_type,
              isAoe: true,
            });
            state = applySiegeProtocolShred(res.state, card, enemy.instance_id);
          }
          break;
        }

        // Special case: Airburst Shrapnel hits target tile and opposite row in same lane
        if (card.id === 'card_lg_shrapnel' && resolvedEnemyTile) {
          const lane = resolvedEnemyTile.lane;
          const massed = sourceUnit
            ? recordLeagueLaneFire(state, lane, sourceUnit)
            : { state, massedFireBonus: 0 };
          state = massed.state;
          for (const row of [ROW_FRONT, ROW_REAR] as const) {
            const enemy = getEnemyUnitAt(state, lane, row);
            if (!enemy) {
              continue;
            }
            const staticBonus = getStaticUnitDamageBonus(state, card, sourceUnit, row);
            const res = applyDamageToEnemyUnit(state, enemy.instance_id, {
              baseDamage: effect.value ?? 4,
              flatAttackerBonus: staticBonus + massed.massedFireBonus,
              attackerSuppressed: suppressed,
              damageType: effect.damage_type,
              isAoe: true,
            });
            state = applySiegeProtocolShred(res.state, card, enemy.instance_id);
          }
          break;
        }

        // Special case: INDIRECT_AOE_CROSS (White Phosphorus / Siege Shell)
        if (card.targeting === 'INDIRECT_AOE_CROSS' && resolvedEnemyTile) {
          const tiles = getCrossTiles(resolvedEnemyTile);
          state = {
            ...state,
            last_events: [
              ...state.last_events,
              {
                type: 'ATTACK_FIRED',
                attackerSide: 'PLAYER',
                attackerInstanceId: sourceUnit?.instance_id ?? 'player',
                from: sourceUnit
                  ? { lane: sourceUnit.position.lane, row: sourceUnit.position.row }
                  : { lane: 1, row: ROW_REAR },
                to: resolvedEnemyTile,
                targeting: 'INDIRECT_AOE_CROSS',
                isFlanking: false,
                damageType: effect.damage_type,
                aoeTiles: tiles,
              },
            ],
          };
          const massed = sourceUnit
            ? recordLeagueLaneFire(state, resolvedEnemyTile.lane, sourceUnit)
            : { state, massedFireBonus: 0 };
          state = massed.state;
          const hitEnemyIds = new Set<string>();
          for (const tile of tiles) {
            const enemy = getEnemyUnitAt(state, tile.lane, tile.row);
            if (!enemy || hitEnemyIds.has(enemy.instance_id)) {
              continue;
            }
            hitEnemyIds.add(enemy.instance_id);
            const staticBonus = getStaticUnitDamageBonus(state, card, sourceUnit, tile.row);
            const res = applyDamageToEnemyUnit(state, enemy.instance_id, {
              baseDamage: effect.value ?? 0,
              flatAttackerBonus: staticBonus + massed.massedFireBonus,
              attackerSuppressed: suppressed,
              damageType: effect.damage_type,
              isAoe: true,
            });
            state = applySiegeProtocolShred(res.state, card, enemy.instance_id);
          }
          break;
        }

        // Standard single-target / multi-hit damage
        if (!resolvedEnemyTile) {
          break;
        }
        const enemy = getEnemyUnitAt(
          state,
          resolvedEnemyTile.lane,
          resolvedEnemyTile.row,
        );
        if (!enemy) {
          break;
        }

        let baseDamage = effect.value ?? 0;
        if (card.id === 'card_lg_armored_spear' && sourceUnit) {
          const effArmor = getEffectiveUnitArmor(state, sourceUnit);
          baseDamage = effArmor * 3 + sourceUnit.shield;
        } else if (
          card.id === 'card_lg_counterbattery' &&
          (enemy.current_intent?.action.targeting === 'INDIRECT_ANY' ||
            enemy.current_intent?.action.targeting === 'INDIRECT_AOE_CROSS')
        ) {
          baseDamage += 6;
        }

        const isFlankingShot =
          card.targeting === 'DIRECT_SAME_LANE' &&
          resolveDirectSameLaneTarget(state, 'ENEMY', sourceLane).isFlanking;

        for (let hit = 0; hit < hits; hit += 1) {
          state = {
            ...state,
            last_events: [
              ...state.last_events,
              {
                type: 'ATTACK_FIRED',
                attackerSide: 'PLAYER',
                attackerInstanceId: sourceUnit?.instance_id ?? 'player',
                from: sourceUnit
                  ? { lane: sourceUnit.position.lane, row: sourceUnit.position.row }
                  : { lane: sourceLane, row: ROW_FRONT },
                to: resolvedEnemyTile,
                targeting: card.targeting ?? 'DIRECT_SAME_LANE',
                isFlanking: isFlankingShot,
                damageType: effect.damage_type,
              },
            ],
          };
          const massed = sourceUnit
            ? recordLeagueLaneFire(state, resolvedEnemyTile.lane, sourceUnit)
            : { state, massedFireBonus: 0 };
          state = massed.state;
          const staticBonus = getStaticUnitDamageBonus(
            state,
            card,
            sourceUnit,
            resolvedEnemyTile.row,
          );
          const res = applyDamageToEnemyUnit(state, enemy.instance_id, {
            baseDamage,
            flatAttackerBonus: staticBonus + massed.massedFireBonus,
            attackerSuppressed: suppressed,
            armorPierce: effect.armor_pierce ?? 0,
            damageType: effect.damage_type,
            isAoe: false,
          });
          state = res.state;

          // Siege Protocol applies 1 SHREDDED on every ARTILLERY attack
          state = applySiegeProtocolShred(state, card, enemy.instance_id);
        }
        break;
      }

      case 'SHIELD': {
        const shieldAmount = effect.value ?? 0;
        if (card.id === 'card_lg_steel_wall') {
          state = {
            ...state,
            player_units: state.player_units.map((u) =>
              u.current_hull > 0 && u.position.row === ROW_FRONT
                ? { ...u, shield: u.shield + shieldAmount }
                : u,
            ),
          };
        } else if (
          card.id === 'card_lg_convoy_push' ||
          card.targeting === 'ALLY_ALL'
        ) {
          const shieldedEvents: CombatState['last_events'] = [];
          state = {
            ...state,
            player_units: state.player_units.map((u) => {
              if (u.current_hull <= 0) {
                return u;
              }
              shieldedEvents.push({
                type: 'SHIELD_GAINED',
                targetSide: 'PLAYER',
                targetInstanceId: u.instance_id,
                coord: { lane: u.position.lane, row: u.position.row },
                amount: shieldAmount,
              });
              return { ...u, shield: u.shield + shieldAmount };
            }),
            last_events: [...state.last_events, ...shieldedEvents],
          };
        } else if (card.id === 'card_lg_bayonet_screen' && sourceUnit && options.destinationTile) {
          const swappedPartner = getPlayerUnitAt(
            state,
            options.destinationTile.lane,
            options.destinationTile.row,
          );
          const ids = new Set<string>([sourceUnit.instance_id]);
          if (swappedPartner) {
            ids.add(swappedPartner.instance_id);
          }
          state = {
            ...state,
            player_units: state.player_units.map((u) =>
              ids.has(u.instance_id) && u.current_hull > 0
                ? { ...u, shield: u.shield + shieldAmount }
                : u,
            ),
          };
        } else if (card.id === 'card_lg_ht_overwatch' && sourceUnit) {
          const rearAlly =
            sourceUnit.position.row === ROW_FRONT
              ? getPlayerUnitAt(state, sourceUnit.position.lane, ROW_REAR)
              : null;
          if (rearAlly) {
            state = {
              ...state,
              player_units: state.player_units.map((u) =>
                u.instance_id === rearAlly.instance_id
                  ? { ...u, shield: u.shield + shieldAmount }
                  : u,
              ),
              last_events: [
                ...state.last_events,
                {
                  type: 'SHIELD_GAINED',
                  targetSide: 'PLAYER',
                  targetInstanceId: rearAlly.instance_id,
                  coord: {
                    lane: rearAlly.position.lane,
                    row: rearAlly.position.row,
                  },
                  amount: shieldAmount,
                },
              ],
            };
          }
        } else if (card.id === 'card_lg_landship_bastion' && sourceUnit) {
          const adjShield = shieldAmount >= 13 ? 6 : 4;
          const shieldedEvents: CombatState['last_events'] = [];
          state = {
            ...state,
            player_units: state.player_units.map((u) => {
              if (u.current_hull <= 0) {
                return u;
              }
              if (u.instance_id === sourceUnit.instance_id) {
                shieldedEvents.push({
                  type: 'SHIELD_GAINED',
                  targetSide: 'PLAYER',
                  targetInstanceId: u.instance_id,
                  coord: { lane: u.position.lane, row: u.position.row },
                  amount: shieldAmount,
                });
                return { ...u, shield: u.shield + shieldAmount };
              }
              if (isOrthogonallyAdjacent(sourceUnit.position, u.position)) {
                shieldedEvents.push({
                  type: 'SHIELD_GAINED',
                  targetSide: 'PLAYER',
                  targetInstanceId: u.instance_id,
                  coord: { lane: u.position.lane, row: u.position.row },
                  amount: adjShield,
                });
                return { ...u, shield: u.shield + adjShield };
              }
              return u;
            }),
            last_events: [...state.last_events, ...shieldedEvents],
          };
        } else {
          const targetId = options.targetUnitId ?? sourceUnit?.instance_id;
          if (targetId) {
            const targetUnit = state.player_units.find(
              (u) => u.instance_id === targetId && u.current_hull > 0,
            );
            state = {
              ...state,
              player_units: state.player_units.map((u) =>
                u.instance_id === targetId && u.current_hull > 0
                  ? { ...u, shield: u.shield + shieldAmount }
                  : u,
              ),
              last_events: targetUnit
                ? [
                    ...state.last_events,
                    {
                      type: 'SHIELD_GAINED',
                      targetSide: 'PLAYER',
                      targetInstanceId: targetUnit.instance_id,
                      coord: {
                        lane: targetUnit.position.lane,
                        row: targetUnit.position.row,
                      },
                      amount: shieldAmount,
                    },
                  ]
                : state.last_events,
            };
          }
        }
        break;
      }

      case 'APPLY_STATUS': {
        if (!effect.status_id) {
          break;
        }
        const amount = effect.duration ?? effect.value ?? 1;
        if (effect.status_id === 'SMOKE') {
          let smokeTile: RelativeTileCoordinate | null = null;
          if (card.targeting === 'TILE_ANY' && options.targetTile) {
            smokeTile = options.targetTile;
          } else {
            const ally =
              (options.targetUnitId
                ? state.player_units.find(
                    (u) => u.instance_id === options.targetUnitId,
                  )
                : sourceUnit) ?? null;
            if (ally) {
              smokeTile = { lane: ally.position.lane, row: ally.position.row };
            }
          }
          if (smokeTile) {
            state = {
              ...state,
              tile_statuses: [
                ...state.tile_statuses,
                {
                  side: 'PLAYER',
                  lane: smokeTile.lane,
                  row: smokeTile.row,
                  status_id: 'SMOKE',
                  duration: amount,
                },
              ],
              last_events: [
                ...state.last_events,
                {
                  type: 'STATUS_APPLIED',
                  targetSide: 'PLAYER',
                  coord: smokeTile,
                  statusId: 'SMOKE',
                  stacks: amount,
                },
              ],
            };
          }
        } else if (effect.status_id === 'BARRICADE') {
          if (sourceUnit) {
            state = {
              ...state,
              player_units: state.player_units.map((u) =>
                u.instance_id === sourceUnit.instance_id
                  ? {
                      ...u,
                      status_effects: applyStatusEffect(u, 'BARRICADE', amount),
                    }
                  : u,
              ),
              last_events: [
                ...state.last_events,
                {
                  type: 'STATUS_APPLIED',
                  targetSide: 'PLAYER',
                  targetInstanceId: sourceUnit.instance_id,
                  coord: {
                    lane: sourceUnit.position.lane,
                    row: sourceUnit.position.row,
                  },
                  statusId: 'BARRICADE',
                  stacks: amount,
                },
              ],
            };
          }
        } else if (effect.status_id === 'FORTIFIED') {
          if (card.id === 'card_lg_steel_wall') {
            state = {
              ...state,
              player_units: state.player_units.map((u) =>
                u.current_hull > 0 && u.position.row === ROW_FRONT
                  ? {
                      ...u,
                      status_effects: applyStatusEffect(u, 'FORTIFIED', amount),
                    }
                  : u,
              ),
            };
          } else {
            const targetId = options.targetUnitId ?? sourceUnit?.instance_id;
            const targetUnit = targetId
              ? state.player_units.find(
                  (u) => u.instance_id === targetId && u.current_hull > 0,
                )
              : undefined;
            if (targetUnit) {
              state = {
                ...state,
                player_units: state.player_units.map((u) =>
                  u.instance_id === targetUnit.instance_id
                    ? {
                        ...u,
                        status_effects: applyStatusEffect(u, 'FORTIFIED', amount),
                      }
                    : u,
                ),
                last_events: [
                  ...state.last_events,
                  {
                    type: 'STATUS_APPLIED',
                    targetSide: 'PLAYER',
                    targetInstanceId: targetUnit.instance_id,
                    coord: {
                      lane: targetUnit.position.lane,
                      row: targetUnit.position.row,
                    },
                    statusId: 'FORTIFIED',
                    stacks: amount,
                  },
                ],
              };
            }
          }
        } else if (resolvedEnemyTile) {
          const targetTiles =
            card.targeting === 'INDIRECT_AOE_CROSS'
              ? getCrossTiles(resolvedEnemyTile)
              : [resolvedEnemyTile];

          for (const tile of targetTiles) {
            const enemy = getEnemyUnitAt(state, tile.lane, tile.row);
            if (!enemy) {
              continue;
            }
            if (
              card.id === 'card_lg_counterbattery' &&
              effect.status_id === 'STUNNED' &&
              enemy.current_intent?.action.targeting !== 'INDIRECT_ANY' &&
              enemy.current_intent?.action.targeting !== 'INDIRECT_AOE_CROSS'
            ) {
              continue;
            }
            state = {
              ...state,
              enemy_units: state.enemy_units.map((e) =>
                e.instance_id === enemy.instance_id && e.current_hull > 0
                  ? {
                      ...e,
                      status_effects: applyStatusEffect(
                        e,
                        effect.status_id!,
                        amount,
                      ),
                    }
                  : e,
              ),
              last_events: [
                ...state.last_events,
                {
                  type: 'STATUS_APPLIED',
                  targetSide: 'ENEMY',
                  targetInstanceId: enemy.instance_id,
                  coord: { lane: tile.lane, row: tile.row },
                  statusId: effect.status_id,
                  stacks: amount,
                },
              ],
            };
          }
        }
        break;
      }

      case 'MOVE':
      case 'SWAP': {
        const moverId = options.targetUnitId ?? sourceUnit?.instance_id;
        if (!moverId || !options.destinationTile) {
          break;
        }
        const occupant = getPlayerUnitAt(
          state,
          options.destinationTile.lane,
          options.destinationTile.row,
        );
        if (occupant && effect.type === 'SWAP') {
          state = swapPlayerUnits(state, moverId, occupant.instance_id).state;
        } else if (!occupant) {
          state = movePlayerUnit(state, moverId, options.destinationTile).state;
        }
        break;
      }

      case 'ESCAPE_PROGRESS': {
        // Zero Fuel Lock: escape_progress cannot increase if fuel == 0 (check before/during play)
        if (state.escape_target !== null) {
          const nextProgress = state.escape_progress + (effect.value ?? 1);
          state = {
            ...state,
            escape_progress: nextProgress,
            last_events: [
              ...state.last_events,
              {
                type: 'ESCAPE_ADVANCED',
                progress: nextProgress,
                target: state.escape_target,
              },
            ],
          };
        }
        break;
      }

      case 'DRAW': {
        if (card.id === 'card_lg_concentrate' && resolvedEnemyTile) {
          if (state.lane_fire_count[resolvedEnemyTile.lane] >= 1) {
            state = drawCards(state, effect.value ?? 1, rng);
          }
        } else {
          state = drawCards(state, effect.value ?? 1, rng);
        }
        break;
      }

      case 'DISCARD': {
        let toDiscard = options.discardCardInstanceId
          ? state.hand.find(
              (c) => c.instance_id === options.discardCardInstanceId,
            )
          : undefined;
        if (!toDiscard && state.hand.length > 0) {
          // Deterministic fallback when no explicit discard target is supplied:
          // prioritize GRIDLOCK / OVERHEAT (triggering Requisition Order +1 CP), else last card in hand.
          toDiscard =
            state.hand.find(
              (c) =>
                c.card_id === 'card_gridlock' || c.card_id === 'card_overheat',
            ) ?? state.hand[state.hand.length - 1];
        }
        if (toDiscard) {
          const bonusCp =
            card.id === 'card_lg_logistics_order' &&
            (toDiscard.card_id === 'card_gridlock' ||
              toDiscard.card_id === 'card_overheat')
              ? 1
              : 0;
          state = {
            ...state,
            cp: state.cp + bonusCp,
            hand: state.hand.filter(
              (c) => c.instance_id !== toDiscard.instance_id,
            ),
            discard_pile: [...state.discard_pile, toDiscard],
          };
        }
        break;
      }

      case 'GAIN_CP': {
        state = { ...state, cp: state.cp + (effect.value ?? 0) };
        break;
      }

      case 'GAIN_RESOURCE': {
        if (effect.resource === 'ammo') {
          state = { ...state, temp_ammo: state.temp_ammo + (effect.value ?? 0) };
        }
        break;
      }

      case 'GAIN_ARMOR_TEMP': {
        if (
          sourceUnit &&
          (effect.requires_row === undefined ||
            sourceUnit.position.row === effect.requires_row)
        ) {
          state = {
            ...state,
            player_units: state.player_units.map((u) =>
              u.instance_id === sourceUnit.instance_id
                ? { ...u, temp_armor: u.temp_armor + (effect.value ?? 0) }
                : u,
            ),
          };
        }
        break;
      }

      case 'HEAL_HULL': {
        const targetId = options.targetUnitId ?? sourceUnit?.instance_id;
        if (targetId) {
          const healEvents: CombatState['last_events'] = [];
          state = {
            ...state,
            player_units: state.player_units.map((u) => {
              if (u.instance_id !== targetId || u.current_hull <= 0) {
                return u;
              }
              const def = UNIT_BY_ID.get(u.unit_id);
              if (!def?.tags.includes('VEHICLE')) {
                return u;
              }
              const nextHull = Math.min(
                u.max_hull,
                u.current_hull + (effect.value ?? 0),
              );
              const healed = nextHull - u.current_hull;
              if (healed > 0) {
                healEvents.push({
                  type: 'UNIT_HEALED',
                  targetSide: 'PLAYER',
                  targetInstanceId: u.instance_id,
                  coord: { lane: u.position.lane, row: u.position.row },
                  amount: healed,
                });
              }
              return {
                ...u,
                current_hull: nextHull,
              };
            }),
            last_events: [...state.last_events, ...healEvents],
          };
        }
        break;
      }

      case 'ADD_CARD_TO_DISCARD': {
        if (effect.card_id) {
          const added: CombatCardInstance = {
            instance_id: `${effect.card_id}_gen_${state.turn}_${state.discard_pile.length + 1}`,
            card_id: effect.card_id,
            upgraded: false,
          };
          state = {
            ...state,
            discard_pile: [...state.discard_pile, added],
          };
        }
        break;
      }

      case 'COST_REDUCTION': {
        state = {
          ...state,
          next_artillery_discount: { cp: 1, ammo: 1 },
        };
        break;
      }

      case 'REPEAT_NEXT_CARD': {
        state = {
          ...state,
          repeat_next_armored_or_artillery: true,
        };
        break;
      }

      case 'FIRE_ALL_IN_LANE': {
        const lane: LaneIndex = options.targetLane ?? 1;
        const targetTile = resolveDirectLaneTarget(state, 'ENEMY', lane);
        if (!targetTile) {
          break;
        }
        for (const ally of getAlivePlayerUnits(state)) {
          if (hasStatus(ally, 'STUNNED')) {
            continue;
          }
          const def = UNIT_BY_ID.get(ally.unit_id);
          if (!def?.targeting) {
            continue;
          }
          if (
            (def.targeting === 'DIRECT_SAME_LANE' ||
              def.targeting === 'DIRECT_ADJACENT_LANE') &&
            hasSmokeOnTile(state, 'PLAYER', ally.position.lane, ally.position.row)
          ) {
            continue;
          }
          const canHit =
            def.targeting === 'INDIRECT_ANY' ||
            def.targeting === 'INDIRECT_AOE_CROSS' ||
            (def.targeting === 'DIRECT_SAME_LANE' && ally.position.lane === lane) ||
            (def.targeting === 'DIRECT_ADJACENT_LANE' &&
              Math.abs(ally.position.lane - lane) <= 1);
          if (!canHit) {
            continue;
          }
          const currentTargetTile = resolveDirectLaneTarget(state, 'ENEMY', lane);
          if (!currentTargetTile) {
            break;
          }
          const enemy = getEnemyUnitAt(
            state,
            currentTargetTile.lane,
            currentTargetTile.row,
          );
          if (!enemy) {
            break;
          }
          const massed = recordLeagueLaneFire(state, lane, ally);
          state = massed.state;
          const res = applyDamageToEnemyUnit(state, enemy.instance_id, {
            baseDamage: effect.value ?? 5,
            flatAttackerBonus: massed.massedFireBonus,
            attackerSuppressed: hasStatus(ally, 'SUPPRESSED'),
          });
          state = res.state;
        }
        break;
      }

      case 'POWER_BUFF': {
        if (!state.active_powers.includes(card.id)) {
          state = {
            ...state,
            active_powers: [...state.active_powers, card.id],
          };
        }
        break;
      }

      default:
        break;
    }
  }

  return state;
}

export function resolvePlayCard(
  initialState: CombatState,
  cardInstanceId: string,
  options: PlayCardOptions,
  rng: Rng,
): CombatState {
  const validation = validatePlayCard(initialState, cardInstanceId, options);
  if (!validation.valid) {
    throw new Error(validation.reason ?? 'Invalid card play.');
  }

  const cardInst = initialState.hand.find(
    (c) => c.instance_id === cardInstanceId,
  )!;
  const baseCard = CARD_BY_ID.get(cardInst.card_id)!;
  const card = getEffectiveCardDef(baseCard, cardInst.upgraded);
  const sourceUnit = resolveSourceUnit(initialState, card, options);

  const cpCost = validation.effectiveCpCost ?? 0;
  const ammoCost = validation.effectiveResourceCost?.ammo ?? 0;
  const fuelCost = validation.effectiveResourceCost?.fuel ?? 0;
  const suppliesCost = validation.effectiveResourceCost?.supplies ?? 0;

  // Deduct ammo from temp_ammo first, then persistent resources.ammo
  const tempAmmoUsed = Math.min(initialState.temp_ammo, ammoCost);
  const persistentAmmoUsed = ammoCost - tempAmmoUsed;

  const dieselInjectorTriggered =
    (card.resource_cost.fuel ?? 0) > 0 &&
    fuelCost === 0 &&
    initialState.relics.includes('relic_diesel_injector') &&
    card.unit_tag === 'VEHICLE';

  let state: CombatState = {
    ...initialState,
    cp: initialState.cp - cpCost,
    temp_ammo: initialState.temp_ammo - tempAmmoUsed,
    resources: {
      ...initialState.resources,
      ammo: initialState.resources.ammo - persistentAmmoUsed,
      fuel: initialState.resources.fuel - fuelCost,
      supplies: initialState.resources.supplies - suppliesCost,
    },
    diesel_injector_used_this_turn:
      initialState.diesel_injector_used_this_turn || dieselInjectorTriggered,
    next_artillery_discount:
      card.unit_tag === 'ARTILLERY' ? null : initialState.next_artillery_discount,
    hand: initialState.hand.filter((c) => c.instance_id !== cardInstanceId),
    last_events: [
      ...initialState.last_events,
      {
        type: 'CARD_PLAYED',
        cardId: card.id,
        cardName: card.name,
        cpCost,
      },
    ],
    log: [...initialState.log, `Played ${card.name} (${card.id}).`],
  };

  const shouldRepeat =
    state.repeat_next_armored_or_artillery &&
    (card.unit_tag === 'ARMORED' || card.unit_tag === 'ARTILLERY') &&
    card.id !== 'card_lg_breach_loader';

  if (shouldRepeat) {
    state = { ...state, repeat_next_armored_or_artillery: false };
  }

  const executions = shouldRepeat ? 2 : 1;
  for (let i = 0; i < executions; i += 1) {
    state = resolveCardEffectsOnce(state, card, sourceUnit, options, rng);
  }

  // Mark source unit as having fired if the card dealt damage
  if (sourceUnit && card.effects.some((e) => e.type === 'DAMAGE')) {
    state = {
      ...state,
      player_units: state.player_units.map((u) =>
        u.instance_id === sourceUnit.instance_id
          ? { ...u, has_fired_this_combat: true }
          : u,
      ),
    };
  }

  // War Economy Power: when spending Ammo or Fuel on a card, +4 Shield on Supply Truck and Draw 1 (max 1/turn)
  if (
    (ammoCost > 0 || fuelCost > 0) &&
    state.active_powers.includes('card_lg_war_economy') &&
    !state.war_economy_triggered_this_turn
  ) {
    const supplyTruck = getAlivePlayerUnits(state).find((u) =>
      UNIT_BY_ID.get(u.unit_id)?.tags.includes('SUPPLY'),
    );
    state = {
      ...state,
      war_economy_triggered_this_turn: true,
      player_units: supplyTruck
        ? state.player_units.map((u) =>
            u.instance_id === supplyTruck.instance_id
              ? { ...u, shield: u.shield + 4 }
              : u,
          )
        : state.player_units,
    };
    state = drawCards(state, 1, rng);
  }

  // Route played card to exhaust_pile or discard_pile
  if (
    card.keywords.includes('EXHAUST') ||
    card.keywords.includes('POWER')
  ) {
    state = { ...state, exhaust_pile: [...state.exhaust_pile, cardInst] };
  } else {
    state = { ...state, discard_pile: [...state.discard_pile, cardInst] };
  }

  return state;
}

/**
 * Pure headless damage preview for hovering a playable attack card over a target enemy tile.
 * Returns null if the card does not deal direct/indirect damage to that tile.
 */
export function predictCardTargetDamage(
  state: CombatState,
  cardInstanceId: string,
  targetTile: RelativeTileCoordinate,
  sourceUnitId?: string,
): PredictedDamage | null {
  const cardInst = state.hand.find((c) => c.instance_id === cardInstanceId);
  if (!cardInst) {
    return null;
  }
  const baseCard = CARD_BY_ID.get(cardInst.card_id);
  if (!baseCard) {
    return null;
  }
  const card = getEffectiveCardDef(baseCard, cardInst.upgraded);
  const dmgEffect = card.effects.find((e) => e.type === 'DAMAGE');
  if (!dmgEffect) {
    return null;
  }
  const enemy = getEnemyUnitAt(state, targetTile.lane, targetTile.row);
  if (!enemy) {
    return null;
  }

  const sourceUnit = resolveSourceUnit(state, card, { sourceUnitId });
  const sourceLane: LaneIndex = sourceUnit ? sourceUnit.position.lane : 1;
  const isFlanking =
    card.targeting === 'DIRECT_SAME_LANE' &&
    resolveDirectSameLaneTarget(state, 'ENEMY', sourceLane).isFlanking;

  const hits = dmgEffect.hits ?? 1;
  let baseDamage = dmgEffect.value ?? 0;
  if (card.id === 'card_lg_armored_spear' && sourceUnit) {
    baseDamage = getEffectiveUnitArmor(state, sourceUnit) * 3 + sourceUnit.shield;
  } else if (
    card.id === 'card_lg_counterbattery' &&
    (enemy.current_intent?.action.targeting === 'INDIRECT_ANY' ||
      enemy.current_intent?.action.targeting === 'INDIRECT_AOE_CROSS')
  ) {
    baseDamage += 6;
  }

  const suppressed = sourceUnit ? hasStatus(sourceUnit, 'SUPPRESSED') : false;
  const marked = hasStatus(enemy, 'MARKED');
  const enemyArmor = getEffectiveEnemyArmor(enemy);
  const armorPierce = dmgEffect.armor_pierce ?? 0;
  const staticBonus = getStaticUnitDamageBonus(
    state,
    card,
    sourceUnit,
    targetTile.row,
  );

  let simLaneCount = state.lane_fire_count[targetTile.lane];
  let simShield = enemy.shield;
  let totalDamage = 0;
  let totalArmorBlocked = 0;
  let totalShieldAbsorbed = 0;
  let totalHullDamage = 0;

  for (let i = 0; i < hits; i += 1) {
    let massedBonus = 0;
    if (state.faction_id === 'faction_league' && sourceUnit) {
      simLaneCount += sourceUnit.unit_id === 'unit_lg_flaktruck' ? 2 : 1;
      massedBonus = simLaneCount >= 2 ? (simLaneCount - 1) * 2 : 0;
    }

    let preArmor = Math.max(0, baseDamage + staticBonus + massedBonus);
    if (suppressed) {
      preArmor = Math.floor(preArmor * 0.5);
    }
    if (marked) {
      preArmor = Math.floor(preArmor * 1.5);
    }
    const netArmor = Math.max(0, enemyArmor - armorPierce);
    const afterArmor = Math.max(0, preArmor - netArmor);
    const armorBlocked = Math.max(0, preArmor - afterArmor);
    const shieldAbsorbed = Math.min(simShield, afterArmor);
    simShield -= shieldAbsorbed;
    const hullDamage = afterArmor - shieldAbsorbed;

    totalDamage += afterArmor;
    totalArmorBlocked += armorBlocked;
    totalShieldAbsorbed += shieldAbsorbed;
    totalHullDamage += hullDamage;
  }

  return {
    totalDamage,
    armorBlocked: totalArmorBlocked,
    shieldAbsorbed: totalShieldAbsorbed,
    hullDamage: totalHullDamage,
    hits,
    isFlanking,
  };
}
