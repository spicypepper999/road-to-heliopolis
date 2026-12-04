import { ENEMY_BY_ID, UNIT_BY_ID } from '../../data';
import type {
  EnemyIntentAction,
  LaneIndex,
  RelativeTileCoordinate,
  RowIndex,
} from '../../types';
import {
  applyDamageToEnemyUnit,
  applyDamageToPlayerUnit,
  getEffectiveUnitArmor,
} from './damagePipeline';
import {
  getAdjacentLanes,
  getAliveEnemyUnits,
  getAlivePlayerUnits,
  getCrossTiles,
  getEnemyUnitAt,
  getPlayerUnitAt,
  hasSmokeOnTile,
  resolveDirectLaneTarget,
  resolveDirectSameLaneTarget,
  ROW_FRONT,
  ROW_REAR,
} from './grid';
import { getRigidDoctrineFlankDamageBonus } from './passives';
import { pickWeighted, type Rng } from './rng';
import {
  applyStatusEffect,
  decayEnemyTurnStartStatuses,
  decayUnitTurnEndStatuses,
  getStatusStacks,
  hasStatus,
} from './statusEffects';
import type {
  CombatEnemyState,
  CombatState,
  EnemyIntentState,
  TelegraphedLaneWeapon,
} from './types';

function pickLowestArmorPlayerTile(
  state: CombatState,
): RelativeTileCoordinate | undefined {
  const alive = getAlivePlayerUnits(state);
  if (alive.length === 0) {
    return undefined;
  }
  const sorted = [...alive].sort((a, b) => {
    const armorDiff =
      getEffectiveUnitArmor(state, a) - getEffectiveUnitArmor(state, b);
    if (armorDiff !== 0) {
      return armorDiff;
    }
    if (a.position.row !== b.position.row) {
      return a.position.row - b.position.row;
    }
    return a.position.lane - b.position.lane;
  });
  const chosen = sorted[0];
  return chosen
    ? { lane: chosen.position.lane, row: chosen.position.row }
    : undefined;
}

function pickRandomOccupiedPlayerTiles(
  state: CombatState,
  count: number,
  rng: Rng,
): RelativeTileCoordinate[] {
  const alive = getAlivePlayerUnits(state);
  if (alive.length === 0) {
    return [];
  }
  const pool = alive.map((u) => ({
    lane: u.position.lane,
    row: u.position.row,
  }));
  const picked: RelativeTileCoordinate[] = [];
  for (let i = 0; i < count && pool.length > 0; i += 1) {
    const idx = Math.floor(rng.next() * pool.length);
    const [item] = pool.splice(idx, 1);
    if (item) {
      picked.push(item);
    }
  }
  return picked;
}

