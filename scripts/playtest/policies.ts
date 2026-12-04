import { CARD_BY_ID, ENEMY_BY_ID, MOD_BY_ID, UNIT_BY_ID } from '../../src/data';
import {
  createSeededRng,
  getAliveEnemyUnits,
  getAlivePlayerUnits,
  getPlayerUnitAt,
  playCard,
  predictCardTargetDamage,
  repositionDeploymentUnit,
  ROW_FRONT,
  ROW_REAR,
  type CombatEnemyState,
  type CombatState,
  type CombatUnitState,
  type Rng,
} from '../../src/engine/combat';
import { calculateTravelUpkeep } from '../../src/engine/economy';
import { getMapNode, type MapEdge, type SectorMap } from '../../src/engine/map';
import type { GameStoreState } from '../../src/store/useGameStore';
import type { LaneIndex, RelativeTileCoordinate } from '../../src/types';
import { enumerateLegalActions } from './actionEnumerator';
import type { PlaytestAction, PlaytestPhase } from './types';

export type PolicyTierId =
  | 'tier0_random'
  | 'tier1_reactive'
  | 'tier2_tactical'
  | 'tier3_strategic';

export interface PolicyContext {
  tier: PolicyTierId;
  rng: Rng;
  deploymentStepsTaken: number;
  settlementStepsTaken: number;
  combatTurnStartAmmo: number;
}

const CARD_TIER_SCORE: Record<string, number> = {
  // Tier S: Boss-crackers & premium scaling
  card_lg_ap_round: 95,
  card_lg_counterbattery: 94,
  card_lg_spotter: 90,
  card_lg_breach_loader: 88,
  card_lg_ht_overwatch: 87,
  card_lg_steel_wall: 86,
  card_lg_mg_burst: 85,
  card_lg_shredder: 88,
  card_lg_flak_curtain: 86,
  card_lg_armored_spear: 92,
  card_lg_landship_bastion: 86,
  card_lg_siege_protocol: 92,
  card_lg_rolling_barrage: 90,
  card_lg_fire_mission: 85,
  card_lg_cmd_salvo: 84,
  card_lg_war_economy: 82,
  card_lg_weld: 82,
  card_lg_shrapnel: 80,
  card_lg_overdrive: 78,
  card_lg_concentrate: 76,
  card_lg_eng_fortify: 75,
  card_lg_vault_lockdown: 74,
  card_lg_ammo_pass: 72,
  card_lg_logistics_order: 68,
  card_lg_bayonet_screen: 65,
  card_lg_double_time: 62,
  card_lg_incendiary: 60, // note: destroys fuel salvage!
  card_lg_iron_discipline: 55,
  card_lg_flank_maneuver: 54,
  card_lg_smoke_screen: 50,
  card_lg_convoy_push: 48,
  card_lg_entrench: 65,
};

const MOD_PRIORITY: Record<string, number> = {
  mod_optics: 95,
  mod_autoloader: 92,
  mod_reactive_plate: 88,
  mod_auxiliary_tank: 80,
  mod_gyro_stabilizer: 65,
  mod_reinforced_bed: 60,
};

const RECRUIT_PRIORITY: Record<string, number> = {
  unit_lg_landship: 96,
  unit_lg_flaktruck: 90,
  unit_lg_howitzer: 88,
  unit_lg_command: 82,
  unit_lg_engineers: 80,
  unit_lg_armored_hauler: 72,
};

function computeIncomingThreatByUnit(combat: CombatState): Map<string, number> {
  const threat = new Map<string, number>();
  const add = (unitId: string, dmg: number) => {
    threat.set(unitId, (threat.get(unitId) ?? 0) + dmg);
  };

  const getEnemyDamageMult = (e: CombatEnemyState) =>
    e.status_effects.some((s) => s.id === 'SUPPRESSED') ? 0.5 : 1;

  for (const enemy of getAliveEnemyUnits(combat)) {
    if (enemy.status_effects.some((s) => s.id === 'STUNNED')) continue;
    const intent = enemy.current_intent;
    if (!intent) continue;
    const mult = getEnemyDamageMult(enemy);

    const resolveTarget = (
      coord: RelativeTileCoordinate | null | undefined,
      baseDmg: number,
      isFlank?: boolean,
      pierce = 0,
    ) => {
      if (!coord || baseDmg <= 0) return;
      const u = getPlayerUnitAt(combat, coord.lane, coord.row);
      if (!u) return;
      const markedMult = u.status_effects.some((s) => s.id === 'MARKED') ? 1.5 : 1;
      const flankBonus = isFlank ? 3 : 0;
      const raw = Math.floor(Math.floor((baseDmg + flankBonus) * mult) * markedMult);
      const effArmor = Math.max(0, u.armor + u.temp_armor - pierce);
      const afterArmor = Math.max(0, raw - effArmor);
      const afterShield = Math.max(0, afterArmor - u.shield);
      add(u.instance_id, afterShield);
    };

    const act = intent.action;
    if (intent.lane_weapons && intent.lane_weapons.length > 0) {
      for (const lw of intent.lane_weapons) {
        if (lw.locked_targets) {
          for (const t of lw.locked_targets) {
            resolveTarget(t, lw.action.damage ?? 0, false, lw.action.armor_pierce ?? 0);
          }
        } else {
          resolveTarget(
            lw.locked_target ?? lw.preview_target,
            lw.action.damage ?? 0,
            lw.isFlanking,
            lw.action.armor_pierce ?? 0,
          );
        }
      }
    } else if (act.type === 'CHARGE_ATTACK') {
      // Charge turn deals 0 damage this turn
    } else if (intent.locked_targets && intent.locked_targets.length > 0) {
      for (const t of intent.locked_targets) {
        resolveTarget(t, act.damage ?? 0, false, act.armor_pierce ?? 0);
      }
    } else if (intent.locked_target) {
      resolveTarget(intent.locked_target, act.damage ?? 0, false, act.armor_pierce ?? 0);
    } else if (intent.preview_target) {
      resolveTarget(
        intent.preview_target,
        act.damage ?? 0,
        intent.isFlanking,
        act.armor_pierce ?? 0,
      );
      if (act.rear_splash_damage && intent.preview_target.row === ROW_FRONT) {
        resolveTarget(
          { lane: intent.preview_target.lane, row: ROW_REAR },
          act.rear_splash_damage,
          false,
          0,
        );
      }
    }
  }

  return threat;
}

