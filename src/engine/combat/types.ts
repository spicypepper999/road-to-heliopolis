import type {
  CardInstance,
  DamageType,
  EnemyInstance,
  EnemyIntentAction,
  FactionId,
  GridSide,
  LaneIndex,
  RelativeTileCoordinate,
  Resources,
  RowIndex,
  StatusEffectId,
  TargetingMode,
  UnitInstance,
  UnitTag,
} from '../../types';

export type CombatPhase =
  | 'DEPLOYMENT'
  | 'PLAYER_TURN'
  | 'ENEMY_TURN'
  | 'VICTORY_ELIMINATION'
  | 'VICTORY_ESCAPED'
  | 'DEFEAT';

export interface CombatUnitState extends UnitInstance {
  starting_hull: number;
  damaged_this_combat: boolean;
  temp_armor: number;
  has_fired_this_combat: boolean;
}

export interface DirectTargetResolution {
  targetCoord: RelativeTileCoordinate | null;
  isFlanking: boolean;
}

export interface TelegraphedLaneWeapon {
  lane: LaneIndex;
  action: EnemyIntentAction;
  locked_target?: RelativeTileCoordinate;
  locked_targets?: RelativeTileCoordinate[];
  preview_target?: RelativeTileCoordinate | null;
  isFlanking?: boolean;
}

export interface EnemyIntentState {
  action: EnemyIntentAction;
  locked_target?: RelativeTileCoordinate;
  locked_targets?: RelativeTileCoordinate[];
  preview_target?: RelativeTileCoordinate | null;
  isFlanking?: boolean;
  lane_weapons?: TelegraphedLaneWeapon[];
}

export interface CombatEnemyState extends EnemyInstance {
  turn_counter: number;
  current_intent: EnemyIntentState | null;
}

export interface TileStatus {
  side: GridSide;
  lane: LaneIndex;
  row: RowIndex;
  status_id: 'SMOKE';
  duration: number;
}

export interface CombatCardInstance extends CardInstance {
  original_card_id?: string;
}

export interface EnemyKillRecord {
  enemy_id: string;
  tags: UnitTag[];
  killed_by_incendiary: boolean;
}

export type CombatEvent =
  | {
      type: 'CARD_PLAYED';
      cardId: string;
      cardName: string;
      cpCost: number;
    }
  | {
      type: 'TURN_STARTED';
      turn: number;
      side: GridSide;
    }
  | {
      type: 'UNIT_MOVED';
      side: GridSide;
      unitInstanceId: string;
      unitId: string;
      from: RelativeTileCoordinate;
      to: RelativeTileCoordinate;
    }
  | {
      type: 'UNITS_SWAPPED';
      side: GridSide;
      unitAId: string;
      unitBId: string;
      posA: RelativeTileCoordinate;
      posB: RelativeTileCoordinate;
    }
  | {
      type: 'ATTACK_FIRED';
      attackerSide: GridSide;
      attackerInstanceId: string;
      from: RelativeTileCoordinate;
      to: RelativeTileCoordinate;
      targeting: TargetingMode;
      isFlanking: boolean;
      damageType?: DamageType;
      aoeTiles?: RelativeTileCoordinate[];
    }
  | {
      type: 'DAMAGE_RESOLVED';
      targetSide: GridSide;
      targetInstanceId: string;
      coord: RelativeTileCoordinate;
      rawDamage: number;
      armorBlocked: number;
      shieldAbsorbed: number;
      hullDamage: number;
      isAoe: boolean;
    }
  | {
      type: 'CARGO_LOST';
      unitInstanceId: string;
      coord: RelativeTileCoordinate;
      amount: number;
      remainingCargo: number;
    }
  | {
      type: 'STATUS_APPLIED';
      targetSide: GridSide;
      targetInstanceId?: string;
      coord: RelativeTileCoordinate;
      statusId: StatusEffectId;
      stacks: number;
    }
  | {
      type: 'SHIELD_GAINED';
      targetSide: GridSide;
      targetInstanceId: string;
      coord: RelativeTileCoordinate;
      amount: number;
    }
  | {
      type: 'UNIT_HEALED';
      targetSide: GridSide;
      targetInstanceId: string;
      coord: RelativeTileCoordinate;
      amount: number;
    }
  | {
      type: 'UNIT_DESTROYED';
      targetSide: GridSide;
      targetInstanceId: string;
      unitId: string;
      coord: RelativeTileCoordinate;
    }
  | {
      type: 'ESCAPE_ADVANCED';
      progress: number;
      target: number | null;
    };

export interface PredictedDamage {
  totalDamage: number;
  armorBlocked: number;
  shieldAbsorbed: number;
  hullDamage: number;
  hits: number;
  isFlanking: boolean;
}

export interface CombatActionResult {
  state: CombatState;
  events: CombatEvent[];
}

export interface CombatState {
  encounter_id: string;
  faction_id: FactionId;
  turn: number;
  phase: CombatPhase;
  cp: number;
  max_cp: number;
  resources: Resources;
  temp_ammo: number;
  player_units: CombatUnitState[];
  enemy_units: CombatEnemyState[];
  tile_statuses: TileStatus[];
  draw_pile: CombatCardInstance[];
  hand: CombatCardInstance[];
  discard_pile: CombatCardInstance[];
  exhaust_pile: CombatCardInstance[];
  lane_fire_count: [number, number, number];
  escape_progress: number;
  escape_target: number | null;
  relics: string[];
  active_powers: string[];
  repeat_next_armored_or_artillery: boolean;
  next_artillery_discount: { cp: number; ammo: number } | null;
  war_economy_triggered_this_turn: boolean;
  diesel_injector_used_this_turn: boolean;
  /** When true (e.g. evt_signal_flare ambush), enemies execute an opening turn before Player Turn 1. */
  pending_enemy_ambush?: boolean;
  enemy_kill_log: EnemyKillRecord[];
  last_events: CombatEvent[];
  log: string[];
}

export interface PlayCardOptions {
  /** Player unit instance_id activating the card (required for unit-tagged cards or self-targeted cards). */
  sourceUnitId?: string;
  /** Target tile on either PLAYER or ENEMY grid depending on card targeting mode. */
  targetTile?: RelativeTileCoordinate;
  /** Target ally unit instance_id (for ALLY_ANY / SWAP / MOVE). */
  targetUnitId?: string;
  /** Secondary tile for movement destination (for MOVE / SWAP). */
  destinationTile?: RelativeTileCoordinate;
  /** Target lane index (for LANE_SELECT cards such as Total Fire Mission). */
  targetLane?: LaneIndex;
  /** Target enemy row (for Rolling Barrage). */
  targetRow?: RowIndex;
  /** Card instance_id to discard (for Requisition Order). */
  discardCardInstanceId?: string;
}

export interface PlayValidationResult {
  valid: boolean;
  reason?: string;
  effectiveCpCost?: number;
  effectiveResourceCost?: {
    ammo: number;
    fuel: number;
    supplies: number;
  };
}