export function rollIntentForEnemy(
  state: CombatState,
  enemy: CombatEnemyState,
  rng: Rng,
): EnemyIntentState | null {
  if (enemy.current_hull <= 0) {
    return null;
  }
  const def = ENEMY_BY_ID.get(enemy.enemy_id);
  if (!def || def.intents.length === 0) {
    return null;
  }

  if (def.intent_mode === 'MULTI_WEAPON') {
    const laneWeapons: TelegraphedLaneWeapon[] = def.intents.map((action) => {
      const lane = (action.lane_weapon ?? enemy.position.lane) as LaneIndex;
      let lockedTarget: RelativeTileCoordinate | undefined;
      let lockedTargets: RelativeTileCoordinate[] | undefined;
      let previewTarget: RelativeTileCoordinate | null | undefined;
      let isFlanking = false;

      if (action.targeting === 'DIRECT_SAME_LANE') {
        const directRes = resolveDirectSameLaneTarget(state, 'PLAYER', lane);
        previewTarget = directRes.targetCoord;
        isFlanking = directRes.isFlanking;
        if (action.telegraphed) {
          lockedTarget = directRes.targetCoord ?? { lane, row: ROW_FRONT };
        }
      } else if (action.telegraphed) {
        lockedTarget =
          resolveDirectLaneTarget(state, 'PLAYER', lane) ?? {
            lane,
            row: ROW_FRONT,
          };
      }
      if (action.random_tiles_count) {
        lockedTargets = pickRandomOccupiedPlayerTiles(
          state,
          action.random_tiles_count,
          rng,
        );
      }

      return {
        lane,
        action,
        locked_target: lockedTarget,
        locked_targets: lockedTargets,
        preview_target: previewTarget,
        isFlanking,
      };
    });

    const primary = def.intents[0];
    if (!primary) {
      return null;
    }
    return {
      action: primary,
      lane_weapons: laneWeapons,
    };
  }

  let selectedAction: EnemyIntentAction;
  if (def.intent_mode === 'CYCLIC') {
    const cycleIndex = enemy.turn_counter % def.intents.length;
    const found = def.intents[cycleIndex] ?? def.intents[0];
    if (!found) {
      return null;
    }
    selectedAction = found;
  } else {
    selectedAction = pickWeighted(def.intents, rng);
  }

  let lockedTarget: RelativeTileCoordinate | undefined;
  let lockedTargets: RelativeTileCoordinate[] | undefined;
  let previewTarget: RelativeTileCoordinate | null | undefined;
  let isFlanking = false;

  if (selectedAction.targeting === 'DIRECT_SAME_LANE') {
    const directRes = resolveDirectSameLaneTarget(
      state,
      'PLAYER',
      enemy.position.lane,
    );
    previewTarget = directRes.targetCoord;
    isFlanking = directRes.isFlanking;
    if (selectedAction.telegraphed) {
      lockedTarget = directRes.targetCoord ?? {
        lane: enemy.position.lane,
        row: ROW_FRONT,
      };
    }
  } else if (selectedAction.telegraphed) {
    if (selectedAction.targeting === 'INDIRECT_AOE_CROSS') {
      const center: RelativeTileCoordinate = { lane: 1, row: ROW_FRONT };
      lockedTarget = center;
      lockedTargets = getCrossTiles(center);
    } else if (selectedAction.targeting === 'INDIRECT_ANY') {
      lockedTarget = pickLowestArmorPlayerTile(state);
    } else {
      lockedTarget =
        resolveDirectLaneTarget(state, 'PLAYER', enemy.position.lane) ?? {
          lane: enemy.position.lane,
          row: ROW_FRONT,
        };
    }
  }

  return {
    action: selectedAction,
    locked_target: lockedTarget,
    locked_targets: lockedTargets,
    preview_target: previewTarget,
    isFlanking,
  };
}

/**
 * Dynamically re-evaluates DIRECT_SAME_LANE enemy intents whenever board occupancy
 * or SMOKE changes (e.g., player moves into or vacates a lane).
 */
export function refreshDynamicEnemyIntents(state: CombatState): CombatState {
  const nextEnemies = state.enemy_units.map((enemy) => {
    if (enemy.current_hull <= 0 || !enemy.current_intent) {
      return enemy;
    }

    const intent = enemy.current_intent;
    if (intent.lane_weapons && intent.lane_weapons.length > 0) {
      const updatedWeapons = intent.lane_weapons.map((weapon) => {
        if (weapon.action.targeting !== 'DIRECT_SAME_LANE') {
          return weapon;
        }
        const resolved = resolveDirectSameLaneTarget(
          state,
          'PLAYER',
          weapon.lane,
        );
        return {
          ...weapon,
          preview_target: resolved.targetCoord,
          isFlanking: resolved.isFlanking,
          locked_target: weapon.action.telegraphed
            ? (resolved.targetCoord ?? { lane: weapon.lane, row: ROW_FRONT })
            : weapon.locked_target,
        };
      });
      return {
        ...enemy,
        current_intent: {
          ...intent,
          lane_weapons: updatedWeapons,
        },
      };
    }

    if (intent.action.targeting !== 'DIRECT_SAME_LANE') {
      return enemy;
    }

    const resolved = resolveDirectSameLaneTarget(
      state,
      'PLAYER',
      enemy.position.lane,
    );
    return {
      ...enemy,
      current_intent: {
        ...intent,
        preview_target: resolved.targetCoord,
        isFlanking: resolved.isFlanking,
        locked_target: intent.action.telegraphed
          ? (resolved.targetCoord ?? {
              lane: enemy.position.lane,
              row: ROW_FRONT,
            })
          : intent.locked_target,
      },
    };
  });

  return {
    ...state,
    enemy_units: nextEnemies,
  };
}