function scoreDeploymentFormation(combat: CombatState): number {
  const threat = computeIncomingThreatByUnit(combat);
  let score = 0;

  const halftrack = combat.player_units.find(
    (u) => u.current_hull > 0 && u.unit_id === 'unit_lg_halftrack',
  );

  for (const u of getAlivePlayerUnits(combat)) {
    const def = UNIT_BY_ID.get(u.unit_id);
    const dmg = threat.get(u.instance_id) ?? 0;

    // Penalize incoming damage heavily, especially on Supply Truck & fragile Artillery/Infantry
    const weight = def?.tags.includes('SUPPLY')
      ? 6.0
      : def?.tags.includes('ARTILLERY')
        ? 4.0
        : def?.tags.includes('INFANTRY')
          ? 2.8
          : 1.4;
    score -= dmg * weight;

    // Bonus for lethal danger avoidance
    if (dmg >= u.current_hull) {
      score -= 100;
    }

    // Bonus for Half-Track covering Bullion Hauler or Mortar (+1 Armor passive + hard cover)
    if (
      halftrack &&
      u.instance_id !== halftrack.instance_id &&
      halftrack.position.row === ROW_FRONT &&
      u.position.row === ROW_REAR &&
      u.position.lane === halftrack.position.lane
    ) {
      score += def?.tags.includes('SUPPLY') ? 12 : 6;
    }

    // Frontline preference for ARMORED, rear preference for SUPPLY/ARTILLERY
    if (def?.tags.includes('ARMORED') && u.position.row === ROW_FRONT) {
      score += 8;
    }
    if ((def?.tags.includes('SUPPLY') || def?.tags.includes('ARTILLERY')) && u.position.row === ROW_REAR) {
      score += 10;
    }

    // Direct-same-lane shooters want an enemy in their lane!
    if (def?.targeting === 'DIRECT_SAME_LANE') {
      const enemyInLane = getAliveEnemyUnits(combat).some((e) => {
        const lanes = e.occupied_lanes ?? [e.position.lane];
        return lanes.includes(u.position.lane);
      });
      if (enemyInLane) {
        score += 9;
      }
    }
  }

  // Penalize any enemy currently having a flanking Enfilade shot
  for (const e of getAliveEnemyUnits(combat)) {
    if (e.current_intent?.isFlanking) {
      score -= 18;
    }
  }

  return score;
}

function chooseBestDeploymentAction(
  combat: CombatState,
  actions: PlaytestAction[],
  ctx: PolicyContext,
): PlaytestAction {
  const confirm = actions.find((a) => a.type === 'CONFIRM_DEPLOYMENT')!;
  if (ctx.deploymentStepsTaken >= 4) {
    return confirm;
  }

  const baseScore = scoreDeploymentFormation(combat);
  let bestScore = baseScore + 1.5; // require meaningful improvement
  let bestAction: PlaytestAction = confirm;

  for (const a of actions) {
    if (a.type !== 'REPOSITION_UNIT') continue;
    try {
      const next = repositionDeploymentUnit(combat, a.unitInstanceId, a.destination);
      const sc = scoreDeploymentFormation(next);
      if (sc > bestScore) {
        bestScore = sc;
        bestAction = a;
      }
    } catch {
      // ignore invalid move
    }
  }

  return bestAction;
}

function scoreEnemyPriority(enemy: CombatEnemyState): number {
  const def = ENEMY_BY_ID.get(enemy.enemy_id);
  let p = 10;
  const dmg = enemy.current_intent?.action.damage ?? 0;
  p += dmg * 1.8;
  if (enemy.current_intent?.isFlanking) p += 8;
  if (enemy.current_intent?.action.type === 'CHARGE_ATTACK') p += 12;
  if (def?.tags.includes('ARTILLERY')) p += 9;
  if (enemy.enemy_id === 'en_sniper') p += 11;
  if (enemy.enemy_id === 'en_boss_gate_bastion') p += 7;
  if (enemy.current_hull <= 8) p += 6;
  return p;
}

