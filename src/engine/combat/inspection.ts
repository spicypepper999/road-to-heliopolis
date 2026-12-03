import { CARD_BY_ID, ENEMY_BY_ID, UNIT_BY_ID } from '../../data';
import type { GridSide, RelativeTileCoordinate, StatusEffectId } from '../../types';
import { doesUnitMatchCard } from './cardResolver';
import { getEffectiveEnemyArmor, getEffectiveUnitArmor } from './damagePipeline';
import {
  getAliveEnemyUnits,
  getAlivePlayerUnits,
  getPlayerUnitAt,
  isOrthogonallyAdjacent,
  ROW_FRONT,
  ROW_REAR,
} from './grid';
import { getStatusStacks, STATUS_EFFECT_REGISTRY } from './statusEffects';
import type { CombatState } from './types';

export interface CombatLogAffectedUnit {
  side: GridSide;
  instanceId: string;
  unitId: string;
  name: string;
  coord: RelativeTileCoordinate;
  alive: boolean;
  currentHull: number;
  maxHull: number;
  armor: number;
  shield: number;
}

export interface CombatLogEntryMeta {
  entry: string;
  affectedUnits: CombatLogAffectedUnit[];
  cardName?: string;
  cardDescription?: string;
  mentionedStatuses: StatusEffectId[];
}

export interface UnitCrossEffectLink {
  targetSide: GridSide;
  targetInstanceId: string;
  targetCoord: RelativeTileCoordinate;
  label: string;
  direction: 'OUTGOING' | 'INCOMING';
}

const ALL_STATUS_IDS = Object.keys(STATUS_EFFECT_REGISTRY) as StatusEffectId[];
const PLAYED_CARD_REGEX = /^Played .+ \((card_[a-z0-9_]+)\)\./i;

/**
 * Resolve which units, cards, and statuses a combat log entry references so the UI
 * can render a rich tooltip and highlight affected units on the battlefield.
 */
export function resolveCombatLogEntryMeta(
  entry: string,
  state: CombatState,
): CombatLogEntryMeta {
  const affectedUnits: CombatLogAffectedUnit[] = [];
  const seenInstanceIds = new Set<string>();

  const pushPlayerUnit = (u: CombatState['player_units'][number]) => {
    if (seenInstanceIds.has(u.instance_id)) {
      return;
    }
    seenInstanceIds.add(u.instance_id);
    const def = UNIT_BY_ID.get(u.unit_id);
    affectedUnits.push({
      side: 'PLAYER',
      instanceId: u.instance_id,
      unitId: u.unit_id,
      name: def?.name ?? u.unit_id,
      coord: u.position,
      alive: u.current_hull > 0,
      currentHull: u.current_hull,
      maxHull: u.max_hull,
      armor: getEffectiveUnitArmor(state, u),
      shield: u.shield,
    });
  };

  const pushEnemyUnit = (e: CombatState['enemy_units'][number]) => {
    if (seenInstanceIds.has(e.instance_id)) {
      return;
    }
    seenInstanceIds.add(e.instance_id);
    const def = ENEMY_BY_ID.get(e.enemy_id);
    affectedUnits.push({
      side: 'ENEMY',
      instanceId: e.instance_id,
      unitId: e.enemy_id,
      name: def?.name ?? e.enemy_id,
      coord: e.position,
      alive: e.current_hull > 0,
      currentHull: e.current_hull,
      maxHull: e.max_hull,
      armor: getEffectiveEnemyArmor(e),
      shield: e.shield,
    });
  };

  const lowerEntry = entry.toLowerCase();

  for (const unit of state.player_units) {
    const def = UNIT_BY_ID.get(unit.unit_id);
    const matchesId =
      lowerEntry.includes(unit.unit_id.toLowerCase()) ||
      lowerEntry.includes(unit.instance_id.toLowerCase());
    const matchesName = def
      ? lowerEntry.includes(def.name.toLowerCase())
      : false;
    if (matchesId || matchesName) {
      pushPlayerUnit(unit);
    }
  }

  for (const enemy of state.enemy_units) {
    const def = ENEMY_BY_ID.get(enemy.enemy_id);
    const matchesId =
      lowerEntry.includes(enemy.enemy_id.toLowerCase()) ||
      lowerEntry.includes(enemy.instance_id.toLowerCase());
    const matchesName = def
      ? lowerEntry.includes(def.name.toLowerCase())
      : false;
    if (matchesId || matchesName) {
      pushEnemyUnit(enemy);
    }
  }

  let cardName: string | undefined;
  let cardDescription: string | undefined;
  const playedMatch = entry.match(PLAYED_CARD_REGEX);
  const matchedCardId = playedMatch?.[1];
  if (matchedCardId) {
    const cardDef = CARD_BY_ID.get(matchedCardId);
    if (cardDef) {
      cardName = cardDef.name;
      cardDescription = cardDef.description;
      if (
        affectedUnits.length === 0 &&
        cardDef.unit_tag !== 'UNIVERSAL' &&
        cardDef.unit_tag !== 'STATUS'
      ) {
        for (const unit of getAlivePlayerUnits(state)) {
          if (doesUnitMatchCard(unit, cardDef)) {
            pushPlayerUnit(unit);
          }
        }
      }
    }
  }

  const mentionedStatuses = ALL_STATUS_IDS.filter((statusId) => {
    const def = STATUS_EFFECT_REGISTRY[statusId];
    return (
      entry.includes(statusId) ||
      lowerEntry.includes(def.name.toLowerCase())
    );
  });

  return {
    entry,
    affectedUnits,
    cardName,
    cardDescription,
    mentionedStatuses,
  };
}