export function rollAllEnemyIntents(
  state: CombatState,
  rng: Rng,
): CombatState {
  const nextEnemies = state.enemy_units.map((enemy) => ({
    ...enemy,
    current_intent: rollIntentForEnemy(state, enemy, rng),
  }));
  return {
    ...state,
    enemy_units: nextEnemies,
  };
}

export const BATTLE_ESCALATION_START_TURN = 15;
export const BATTLE_ESCALATION_SMOKE_BYPASS_TURN = 18;

/**
 * Battle Escalation stalemate prevention: starting Turn 15, enemies gain +(turn - 14) * 2
 * flat bonus damage on all attacks (Turn 15: +2, Turn 16: +4, etc.).
 */
export function getBattleEscalationBonus(turn: number): number {
  return turn >= BATTLE_ESCALATION_START_TURN
    ? (turn - (BATTLE_ESCALATION_START_TURN - 1)) * 2
    : 0;
}

function pickNearestAlivePlayerTile(
  state: CombatState,
  fromLane: LaneIndex,
): RelativeTileCoordinate | null {
  const alive = getAlivePlayerUnits(state);
  if (alive.length === 0) return null;
  const sorted = [...alive].sort((a, b) => {
    const distDiff =
      Math.abs(a.position.lane - fromLane) -
      Math.abs(b.position.lane - fromLane);
    if (distDiff !== 0) return distDiff;
    if (a.position.row !== b.position.row) return a.position.row - b.position.row;
    return a.position.lane - b.position.lane;
  });
  const target = sorted[0];
  return target ? { lane: target.position.lane, row: target.position.row } : null;
}

function getEnemyAllyDamageBuff(state: CombatState): number {
  return getAliveEnemyUnits(state).reduce((bonus, enemy) => {
    const def = ENEMY_BY_ID.get(enemy.enemy_id);
    const buff =
      def?.intents.reduce(
        (maxBuff, intent) => Math.max(maxBuff, intent.ally_damage_buff ?? 0),
        0,
      ) ?? 0;
    return bonus + buff;
  }, 0);
}

export interface EnemyIntentDamagePreview {
  baseDamage: number;
  effectiveDamage: number;
  isSuppressed: boolean;
  isStunned: boolean;
  isSmokedOut: boolean;
  flankBonus: number;
  allyDamageBuff: number;
}

/**
 * Computes the live outgoing damage preview for an enemy's current intent,
 * applying status reductions (SUPPRESSED x0.5 floor, STUNNED -> 0, SMOKE -> 0
 * for DIRECT fire before Turn 18) and bonuses (Rigid Doctrine flank bonus,
 * Command Dreadnought aura, Turn 15+ Battle Escalation).
 */
export function getEnemyIntentDamagePreview(
  state: CombatState,
  enemy: CombatEnemyState,
): EnemyIntentDamagePreview {
  const intent = enemy.current_intent;
  const rawBase = intent?.action.damage ?? 0;
  const flankBonus =
    intent?.isFlanking && rawBase > 0
      ? getRigidDoctrineFlankDamageBonus(state)
      : 0;
  const escalationBonus = rawBase > 0 ? getBattleEscalationBonus(state.turn) : 0;
  const allyDamageBuff =
    (rawBase > 0 ? getEnemyAllyDamageBuff(state) : 0) + escalationBonus;
  const isStunned = hasStatus(enemy, 'STUNNED');
  const isSuppressed = hasStatus(enemy, 'SUPPRESSED');
  const isDirect =
    intent?.action.targeting === 'DIRECT_SAME_LANE' ||
    intent?.action.targeting === 'DIRECT_ADJACENT_LANE';
  const ignoreSmoke = state.turn >= BATTLE_ESCALATION_SMOKE_BYPASS_TURN;
  const isSmokedOut =
    !ignoreSmoke &&
    isDirect &&
    hasSmokeOnTile(state, 'ENEMY', enemy.position.lane, enemy.position.row);

  if (rawBase <= 0 || isStunned || isSmokedOut) {
    return {
      baseDamage: rawBase,
      effectiveDamage: 0,
      isSuppressed,
      isStunned,
      isSmokedOut,
      flankBonus,
      allyDamageBuff,
    };
  }

  let effective = rawBase + flankBonus + allyDamageBuff;
  if (isSuppressed) {
    effective = Math.floor(effective * 0.5);
  }

  return {
    baseDamage: rawBase,
    effectiveDamage: effective,
    isSuppressed,
    isStunned,
    isSmokedOut,
    flankBonus,
    allyDamageBuff,
  };
}