function scoreCombatSnapshot(
  before: CombatState,
  after: CombatState,
  action: Extract<PlaytestAction, { type: 'PLAY_CARD' }>,
  isStrategic: boolean,
): number {
  if (after.phase === 'VICTORY_ELIMINATION') return 10_000;
  if (after.phase === 'VICTORY_ESCAPED') {
    const alivePlayers = getAlivePlayerUnits(before);
    const totalHullRatio =
      alivePlayers.reduce((s, u) => s + u.current_hull, 0) /
      Math.max(1, alivePlayers.reduce((s, u) => s + u.max_hull, 0));
    return totalHullRatio < 0.35 || before.resources.cargo <= 2 ? 4000 : -500;
  }
  if (after.phase === 'DEFEAT') return -10_000;

  let score = 0;

  // 1. Enemy HP removed & kills
  for (const eb of before.enemy_units) {
    const ea = after.enemy_units.find((e) => e.instance_id === eb.instance_id);
    if (!ea || eb.current_hull <= 0) continue;
    const dmg = eb.current_hull - ea.current_hull;
    const prio = scoreEnemyPriority(eb) / 10;
    score += dmg * 3.8 * prio;
    if (ea.current_hull === 0) {
      score += 36 * prio;
    }
    // Status debuffs applied
    const hadSupp = eb.status_effects.some((s) => s.id === 'SUPPRESSED');
    const nowSupp = ea.status_effects.some((s) => s.id === 'SUPPRESSED');
    if (!hadSupp && nowSupp && ea.current_hull > 0) {
      const intentDmg = ea.current_intent?.action.damage ?? 0;
      score += intentDmg * 2.2;
    }
    const hadStun = eb.status_effects.some((s) => s.id === 'STUNNED');
    const nowStun = ea.status_effects.some((s) => s.id === 'STUNNED');
    if (!hadStun && nowStun && ea.current_hull > 0) {
      score += 35 + (ea.current_intent?.action.damage ?? 0) * 3;
    }
    const hadMarked = eb.status_effects.some((s) => s.id === 'MARKED');
    const nowMarked = ea.status_effects.some((s) => s.id === 'MARKED');
    if (!hadMarked && nowMarked && ea.current_hull > 0) {
      score += (before.cp >= 2 ? 16 : 6) + (ea.current_hull >= 14 ? 8 : 0);
    }
    const shredBefore = eb.status_effects.find((s) => s.id === 'SHREDDED')?.stacks ?? 0;
    const shredAfter = ea.status_effects.find((s) => s.id === 'SHREDDED')?.stacks ?? 0;
    if (shredAfter > shredBefore && ea.armor > 0 && ea.current_hull > 0) {
      score += (shredAfter - shredBefore) * 9;
    }
  }

  // 2. Reduction in incoming threat to our units this turn!
  const threatBefore = computeIncomingThreatByUnit(before);
  const threatAfter = computeIncomingThreatByUnit(after);
  for (const u of getAlivePlayerUnits(after)) {
    const def = UNIT_BY_ID.get(u.unit_id);
    const tb = threatBefore.get(u.instance_id) ?? 0;
    const ta = threatAfter.get(u.instance_id) ?? 0;
    const saved = tb - ta;
    const unitWeight = def?.tags.includes('SUPPLY')
      ? 5.5
      : def?.tags.includes('ARTILLERY')
        ? 3.8
        : 2.8;
    score += saved * unitWeight;
    if (tb >= u.current_hull && ta < u.current_hull) {
      score += 65; // saved a unit from lethal!
    }
  }

  // 3. Player healing & Barricade / Powers / Buffs / Card draw
  for (const ub of before.player_units) {
    const ua = after.player_units.find((u) => u.instance_id === ub.instance_id);
    if (!ua) continue;
    const healed = ua.current_hull - ub.current_hull;
    if (healed > 0) score += healed * 6;
    const barBefore = ub.status_effects.find((s) => s.id === 'BARRICADE')?.stacks ?? 0;
    const barAfter = ua.status_effects.find((s) => s.id === 'BARRICADE')?.stacks ?? 0;
    if (barAfter > barBefore) {
      // Barricade is valuable if enemies are firing into this lane
      const laneThreat = getAliveEnemyUnits(after).some(
        (e) =>
          e.current_intent?.preview_target?.lane === ua.position.lane ||
          e.current_intent?.locked_target?.lane === ua.position.lane,
      );
      score += laneThreat ? 14 : 2;
    }
  }

  // Active powers gained
  if (after.active_powers.length > before.active_powers.length) {
    score += before.turn <= 2 ? 42 : 18;
  }

  // Next artillery discount / repeat next armored or artillery
  if (!before.next_artillery_discount && after.next_artillery_discount) {
    score += 18;
  }
  if (!before.repeat_next_armored_or_artillery && after.repeat_next_armored_or_artillery) {
    const hasFollowup = after.hand.some((c) => {
      const d = CARD_BY_ID.get(c.card_id);
      return (
        d &&
        (d.unit_tag === 'ARMORED' || d.unit_tag === 'ARTILLERY') &&
        (d.cp_cost ?? 99) <= after.cp &&
        d.effects.some((e) => e.type === 'DAMAGE')
      );
    });
    score += hasFollowup ? 32 : -15;
  }

  // Net hand cards drawn & CP gained (e.g. Overdrive, Pass the Crates, Requisition Order)
  const handDelta = after.hand.length - (before.hand.length - 1);
  if (handDelta > 0) score += handDelta * 7;
  const cpSpent = before.cp - after.cp;
  if (cpSpent < 0) score += -cpSpent * 16; // gained CP!

  // Temp ammo gained
  const tempAmmoGained = after.temp_ammo - before.temp_ammo;
  if (tempAmmoGained > 0) {
    score += before.resources.ammo <= 6 ? 18 : 10;
  }

  // Massed fire progression bonus (encourage firing into lanes where we have more shots in hand!)
  for (let lane = 0; lane < 3; lane++) {
    const firedDelta = (after.lane_fire_count[lane] ?? 0) - (before.lane_fire_count[lane] ?? 0);
    if (firedDelta > 0 && (after.lane_fire_count[lane] ?? 0) >= 2) {
      score += 8;
    }
  }

  // Resource conservation penalties (don't waste scarce Ammo/Fuel on trivial value)
  const ammoDelta = before.resources.ammo - after.resources.ammo;
  if (ammoDelta > 0) {
    const ammoCostWeight =
      before.resources.ammo <= 3 ? 16 : before.resources.ammo <= 6 ? 9 : isStrategic ? 5 : 3;
    score -= ammoDelta * ammoCostWeight;
  }
  const fuelDelta = before.resources.fuel - after.resources.fuel;
  if (fuelDelta > 0) {
    const fuelWeight = before.resources.fuel <= 5 ? 24 : before.resources.fuel <= 9 ? 14 : 8;
    score -= fuelDelta * fuelWeight;
  }

  // Smoke tile utility (don't smoke our own direct-fire shooter unless it saves huge damage!)
  if (action.cardId === 'card_lg_smoke_round' || action.cardId === 'card_lg_smoke_screen') {
    const smokedTile = action.options.targetTile;
    if (smokedTile) {
      const occ = getPlayerUnitAt(before, smokedTile.lane, smokedTile.row);
      const tBefore = occ ? (threatBefore.get(occ.instance_id) ?? 0) : 0;
      if (tBefore <= 2) {
        score -= 18; // don't blindly smoke an unthreatened tile
      }
    }
  }

  // Avoid pointless movement/swaps that don't reduce threat or advance escape
  const cardDef = CARD_BY_ID.get(action.cardId);
  if (
    cardDef &&
    cardDef.effects.some((e) => e.type === 'MOVE' || e.type === 'SWAP') &&
    action.cardId !== 'card_lg_throttle'
  ) {
    const totalThreatBefore = [...threatBefore.values()].reduce((a, b) => a + b, 0);
    const totalThreatAfter = [...threatAfter.values()].reduce((a, b) => a + b, 0);
    if (totalThreatAfter >= totalThreatBefore) {
      score -= 12;
    }
  }

  // Escape progress utility: only value if caravan is in bad shape
  if (after.escape_progress > before.escape_progress) {
    const alivePlayers = getAlivePlayerUnits(before);
    const hpRatio =
      alivePlayers.reduce((s, u) => s + u.current_hull, 0) /
      Math.max(1, alivePlayers.reduce((s, u) => s + u.max_hull, 0));
    score += hpRatio < 0.4 ? 22 : -6;
  }

  // Slight efficiency normalization by CP spent so 0-CP value cards fire first
  if (cpSpent > 0) {
    score = score / Math.pow(cpSpent, 0.35);
  }

  return score;
}