/**
 * Compute all active cross-unit passive/status links for a hovered unit (both
 * effects this unit grants to others and effects other units grant to it).
 */
export function getUnitCrossEffects(
  state: CombatState,
  side: GridSide,
  unitInstanceId: string,
): UnitCrossEffectLink[] {
  const links: UnitCrossEffectLink[] = [];

  if (side === 'PLAYER') {
    const unit = state.player_units.find(
      (u) => u.instance_id === unitInstanceId && u.current_hull > 0,
    );
    if (!unit) {
      return links;
    }

    const unitDef = UNIT_BY_ID.get(unit.unit_id);
    const aliveAllies = getAlivePlayerUnits(state);

    // Outgoing: Heavy Half-Track in ROW_FRONT grants +1 Armor to rear ally directly behind
    if (unit.unit_id === 'unit_lg_halftrack' && unit.position.row === ROW_FRONT) {
      const rearAlly = getPlayerUnitAt(state, unit.position.lane, ROW_REAR);
      if (rearAlly) {
        links.push({
          targetSide: 'PLAYER',
          targetInstanceId: rearAlly.instance_id,
          targetCoord: rearAlly.position,
          label: '+1 ARM (Half-Track Cover)',
          direction: 'OUTGOING',
        });
      }
    }

    // Outgoing: Command Car removes Rigid Doctrine movement CP penalty for adjacent allies
    if (unit.unit_id === 'unit_lg_command') {
      for (const ally of aliveAllies) {
        if (
          ally.instance_id !== unit.instance_id &&
          isOrthogonallyAdjacent(unit.position, ally.position)
        ) {
          links.push({
            targetSide: 'PLAYER',
            targetInstanceId: ally.instance_id,
            targetCoord: ally.position,
            label: '0 CP Move Penalty (Command)',
            direction: 'OUTGOING',
          });
        }
      }
    }

    // Outgoing: Combat Engineers repair +2 Health post-combat on adjacent VEHICLE units
    if (unit.unit_id === 'unit_lg_engineers') {
      for (const ally of aliveAllies) {
        if (
          ally.instance_id !== unit.instance_id &&
          isOrthogonallyAdjacent(unit.position, ally.position) &&
          UNIT_BY_ID.get(ally.unit_id)?.tags.includes('VEHICLE')
        ) {
          links.push({
            targetSide: 'PLAYER',
            targetInstanceId: ally.instance_id,
            targetCoord: ally.position,
            label: '+2 Post-Combat Health (Engineers)',
            direction: 'OUTGOING',
          });
        }
      }
    }

    // Outgoing: BARRICADE retaliates against same/adjacent-lane enemies firing upon any unit in this lane
    const barricadeStacks = getStatusStacks(unit, 'BARRICADE');
    if (barricadeStacks > 0) {
      for (const ally of aliveAllies) {
        if (
          ally.instance_id !== unit.instance_id &&
          ally.position.lane === unit.position.lane
        ) {
          links.push({
            targetSide: 'PLAYER',
            targetInstanceId: ally.instance_id,
            targetCoord: ally.position,
            label: `Barricade Cover (${barricadeStacks} dmg)`,
            direction: 'OUTGOING',
          });
        }
      }
      for (const enemy of getAliveEnemyUnits(state)) {
        if (Math.abs(enemy.position.lane - unit.position.lane) <= 1) {
          links.push({
            targetSide: 'ENEMY',
            targetInstanceId: enemy.instance_id,
            targetCoord: enemy.position,
            label: `Barricade Retaliation (${barricadeStacks} dmg)`,
            direction: 'OUTGOING',
          });
        }
      }
    }

    // Incoming: Rear ally directly behind an alive Heavy Half-Track in ROW_FRONT
    if (unit.position.row === ROW_REAR) {
      const frontAlly = getPlayerUnitAt(state, unit.position.lane, ROW_FRONT);
      if (frontAlly && frontAlly.unit_id === 'unit_lg_halftrack') {
        links.push({
          targetSide: 'PLAYER',
          targetInstanceId: frontAlly.instance_id,
          targetCoord: frontAlly.position,
          label: 'Granting +1 ARM',
          direction: 'INCOMING',
        });
      }
    }

    // Incoming: Ally adjacent to Command Car
    if (unit.unit_id !== 'unit_lg_command') {
      for (const ally of aliveAllies) {
        if (
          ally.unit_id === 'unit_lg_command' &&
          isOrthogonallyAdjacent(ally.position, unit.position)
        ) {
          links.push({
            targetSide: 'PLAYER',
            targetInstanceId: ally.instance_id,
            targetCoord: ally.position,
            label: 'Granting 0 CP Move Penalty',
            direction: 'INCOMING',
          });
        }
      }
    }

    // Incoming: VEHICLE adjacent to Combat Engineers
    if (unitDef?.tags.includes('VEHICLE')) {
      for (const ally of aliveAllies) {
        if (
          ally.unit_id === 'unit_lg_engineers' &&
          isOrthogonallyAdjacent(ally.position, unit.position)
        ) {
          links.push({
            targetSide: 'PLAYER',
            targetInstanceId: ally.instance_id,
            targetCoord: ally.position,
            label: 'Granting +2 Post-Combat Health',
            direction: 'INCOMING',
          });
        }
      }
    }

    return links;
  }

  // ENEMY side
  const enemy = state.enemy_units.find(
    (e) => e.instance_id === unitInstanceId && e.current_hull > 0,
  );
  if (!enemy) {
    return links;
  }

  const enemyDef = ENEMY_BY_ID.get(enemy.enemy_id);
  const aliveEnemies = getAliveEnemyUnits(state);
  const allyBuff = enemyDef?.intents.reduce(
    (maxBuff, intent) => Math.max(maxBuff, intent.ally_damage_buff ?? 0),
    0,
  ) ?? 0;

  // Outgoing: Command Dreadnought (or any enemy with ally_damage_buff) buffs all other alive enemies
  if (allyBuff > 0) {
    for (const other of aliveEnemies) {
      if (other.instance_id !== enemy.instance_id) {
        links.push({
          targetSide: 'ENEMY',
          targetInstanceId: other.instance_id,
          targetCoord: other.position,
          label: `+${allyBuff} DMG Aura`,
          direction: 'OUTGOING',
        });
      }
    }
  }

  // Incoming: Enemies receiving an ally_damage_buff aura from another alive enemy
  for (const other of aliveEnemies) {
    if (other.instance_id === enemy.instance_id) {
      continue;
    }
    const otherDef = ENEMY_BY_ID.get(other.enemy_id);
    const otherBuff = otherDef?.intents.reduce(
      (maxBuff, intent) => Math.max(maxBuff, intent.ally_damage_buff ?? 0),
      0,
    ) ?? 0;
    if (otherBuff > 0) {
      links.push({
        targetSide: 'ENEMY',
        targetInstanceId: other.instance_id,
        targetCoord: other.position,
        label: `Granting +${otherBuff} DMG`,
        direction: 'INCOMING',
      });
    }
  }

  return links;
}