function resolveEnemySingleAction(
  initialState: CombatState,
  enemy: CombatEnemyState,
  action: EnemyIntentAction,
  firingLane: LaneIndex,
  lockedTarget: RelativeTileCoordinate | undefined,
  lockedTargets: RelativeTileCoordinate[] | undefined,
  rng: Rng,
): CombatState {
  let state = initialState;

  // 1. Optional self-shield
  if (action.shield && action.shield > 0) {
    state = {
      ...state,
      enemy_units: state.enemy_units.map((e) =>
        e.instance_id === enemy.instance_id
          ? { ...e, shield: e.shield + (action.shield ?? 0) }
          : e,
      ),
      last_events: [
        ...state.last_events,
        {
          type: 'SHIELD_GAINED',
          targetSide: 'ENEMY',
          targetInstanceId: enemy.instance_id,
          coord: { lane: enemy.position.lane, row: enemy.position.row },
          amount: action.shield,
        },
      ],
    };
  }

  // 2. Optional move to empty lane before attack (or Bounty Hunter lane intercept)
  let activeLane: LaneIndex = firingLane;
  if (enemy.enemy_id === 'en_bounty_rig') {
    const supplyUnit = getAlivePlayerUnits(state).find((u) =>
      UNIT_BY_ID.get(u.unit_id)?.tags.includes('SUPPLY'),
    );
    if (
      supplyUnit &&
      supplyUnit.position.lane !== enemy.position.lane &&
      getEnemyUnitAt(state, supplyUnit.position.lane, enemy.position.row) === null
    ) {
      const prevLane = enemy.position.lane;
      const targetLane = supplyUnit.position.lane;
      activeLane = targetLane;
      state = {
        ...state,
        enemy_units: state.enemy_units.map((e) =>
          e.instance_id === enemy.instance_id
            ? {
                ...e,
                position: { ...e.position, lane: targetLane },
              }
            : e,
        ),
        last_events: [
          ...state.last_events,
          {
            type: 'UNIT_MOVED',
            side: 'ENEMY',
            unitInstanceId: enemy.instance_id,
            unitId: enemy.enemy_id,
            from: { lane: prevLane, row: enemy.position.row },
            to: { lane: targetLane, row: enemy.position.row },
          },
        ],
        log: [
          ...state.log,
          `${enemy.enemy_id} shifted to Lane ${targetLane} to intercept Supply Truck.`,
        ],
      };
    }
  } else if (action.moves_before_attack) {
    const emptyLanes = ([0, 1, 2] as const).filter(
      (lane) =>
        lane !== enemy.position.lane &&
        getEnemyUnitAt(state, lane, enemy.position.row) === null,
    );
    if (emptyLanes.length > 0) {
      const targetLane =
        emptyLanes[Math.floor(rng.next() * emptyLanes.length)] ?? emptyLanes[0];
      if (targetLane !== undefined) {
        const prevLane = enemy.position.lane;
        activeLane = targetLane;
        state = {
          ...state,
          enemy_units: state.enemy_units.map((e) =>
            e.instance_id === enemy.instance_id
              ? {
                  ...e,
                  position: { ...e.position, lane: targetLane },
                }
              : e,
          ),
          last_events: [
            ...state.last_events,
            {
              type: 'UNIT_MOVED',
              side: 'ENEMY',
              unitInstanceId: enemy.instance_id,
              unitId: enemy.enemy_id,
              from: { lane: prevLane, row: enemy.position.row },
              to: { lane: targetLane, row: enemy.position.row },
            },
          ],
        };
      }
    }
  }

  // 3. Determine targets and apply damage/status
  const suppressed = hasStatus(enemy, 'SUPPRESSED');
  const escalationBonus = getBattleEscalationBonus(state.turn);
  const allyBuff = getEnemyAllyDamageBuff(state) + escalationBonus;
  const ignoreSmokeEscalation =
    state.turn >= BATTLE_ESCALATION_SMOKE_BYPASS_TURN;
  const targetLookupState: CombatState = ignoreSmokeEscalation
    ? { ...state, tile_statuses: [] }
    : state;
  const retaliatedBarricadeIds = new Set<string>();

  const hitTile = (
    tile: RelativeTileCoordinate,
    baseDamage: number,
    isAoe: boolean,
  ): void => {
    const defender = getPlayerUnitAt(state, tile.lane, tile.row);
    if (!defender) {
      state = {
        ...state,
        log: [
          ...state.log,
          `${enemy.enemy_id} fired at empty tile (${tile.lane},${tile.row}) for 0 dmg.`,
        ],
      };
      return;
    }

    const dmgResult = applyDamageToPlayerUnit(state, defender.instance_id, {
      baseDamage,
      flatAttackerBonus: allyBuff,
      attackerSuppressed: suppressed,
      armorPierce: action.armor_pierce ?? 0,
      damageType: action.damage_type,
      isAoe,
    });
    state = dmgResult.state;

    // BARRICADE retaliation: applies to the entire lane — any alive barricaded unit in the attacked lane
    // (including a surviving defender or an ally in front/behind it) retaliates against same- or adjacent-lane attackers.
    if (Math.abs(activeLane - tile.lane) <= 1) {
      const laneBarricaders = getAlivePlayerUnits(state).filter(
        (u) => u.position.lane === tile.lane,
      );
      for (const barricader of laneBarricaders) {
        if (retaliatedBarricadeIds.has(barricader.instance_id)) {
          continue;
        }
        const barricadeDmg = getStatusStacks(barricader, 'BARRICADE');
        if (barricadeDmg <= 0) {
          continue;
        }
        retaliatedBarricadeIds.add(barricader.instance_id);
        state = {
          ...state,
          last_events: [
            ...state.last_events,
            {
              type: 'ATTACK_FIRED',
              attackerSide: 'PLAYER',
              attackerInstanceId: barricader.instance_id,
              from: {
                lane: barricader.position.lane,
                row: barricader.position.row,
              },
              to: { lane: activeLane, row: enemy.position.row },
              targeting: 'DIRECT_ADJACENT_LANE',
              isFlanking: false,
            },
          ],
          log: [
            ...state.log,
            `${barricader.unit_id} Barricade retaliated against ${enemy.enemy_id} for ${barricadeDmg} dmg!`,
          ],
        };
        const retalRes = applyDamageToEnemyUnit(state, enemy.instance_id, {
          baseDamage: barricadeDmg,
        });
        state = retalRes.state;
      }
    }

    if (action.status_id && (action.status_stacks ?? 1) > 0) {
      const stacks = action.status_stacks ?? 1;
      state = {
        ...state,
        player_units: state.player_units.map((u) =>
          u.instance_id === defender.instance_id && u.current_hull > 0
            ? {
                ...u,
                status_effects: applyStatusEffect(
                  u,
                  action.status_id!,
                  stacks,
                ),
              }
            : u,
        ),
        last_events: [
          ...state.last_events,
          {
            type: 'STATUS_APPLIED',
            targetSide: 'PLAYER',
            targetInstanceId: defender.instance_id,
            coord: { lane: tile.lane, row: tile.row },
            statusId: action.status_id,
            stacks,
          },
        ],
      };
    }
  };

  const emitEnemyAttack = (
    toTile: RelativeTileCoordinate,
    isFlanking: boolean,
    aoeTiles?: RelativeTileCoordinate[],
  ): void => {
    state = {
      ...state,
      last_events: [
        ...state.last_events,
        {
          type: 'ATTACK_FIRED',
          attackerSide: 'ENEMY',
          attackerInstanceId: enemy.instance_id,
          from: { lane: activeLane, row: enemy.position.row },
          to: toTile,
          targeting: action.targeting,
          isFlanking,
          damageType: action.damage_type,
          aoeTiles,
        },
      ],
    };
  };

  if (action.damage !== undefined && action.damage > 0) {
    if (lockedTargets && lockedTargets.length > 0) {
      const isAoe = action.targeting === 'INDIRECT_AOE_CROSS';
      emitEnemyAttack(lockedTargets[0]!, false, isAoe ? lockedTargets : undefined);
      for (const tile of lockedTargets) {
        hitTile(tile, action.damage, isAoe);
      }
    } else if (action.targeting === 'DIRECT_SAME_LANE') {
      if (
        !ignoreSmokeEscalation &&
        hasSmokeOnTile(state, 'ENEMY', activeLane, enemy.position.row)
      ) {
        state = {
          ...state,
          log: [
            ...state.log,
            `${enemy.enemy_id} is obscured by SMOKE and cannot use Direct Fire.`,
          ],
        };
      } else {
        // Always dynamically re-evaluate DIRECT_SAME_LANE at resolution time
        // so moving into/out of a lane before enemy turn plugs or opens Enfilade Flank Shots.
        const resolved = resolveDirectSameLaneTarget(
          targetLookupState,
          'PLAYER',
          activeLane,
        );
        const targetCoord =
          resolved.targetCoord ??
          (ignoreSmokeEscalation
            ? pickNearestAlivePlayerTile(state, activeLane)
            : null);
        if (targetCoord) {
          const flankBonus = resolved.isFlanking
            ? getRigidDoctrineFlankDamageBonus(state)
            : 0;
          if (resolved.isFlanking) {
            state = {
              ...state,
              log: [
                ...state.log,
                `${enemy.enemy_id} executed an Enfilade Flank Shot${flankBonus > 0 ? ` (+${flankBonus} Rigid Doctrine)` : ''} -> (${targetCoord.lane},${targetCoord.row})!`,
              ],
            };
          }
          emitEnemyAttack(targetCoord, resolved.isFlanking);
          hitTile(targetCoord, action.damage + flankBonus, false);
          if (
            action.rear_splash_damage &&
            !resolved.isFlanking &&
            targetCoord.row === ROW_FRONT
          ) {
            hitTile(
              { lane: targetCoord.lane, row: ROW_REAR },
              action.rear_splash_damage,
              true,
            );
          }
        }
      }
    } else if (action.telegraphed && lockedTarget) {
      emitEnemyAttack(lockedTarget, false);
      hitTile(lockedTarget, action.damage, false);
    } else if (action.targeting === 'DIRECT_ADJACENT_LANE') {
      if (
        !ignoreSmokeEscalation &&
        hasSmokeOnTile(state, 'ENEMY', activeLane, enemy.position.row)
      ) {
        state = {
          ...state,
          log: [
            ...state.log,
            `${enemy.enemy_id} is obscured by SMOKE and cannot use Direct Fire.`,
          ],
        };
      } else {
        // Prioritize same lane, then adjacent lanes with a valid direct target.
        const candidateLanes: LaneIndex[] = [
          activeLane,
          ...getAdjacentLanes(activeLane).filter((l) => l !== activeLane),
        ];
        let hitAny = false;
        for (const lane of candidateLanes) {
          const targetTile = resolveDirectLaneTarget(
            targetLookupState,
            'PLAYER',
            lane,
          );
          if (targetTile) {
            emitEnemyAttack(targetTile, false);
            hitTile(targetTile, action.damage, false);
            hitAny = true;
            break;
          }
        }
        // Turn 18+ Battle Escalation saturation fire breaks lane-lock against isolated units.
        if (!hitAny && ignoreSmokeEscalation) {
          const fallbackTile = pickNearestAlivePlayerTile(state, activeLane);
          if (fallbackTile) {
            emitEnemyAttack(fallbackTile, false);
            hitTile(fallbackTile, action.damage, false);
          }
        }
      }
    } else if (action.targeting === 'INDIRECT_ANY') {
      const chosenTile = pickLowestArmorPlayerTile(state);
      if (chosenTile) {
        emitEnemyAttack(chosenTile, false);
        hitTile(chosenTile, action.damage, false);
      }
    } else if (action.targeting === 'INDIRECT_AOE_CROSS') {
      const tiles = getCrossTiles({ lane: 1, row: ROW_FRONT });
      emitEnemyAttack({ lane: 1, row: ROW_FRONT }, false, tiles);
      for (const tile of tiles) {
        hitTile(tile, action.damage, true);
      }
    }
  }

  // 4. Optional self-damage (e.g., Spike Rammer takes 3 self-damage)
  if (action.self_damage && action.self_damage > 0) {
    const selfRes = applyDamageToEnemyUnit(state, enemy.instance_id, {
      baseDamage: action.self_damage,
      ignoreArmor: true,
      ignoreShield: true,
    });
    state = selfRes.state;
  }

  // 5. Optional summon (e.g., Gate Bastion summons en_raider_inf on empty tile)
  if (action.summon_enemy_id) {
    const summonDef = ENEMY_BY_ID.get(action.summon_enemy_id);
    if (summonDef) {
      let emptyTile: RelativeTileCoordinate | null = null;
      for (const row of [ROW_FRONT, ROW_REAR] as const) {
        for (const lane of [0, 1, 2] as const) {
          if (!getEnemyUnitAt(state, lane, row)) {
            emptyTile = { lane, row };
            break;
          }
        }
        if (emptyTile) {
          break;
        }
      }
      if (emptyTile) {
        const newEnemy: CombatEnemyState = {
          instance_id: `${summonDef.id}_summon_${state.turn}_${state.enemy_units.length + 1}`,
          enemy_id: summonDef.id,
          current_hull: summonDef.max_hull,
          max_hull: summonDef.max_hull,
          armor: summonDef.armor,
          shield: 0,
          position: {
            side: 'ENEMY',
            lane: emptyTile.lane,
            row: emptyTile.row,
          },
          status_effects: [],
          turn_counter: 0,
          current_intent: null,
        };
        state = {
          ...state,
          enemy_units: [...state.enemy_units, newEnemy],
          log: [
            ...state.log,
            `${enemy.enemy_id} summoned ${summonDef.id} at (${emptyTile.lane},${emptyTile.row}).`,
          ],
        };
      }
    }
  }

  return state;
}