function chooseStrategicMapEdge(
  state: GameStoreState,
  edges: MapEdge[],
): MapEdge {
  const map: SectorMap = state.sectorMap;
  const run = state.run;

  const aliveUnits = run.roster.filter((u) => u.current_hull > 0);
  const hullRatio =
    aliveUnits.reduce((s, u) => s + u.current_hull, 0) /
    Math.max(1, aliveUnits.reduce((s, u) => s + u.max_hull, 0));
  const needsShop = run.resources.scrap >= 110 || run.resources.fuel <= 8 || run.resources.supplies <= 6 || hullRatio < 0.65;
  const strongEnoughForElite = hullRatio >= 0.72 && run.resources.ammo >= 5 && aliveUnits.length >= 4;

  const memo = new Map<string, number>();

  const evalNode = (nodeId: string): number => {
    const cached = memo.get(nodeId);
    if (cached !== undefined) return cached;
    const node = getMapNode(map, nodeId);
    if (!node) return 0;

    let nodeVal = 0;
    switch (node.type) {
      case 'NODE_BOSS':
        nodeVal = 0;
        break;
      case 'NODE_SETTLEMENT':
        nodeVal = needsShop ? 28 : 14;
        break;
      case 'NODE_BIVOUAC':
        nodeVal = hullRatio < 0.75 ? 24 : 18;
        break;
      case 'NODE_ELITE':
        nodeVal = strongEnoughForElite ? 26 : -18;
        break;
      case 'NODE_UNKNOWN':
        nodeVal = run.resources.bounty >= 2 ? 2 : 16;
        break;
      case 'NODE_SKIRMISH':
        nodeVal = 15;
        break;
    }

    let bestChild = 0;
    if (node.outgoing_edges.length > 0) {
      bestChild = -Infinity;
      for (const e of node.outgoing_edges) {
        const upkeep = calculateTravelUpkeep(run.roster, e.terrain);
        const fuelPenalty =
          upkeep.fuel_cost * (run.resources.fuel <= 10 ? 4.5 : 2.2);
        const scrapBonus = e.terrain === 'RAIDER_PASS' ? 5 : 0;
        const val = evalNode(e.to_node_id) - fuelPenalty + scrapBonus;
        if (val > bestChild) bestChild = val;
      }
    }

    const total = nodeVal + bestChild;
    memo.set(nodeId, total);
    return total;
  };

  let bestEdge = edges[0]!;
  let bestScore = -Infinity;
  for (const e of edges) {
    const upkeep = calculateTravelUpkeep(run.roster, e.terrain);
    const immediateFuelRisk =
      run.resources.fuel < upkeep.fuel_cost ? -60 : -upkeep.fuel_cost * (run.resources.fuel <= 10 ? 5 : 2.5);
    const immediateDest = getMapNode(map, e.to_node_id);
    const immediateBonus =
      immediateDest?.type === 'NODE_ELITE' && !strongEnoughForElite ? -30 : 0;
    const total = evalNode(e.to_node_id) + immediateFuelRisk + immediateBonus;
    if (total > bestScore) {
      bestScore = total;
      bestEdge = e;
    }
  }
  return bestEdge;
}