/**
 * Executes all alive Enemy Intents in deterministic tile order:
 * Front-Left (0,0) -> Front-Center (1,0) -> Front-Right (2,0) ->
 * Rear-Left (0,1) -> Rear-Center (1,1) -> Rear-Right (2,1).
 */
export function executeEnemyTurn(
  initialState: CombatState,
  rng: Rng,
): CombatState {
  let state: CombatState = {
    ...initialState,
    phase: 'ENEMY_TURN',
    enemy_units: initialState.enemy_units.map((e) =>
      e.current_hull > 0 ? decayEnemyTurnStartStatuses(e) : e,
    ),
  };

  const executionOrder: Array<{ lane: LaneIndex; row: RowIndex }> = [
    { lane: 0, row: ROW_FRONT },
    { lane: 1, row: ROW_FRONT },
    { lane: 2, row: ROW_FRONT },
    { lane: 0, row: ROW_REAR },
    { lane: 1, row: ROW_REAR },
    { lane: 2, row: ROW_REAR },
  ];

  const actedIds = new Set<string>();

  for (const tile of executionOrder) {
    const enemy = getEnemyUnitAt(state, tile.lane, tile.row);
    if (!enemy || enemy.current_hull <= 0 || actedIds.has(enemy.instance_id)) {
      continue;
    }
    actedIds.add(enemy.instance_id);

    if (hasStatus(enemy, 'STUNNED')) {
      state = {
        ...state,
        log: [...state.log, `${enemy.enemy_id} is STUNNED and skips its turn.`],
      };
      continue;
    }

    const intent = enemy.current_intent;
    if (!intent) {
      continue;
    }

    if (intent.lane_weapons && intent.lane_weapons.length > 0) {
      for (const weapon of intent.lane_weapons) {
        const currentBoss = state.enemy_units.find(
          (e) => e.instance_id === enemy.instance_id,
        );
        if (
          !currentBoss ||
          currentBoss.current_hull <= 0 ||
          state.resources.cargo <= 0 ||
          getAlivePlayerUnits(state).length === 0
        ) {
          break;
        }
        state = resolveEnemySingleAction(
          state,
          currentBoss,
          weapon.action,
          weapon.lane,
          weapon.locked_target,
          weapon.locked_targets,
          rng,
        );
      }
    } else {
      state = resolveEnemySingleAction(
        state,
        enemy,
        intent.action,
        enemy.position.lane,
        intent.locked_target,
        intent.locked_targets,
        rng,
      );
    }
  }

  // Increment enemy turn counters & decrement temporary enemy statuses
  state = {
    ...state,
    enemy_units: state.enemy_units.map((e) =>
      e.current_hull > 0
        ? {
            ...decayUnitTurnEndStatuses(e),
            turn_counter: e.turn_counter + 1,
          }
        : e,
    ),
  };

  return state;
}