function chooseSettlementAction(
  state: GameStoreState,
  actions: PlaytestAction[],
  tier: PolicyTierId,
  ctx: PolicyContext,
): PlaytestAction {
  const leave = actions.find((a) => a.type === 'LEAVE_SETTLEMENT')!;
  if (ctx.settlementStepsTaken >= 14) return leave;

  const run = state.run;
  const scrap = run.resources.scrap;

  if (tier === 'tier1_reactive') {
    // Novice buys fuel/supplies if very low, repairs heavily damaged units, buys a cheap card, then leaves
    if (run.resources.fuel < 6) {
      const f = actions.find((a) => a.type === 'BUY_SUPPLY' && a.resource === 'fuel');
      if (f) return f;
    }
    if (run.resources.supplies < 6) {
      const s = actions.find((a) => a.type === 'BUY_SUPPLY' && a.resource === 'supplies');
      if (s) return s;
    }
    const repair = actions.find((a) => a.type === 'REPAIR_UNIT');
    if (repair && scrap >= 25) return repair;
    const buyCard = actions.find((a) => a.type === 'BUY_CARD');
    if (buyCard && scrap >= 65 && ctx.settlementStepsTaken < 2) return buyCard;
    return leave;
  }

  const isStrategic = tier === 'tier3_strategic';

  // 1. Emergency resource floor (Fuel & Supplies to survive remaining Act 1 rows!)
  const currentRow =
    state.run.current_node_id === 's1_start'
      ? 0
      : (getMapNode(state.sectorMap, state.run.current_node_id)?.row ?? 5);
  const rowsLeft = Math.max(1, 11 - currentRow);
  const baseUpkeep = calculateTravelUpkeep(run.roster, 'SALT_FLATS');
  const fuelNeeded = Math.min(18, Math.ceil(rowsLeft * baseUpkeep.base_fuel * 0.7));
  const suppliesNeeded = Math.min(14, rowsLeft * baseUpkeep.supply_cost);

  if (run.resources.fuel < Math.min(8, fuelNeeded)) {
    const f = actions.find((a) => a.type === 'BUY_SUPPLY' && a.resource === 'fuel');
    if (f) return f;
  }
  if (run.resources.supplies < Math.min(6, suppliesNeeded)) {
    const s = actions.find((a) => a.type === 'BUY_SUPPLY' && a.resource === 'supplies');
    if (s) return s;
  }

  // 2. Repair critical units (Supply truck < 75% HP or any unit < 65% HP)
  const repairActions = actions.filter(
    (a): a is Extract<PlaytestAction, { type: 'REPAIR_UNIT' }> =>
      a.type === 'REPAIR_UNIT',
  );
  if (repairActions.length > 0) {
    let bestRepair: PlaytestAction | null = null;
    let bestUrgency = 0;
    for (const ra of repairActions) {
      const u = run.roster.find((x) => x.instance_id === ra.unitInstanceId);
      if (!u) continue;
      const def = UNIT_BY_ID.get(u.unit_id);
      const missing = u.max_hull - u.current_hull;
      const ratio = u.current_hull / u.max_hull;
      const urgency =
        (def?.tags.includes('SUPPLY') && ratio < 0.8 ? 100 : 0) +
        (ratio < 0.7 ? 60 : 0) +
        missing * 2;
      if (urgency > bestUrgency && missing >= 2) {
        bestUrgency = urgency;
        bestRepair = ra;
      }
    }
    if (bestRepair && bestUrgency >= 20) return bestRepair;
  }

  // 3. Strategic: Hire high-impact unit (Landship, Flak Truck, Howitzer, Command Car, Engineers)
  if (isStrategic) {
    const hire = actions.find(
      (a): a is Extract<PlaytestAction, { type: 'HIRE_UNIT' }> =>
        a.type === 'HIRE_UNIT',
    );
    if (hire && (RECRUIT_PRIORITY[hire.unitId] ?? 0) >= 80 && run.resources.fuel >= 8) {
      return hire;
    }
  }

  // 4. Buy top-tier Mod for an unmodded strong unit
  const modActions = actions.filter(
    (a): a is Extract<PlaytestAction, { type: 'BUY_MOD' }> => a.type === 'BUY_MOD',
  );
  let bestMod: PlaytestAction | null = null;
  let bestModScore = isStrategic ? 78 : 85;
  for (const ma of modActions) {
    const u = run.roster.find((x) => x.instance_id === ma.unitInstanceId);
    if (!u || u.mod_id) continue; // don't overwrite an existing mod
    let sc = MOD_PRIORITY[ma.modId] ?? 50;
    if (ma.modId === 'mod_optics' && u.unit_id === 'unit_lg_halftrack') sc += 10;
    if (ma.modId === 'mod_autoloader' && u.unit_id === 'unit_lg_mortar') sc += 10;
    if (ma.modId === 'mod_reactive_plate' && u.unit_id === 'unit_lg_halftrack') sc += 8;
    if (sc > bestModScore) {
      bestModScore = sc;
      bestMod = ma;
    }
  }
  if (bestMod) return bestMod;

  // 5. Buy top-tier Card (keep deck tight in Tier 3)
  const cardActions = actions.filter(
    (a): a is Extract<PlaytestAction, { type: 'BUY_CARD' }> => a.type === 'BUY_CARD',
  );
  let bestCard: PlaytestAction | null = null;
  let bestCardScore = isStrategic ? 82 : 76;
  if (run.deck.length <= (isStrategic ? 18 : 20)) {
    for (const ca of cardActions) {
      const sc = CARD_TIER_SCORE[ca.cardId] ?? 50;
      if (sc > bestCardScore) {
        bestCardScore = sc;
        bestCard = ca;
      }
    }
  }
  if (bestCard) return bestCard;

  // 6. Top up Ammo & Fuel buffers before Boss
  if (run.resources.ammo < (isStrategic ? 10 : 7)) {
    const a = actions.find((x) => x.type === 'BUY_SUPPLY' && x.resource === 'ammo');
    if (a) return a;
  }
  if (run.resources.fuel < fuelNeeded) {
    const f = actions.find((x) => x.type === 'BUY_SUPPLY' && x.resource === 'fuel');
    if (f) return f;
  }
  if (run.resources.supplies < suppliesNeeded) {
    const s = actions.find((x) => x.type === 'BUY_SUPPLY' && x.resource === 'supplies');
    if (s) return s;
  }

  // 7. If trade is locked due to bounty >= 2 and resources are desperate, raid!
  if (state.settlement?.trade_locked && run.resources.fuel <= 4) {
    const raid = actions.find((a) => a.type === 'RAID_SETTLEMENT');
    if (raid) return raid;
  }

  return leave;
}

function chooseEventAction(
  state: GameStoreState,
  actions: PlaytestAction[],
  tier: PolicyTierId,
): PlaytestAction {
  const evtId = state.activeEventId ?? '';
  const run = state.run;
  const pickById = (choiceId: string) =>
    actions.find(
      (a) => a.type === 'CHOOSE_EVENT_OPTION' && a.choiceId === choiceId,
    );

  // Preferred choices by event for Tier 2 & 3 (and simpler safe defaults for Tier 1)
  if (evtId === 'evt_buried_tanker') {
    if (tier === 'tier3_strategic' && run.resources.fuel >= 12) {
      const hullOk = run.roster.every((u) => u.current_hull >= u.max_hull * 0.7);
      if (hullOk) return pickById('strip_plating') ?? pickById('siphon') ?? actions[0]!;
    }
    return pickById('siphon') ?? pickById('leave') ?? actions[0]!;
  }
  if (evtId === 'evt_dust_storm') {
    return pickById('hunker_down') ?? pickById('push_through') ?? actions[0]!;
  }
  if (evtId === 'evt_stranded_mechanic') {
    return pickById('share_water') ?? pickById('rob_parts') ?? actions[0]!;
  }
  if (evtId === 'evt_minefield') {
    if (tier !== 'tier1_reactive' && run.resources.ammo >= 6) {
      return pickById('clear_path') ?? pickById('detour') ?? actions[0]!;
    }
    return pickById('detour') ?? pickById('clear_path') ?? actions[0]!;
  }
  if (evtId === 'evt_league_depot') {
    if (run.resources.fuel <= 7) {
      return pickById('salvage_fuel') ?? pickById('crack_vault') ?? actions[0]!;
    }
    return pickById('crack_vault') ?? pickById('salvage_fuel') ?? actions[0]!;
  }
  if (evtId === 'evt_merchant_caravan') {
    if (run.resources.fuel >= 8) {
      return pickById('tow_to_safety') ?? actions[0]!;
    }
    // Avoid losing cargo unless truly desperate
    const aliveHullRatio =
      run.roster.reduce((s, u) => s + u.current_hull, 0) /
      Math.max(1, run.roster.reduce((s, u) => s + u.max_hull, 0));
    if (aliveHullRatio < 0.45 && run.resources.cargo > 1) {
      return pickById('trade_cargo') ?? actions[0]!;
    }
    return pickById('tow_to_safety') ?? actions[0]!;
  }
  if (evtId === 'evt_salt_sinkhole') {
    if (run.resources.ammo >= 10) {
      return pickById('lighten_load_ammo') ?? pickById('winch_out') ?? actions[0]!;
    }
    if (run.resources.supplies >= 10) {
      return pickById('lighten_load_supplies') ?? pickById('winch_out') ?? actions[0]!;
    }
    return pickById('winch_out') ?? pickById('lighten_load_supplies') ?? pickById('force_engines') ?? actions[0]!;
  }
  if (evtId === 'evt_gunsmith') {
    if (tier === 'tier3_strategic' && run.resources.scrap >= 50) {
      const unmodded = run.roster.some((u) => u.current_hull > 0 && !u.mod_id);
      if (unmodded) return pickById('commission_mod') ?? actions[0]!;
    }
    // Remove weakest card if possible
    const removeChoices = actions.filter(
      (a): a is Extract<PlaytestAction, { type: 'CHOOSE_EVENT_OPTION' }> =>
        a.type === 'CHOOSE_EVENT_OPTION' && a.choiceId === 'remove_dead_weight',
    );
    if (removeChoices.length > 0) {
      const preferred = removeChoices.find((rc) => {
        const card = run.deck.find((c) => c.instance_id === rc.removeCardInstanceId);
        return (
          card?.card_id === 'card_lg_smoke_round' ||
          card?.card_id === 'card_lg_shift' ||
          card?.card_id === 'card_lg_throttle'
        );
      });
      return preferred ?? removeChoices[0]!;
    }
    return pickById('commission_mod') ?? actions[0]!;
  }
  if (evtId === 'evt_signal_flare') {
    const aliveHullRatio =
      run.roster.reduce((s, u) => s + u.current_hull, 0) /
      Math.max(1, run.roster.reduce((s, u) => s + u.max_hull, 0));
    if (tier === 'tier3_strategic' && aliveHullRatio >= 0.78 && run.roster.length < 6) {
      return pickById('investigate') ?? pickById('ignore') ?? actions[0]!;
    }
    return pickById('ignore') ?? actions[0]!;
  }

  return actions[0]!;
}

function chooseBivouacAction(
  state: GameStoreState,
  actions: PlaytestAction[],
  tier: PolicyTierId,
): PlaytestAction {
  const run = state.run;
  const vehMissing = run.roster.reduce((sum, u) => {
    if (u.current_hull <= 0) return sum;
    return UNIT_BY_ID.get(u.unit_id)?.tags.includes('VEHICLE')
      ? sum + Math.min(8, u.max_hull - u.current_hull)
      : sum;
  }, 0);
  const crewMissing = run.roster.reduce((sum, u) => {
    if (u.current_hull <= 0) return sum;
    const tags = UNIT_BY_ID.get(u.unit_id)?.tags ?? [];
    return tags.includes('INFANTRY') || tags.includes('CREW')
      ? sum + Math.min(8, u.max_hull - u.current_hull)
      : sum;
  }, 0);

  if (vehMissing >= 8 || (vehMissing >= 5 && vehMissing >= crewMissing)) {
    return (
      actions.find(
        (a) => a.type === 'BIVOUAC_ACTION' && a.action.type === 'REPAIR_VEHICLES',
      ) ?? actions[0]!
    );
  }
  if (crewMissing >= 6) {
    return (
      actions.find(
        (a) => a.type === 'BIVOUAC_ACTION' && a.action.type === 'REST_CREW',
      ) ?? actions[0]!
    );
  }

  // Upgrade high-impact cards
  const upgradeOrder = [
    'card_lg_ap_round',
    'card_lg_hemortar',
    'card_lg_autocannon',
    'card_lg_counterbattery',
    'card_lg_ht_overwatch',
    'card_lg_mg_burst',
    'card_lg_landship_cannon',
    'card_lg_howitzer_shell',
    'card_lg_flak_burst',
    'card_lg_hulldown',
    'card_lg_steel_wall',
    'card_lg_riflevolley',
  ];
  const upgradeActions = actions.filter(
    (a): a is Extract<PlaytestAction, { type: 'BIVOUAC_ACTION' }> =>
      a.type === 'BIVOUAC_ACTION' && a.action.type === 'UPGRADE_CARD',
  );
  for (const cid of upgradeOrder) {
    const match = upgradeActions.find((a) => {
      if (a.action.type !== 'UPGRADE_CARD') return false;
      const inst = run.deck.find((c) => c.instance_id === a.action.cardInstanceId);
      return inst?.card_id === cid;
    });
    if (match) return match;
  }

  // Strategic: remove bloat if nothing great to upgrade
  if (tier === 'tier3_strategic') {
    const bloatOrder = ['card_lg_smoke_round', 'card_lg_throttle', 'card_lg_shift'];
    const removeActions = actions.filter(
      (a): a is Extract<PlaytestAction, { type: 'BIVOUAC_ACTION' }> =>
        a.type === 'BIVOUAC_ACTION' && a.action.type === 'REMOVE_CARD',
    );
    for (const cid of bloatOrder) {
      const match = removeActions.find((a) => {
        if (a.action.type !== 'REMOVE_CARD') return false;
        const inst = run.deck.find((c) => c.instance_id === a.action.cardInstanceId);
        return inst?.card_id === cid;
      });
      if (match) return match;
    }
  }

  return upgradeActions[0] ?? actions[0]!;
}

export function selectPolicyAction(
  state: GameStoreState,
  ctx: PolicyContext,
): { phase: PlaytestPhase; action: PlaytestAction | null } {
  const { phase, actions } = enumerateLegalActions(state, {
    includeDeploymentMoves: ctx.tier !== 'tier1_reactive',
  });

  if (actions.length === 0) {
    return { phase, action: null };
  }

  // TIER 0: Uniformly Random Fuzzer (with loop breakers for Deployment & Settlement)
  if (ctx.tier === 'tier0_random') {
    if (phase === 'DEPLOYMENT') {
      if (ctx.deploymentStepsTaken >= 1 || ctx.rng.next() < 0.5) {
        return {
          phase,
          action: actions.find((a) => a.type === 'CONFIRM_DEPLOYMENT') ?? actions[0]!,
        };
      }
      const moves = actions.filter((a) => a.type === 'REPOSITION_UNIT');
      if (moves.length > 0) {
        return { phase, action: moves[Math.floor(ctx.rng.next() * moves.length)]! };
      }
      return { phase, action: actions[0]! };
    }
    if (phase === 'PLAYER_TURN') {
      const cardPlays = actions.filter((a) => a.type === 'PLAY_CARD');
      if (cardPlays.length > 0) {
        return {
          phase,
          action: cardPlays[Math.floor(ctx.rng.next() * cardPlays.length)]!,
        };
      }
      return {
        phase,
        action: actions.find((a) => a.type === 'END_TURN') ?? actions[0]!,
      };
    }
    if (phase === 'SETTLEMENT_STATE') {
      if (ctx.settlementStepsTaken >= 2 || ctx.rng.next() < 0.35) {
        return {
          phase,
          action: actions.find((a) => a.type === 'LEAVE_SETTLEMENT') ?? actions[0]!,
        };
      }
      return { phase, action: actions[Math.floor(ctx.rng.next() * actions.length)]! };
    }
    return { phase, action: actions[Math.floor(ctx.rng.next() * actions.length)]! };
  }

  // Single-choice phases
  if (actions.length === 1) {
    return { phase, action: actions[0]! };
  }

  // MAP_NAVIGATION
  if (phase === 'MAP_NAVIGATION') {
    const travelActions = actions.filter(
      (a): a is Extract<PlaytestAction, { type: 'TRAVEL_EDGE' }> =>
        a.type === 'TRAVEL_EDGE',
    );
    if (ctx.tier === 'tier3_strategic') {
      const best = chooseStrategicMapEdge(
        state,
        travelActions.map((t) => t.edge),
      );
      return {
        phase,
        action: travelActions.find((t) => t.edge.id === best.id) ?? travelActions[0]!,
      };
    }
    if (ctx.tier === 'tier2_tactical') {
      // Tactical looks 1 node ahead: avoids Elites when damaged, likes Bivouac/Settlement when low
      const hullRatio =
        state.run.roster.reduce((s, u) => s + u.current_hull, 0) /
        Math.max(1, state.run.roster.reduce((s, u) => s + u.max_hull, 0));
      let best = travelActions[0]!;
      let bestSc = -Infinity;
      for (const ta of travelActions) {
        const dest = getMapNode(state.sectorMap, ta.edge.to_node_id);
        let sc = 0;
        if (dest?.type === 'NODE_BIVOUAC') sc += hullRatio < 0.7 ? 20 : 10;
        if (dest?.type === 'NODE_SETTLEMENT') sc += state.run.resources.scrap >= 90 ? 22 : 10;
        if (dest?.type === 'NODE_ELITE') sc += hullRatio >= 0.8 ? 16 : -20;
        if (dest?.type === 'NODE_SKIRMISH') sc += 12;
        if (dest?.type === 'NODE_UNKNOWN') sc += 11;
        if (ta.edge.terrain === 'HARDPACK_ROAD') sc += 5;
        if (ta.edge.terrain === 'DEEP_DUNES') sc -= 6;
        if (sc > bestSc) {
          bestSc = sc;
          best = ta;
        }
      }
      return { phase, action: best };
    }
    // Tier 1 reactive: avoids Elites if damaged, otherwise picks deterministically
    const nonElite = travelActions.find(
      (ta) => getMapNode(state.sectorMap, ta.edge.to_node_id)?.type !== 'NODE_ELITE',
    );
    return { phase, action: nonElite ?? travelActions[0]! };
  }

  // DEPLOYMENT
  if (phase === 'DEPLOYMENT') {
    if (ctx.tier === 'tier1_reactive' || !state.combat) {
      return {
        phase,
        action: actions.find((a) => a.type === 'CONFIRM_DEPLOYMENT') ?? actions[0]!,
      };
    }
    return {
      phase,
      action: chooseBestDeploymentAction(state.combat, actions, ctx),
    };
  }

  // PLAYER_TURN
  if (phase === 'PLAYER_TURN' && state.combat) {
    const cardPlays = actions.filter(
      (a): a is Extract<PlaytestAction, { type: 'PLAY_CARD' }> =>
        a.type === 'PLAY_CARD',
    );
    const endTurn = actions.find((a) => a.type === 'END_TURN')!;
    if (cardPlays.length === 0) return { phase, action: endTurn };

    // Tier 1: Naive greedy immediate damage / shield without intent awareness or Massed Fire planning
    if (ctx.tier === 'tier1_reactive') {
      let best: PlaytestAction = endTurn;
      let bestVal = 0.5;
      for (const play of cardPlays) {
        const def = CARD_BY_ID.get(play.cardId);
        if (!def) continue;
        let val = 1;
        if (play.options.targetTile && def.effects.some((e) => e.type === 'DAMAGE')) {
          const pred = predictCardTargetDamage(
            state.combat,
            play.cardInstanceId,
            play.options.targetTile,
            play.options.sourceUnitId,
          );
          val = (pred?.hullDamage ?? 0) * 3 + (pred?.totalDamage ?? 0);
        } else if (def.effects.some((e) => e.type === 'SHIELD')) {
          const shieldEff = def.effects.find((e) => e.type === 'SHIELD');
          val = (shieldEff?.amount ?? 4) * 1.4;
        } else if (def.effects.some((e) => e.type === 'HEAL')) {
          val = 10;
        } else if (def.effects.some((e) => e.type === 'DRAW_CARDS')) {
          val = 6;
        } else if (def.effects.some((e) => e.type === 'MOVE' || e.type === 'SWAP')) {
          val = 0.2; // novices rarely use tactical movement well
        }
        if (val > bestVal) {
          bestVal = val;
          best = play;
        }
      }
      return { phase, action: best };
    }

    // Tier 2 & Tier 3: Full state-simulation lookahead scoring
    const isStrategic = ctx.tier === 'tier3_strategic';
    let best: PlaytestAction = endTurn;
    let bestScore = 1.0; // don't play net-negative cards (e.g. pointless fuel/smoke/swap)
    const simRng = createSeededRng(state.seed + state.rngStep * 17 + 999);

    for (const play of cardPlays) {
      try {
        const after = playCard(
          state.combat,
          play.cardInstanceId,
          play.options,
          simRng,
        );
        const sc = scoreCombatSnapshot(state.combat, after, play, isStrategic);
        if (sc > bestScore) {
          bestScore = sc;
          best = play;
        }
      } catch {
        // skip if simulation throws (though validator should catch)
      }
    }
    return { phase, action: best };
  }

  // POST_NODE_REWARDS
  if (phase === 'POST_NODE_REWARDS') {
    const skip = actions.find(
      (a) => a.type === 'CLAIM_REWARD_CARD' && a.cardId === 'SKIP',
    )!;
    const drafts = actions.filter(
      (a): a is Extract<PlaytestAction, { type: 'CLAIM_REWARD_CARD' }> =>
        a.type === 'CLAIM_REWARD_CARD' && a.cardId !== 'SKIP',
    );
    if (drafts.length === 0) return { phase, action: skip };

    if (ctx.tier === 'tier1_reactive') {
      // Novice almost always takes a card (prefers Rare > Uncommon > Common)
      const rarityRank = (id: string) => {
        const r = CARD_BY_ID.get(id)?.rarity;
        return r === 'RARE' ? 3 : r === 'UNCOMMON' ? 2 : 1;
      };
      const sorted = [...drafts].sort((a, b) => rarityRank(b.cardId) - rarityRank(a.cardId));
      return { phase, action: sorted[0] ?? skip };
    }

    const threshold = ctx.tier === 'tier3_strategic'
      ? (state.run.deck.length >= 18 ? 84 : 72)
      : (state.run.deck.length >= 20 ? 78 : 65);
    let best: PlaytestAction = skip;
    let bestSc = threshold;
    for (const d of drafts) {
      const sc = CARD_TIER_SCORE[d.cardId] ?? 55;
      if (sc > bestSc) {
        bestSc = sc;
        best = d;
      }
    }
    return { phase, action: best };
  }

  // SETTLEMENT_STATE
  if (phase === 'SETTLEMENT_STATE') {
    return {
      phase,
      action: chooseSettlementAction(state, actions, ctx.tier, ctx),
    };
  }

  // EVENT_CHOICE
  if (phase === 'EVENT_CHOICE') {
    return { phase, action: chooseEventAction(state, actions, ctx.tier) };
  }

  // EVENT_MOD_DRAFT
  if (phase === 'EVENT_MOD_DRAFT') {
    const installs = actions.filter(
      (a): a is Extract<PlaytestAction, { type: 'CLAIM_EVENT_MOD' }> =>
        a.type === 'CLAIM_EVENT_MOD',
    );
    if (installs.length === 0) {
      return {
        phase,
        action: actions.find((a) => a.type === 'SKIP_EVENT_MOD') ?? actions[0]!,
      };
    }
    let best = installs[0]!;
    let bestSc = -Infinity;
    for (const ins of installs) {
      const u = state.run.roster.find((x) => x.instance_id === ins.unitInstanceId);
      let sc = (MOD_PRIORITY[ins.modId] ?? 50) + (u && !u.mod_id ? 25 : -10);
      if (ins.modId === 'mod_reactive_plate' && u?.unit_id === 'unit_lg_halftrack') sc += 15;
      if (ins.modId === 'mod_optics' && u?.unit_id === 'unit_lg_halftrack') sc += 15;
      if (ins.modId === 'mod_autoloader' && u?.unit_id === 'unit_lg_mortar') sc += 15;
      if (sc > bestSc) {
        bestSc = sc;
        best = ins;
      }
    }
    return { phase, action: best };
  }

  // BIVOUAC_STATE
  if (phase === 'BIVOUAC_STATE') {
    return { phase, action: chooseBivouacAction(state, actions, ctx.tier) };
  }

  return { phase, action: actions[0]! };
}
