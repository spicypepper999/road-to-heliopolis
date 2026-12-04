import type { PlayCardOptions } from '../../src/engine/combat';
import type { BivouacAction } from '../../src/engine/economy';
import type { MapEdge } from '../../src/engine/map';
import type {
  GameStoreState,
} from '../../src/store/useGameStore';
import type { RelativeTileCoordinate, TerrainType } from '../../src/types';

export type PlaytestPhase =
  | 'GAME_OVER'
  | 'ACT1_VICTORY'
  | 'MAP_NAVIGATION'
  | 'DEPLOYMENT'
  | 'PLAYER_TURN'
  | 'COMBAT_TERMINAL'
  | 'POST_NODE_REWARDS'
  | 'SETTLEMENT_STATE'
  | 'EVENT_CHOICE'
  | 'EVENT_MOD_DRAFT'
  | 'EVENT_SUMMARY'
  | 'BIVOUAC_STATE'
  | 'UNKNOWN_STUCK';

export type PlaytestAction =
  | { type: 'TRAVEL_EDGE'; edge: MapEdge; label: string }
  | {
      type: 'REPOSITION_UNIT';
      unitInstanceId: string;
      destination: RelativeTileCoordinate;
      label: string;
    }
  | { type: 'CONFIRM_DEPLOYMENT'; label: string }
  | {
      type: 'PLAY_CARD';
      cardInstanceId: string;
      cardId: string;
      options: PlayCardOptions;
      label: string;
    }
  | { type: 'END_TURN'; label: string }
  | { type: 'FINALIZE_COMBAT'; label: string }
  | { type: 'CLAIM_REWARD_CARD'; cardId: string | 'SKIP'; label: string }
  | {
      type: 'BUY_SUPPLY';
      resource: 'fuel' | 'supplies' | 'ammo';
      qty: number;
      label: string;
    }
  | {
      type: 'REPAIR_UNIT';
      unitInstanceId: string;
      steps: number;
      label: string;
    }
  | { type: 'BUY_CARD'; cardId: string; label: string }
  | {
      type: 'BUY_MOD';
      modId: string;
      unitInstanceId: string;
      label: string;
    }
  | {
      type: 'HIRE_UNIT';
      unitId: string;
      position: RelativeTileCoordinate;
      label: string;
    }
  | { type: 'SELL_CARGO'; label: string }
  | { type: 'RAID_SETTLEMENT'; label: string }
  | { type: 'LEAVE_SETTLEMENT'; label: string }
  | {
      type: 'CHOOSE_EVENT_OPTION';
      choiceId: string;
      removeCardInstanceId?: string;
      label: string;
    }
  | {
      type: 'CLAIM_EVENT_MOD';
      modId: string;
      unitInstanceId: string;
      label: string;
    }
  | { type: 'SKIP_EVENT_MOD'; label: string }
  | { type: 'DISMISS_EVENT_SUMMARY'; label: string }
  | { type: 'BIVOUAC_ACTION'; action: BivouacAction; label: string };

export interface InvariantViolation {
  code: string;
  severity: 'P0' | 'P1' | 'P2';
  message: string;
  seed: number;
  step: number;
  phase: PlaytestPhase;
  nodeId: string;
  encounterId?: string;
  lastAction?: string;
}

export interface EncounterTelemetry {
  seed: number;
  tier: string;
  row: number;
  nodeId: string;
  encounterId: string;
  nodeType: string;
  terrain: TerrainType | null;
  outcome: 'VICTORY_ELIMINATION' | 'VICTORY_ESCAPED' | 'DEFEAT' | 'STALLED';
  turns: number;
  hullLost: number;
  startingHullSum: number;
  endingHullSum: number;
  unitsLost: number;
  cargoLost: number;
  ammoSpent: number;
  fuelSpent: number;
  cardsPlayed: number;
  cardIdsPlayed: string[];
  hadZeroSuppliesExhaustion: boolean;
  hadZeroFuelLock: boolean;
}

export interface RowSnapshot {
  row: number;
  nodeType: string;
  scrap: number;
  fuel: number;
  supplies: number;
  ammo: number;
  cargo: number;
  bounty: number;
  aliveUnits: number;
  totalHull: number;
  maxHull: number;
  deckSize: number;
}

export interface EventTelemetry {
  eventId: string;
  choiceId: string;
  triggeredCombat: boolean;
  bountyAfter: number;
}

export interface SettlementTelemetry {
  row: number;
  tradeLocked: boolean;
  raided: boolean;
  militiaAmbush: boolean;
  scrapSpent: number;
  boughtFuel: number;
  boughtSupplies: number;
  boughtAmmo: number;
  repairedSteps: number;
  cardsBought: string[];
  modsBought: string[];
  unitHired: string | null;
  cargoSold: number;
}

export interface RunTelemetry {
  seed: number;
  tier: string;
  outcome: 'ACT1_VICTORY' | 'DEFEAT' | 'STALLED' | 'ERROR';
  deathCause: string | null;
  deathRow: number;
  deathEncounterId: string | null;
  maxRowReached: number;
  reachedBoss: boolean;
  bossOutcome: string | null;
  totalSteps: number;
  totalCombats: number;
  combatsWon: number;
  combatsEscaped: number;
  elitesAttempted: number;
  elitesWon: number;
  bountyAmbushes: number;
  fuelDeficitTravels: number;
  supplyDeficitTravels: number;
  finalScore: number;
  finalResources: GameStoreState['run']['resources'];
  finalAliveUnits: number;
  finalRosterUnitIds: string[];
  finalMods: string[];
  finalRelics: string[];
  finalDeckSize: number;
  cardsDrafted: string[];
  draftsSkipped: number;
  bivouacActions: string[];
  encounters: EncounterTelemetry[];
  events: EventTelemetry[];
  settlements: SettlementTelemetry[];
  rowSnapshots: RowSnapshot[];
  violations: InvariantViolation[];
  errorMessage?: string;
}

export type SerializedStoreSlice = Omit<
  GameStoreState,
  | 'resetRun'
  | 'getAvailableEdges'
  | 'travelToNode'
  | 'repositionUnitInDeployment'
  | 'confirmCombatDeployment'
  | 'selectCard'
  | 'playSelectedCard'
  | 'endCombatTurn'
  | 'finalizeCombatOutcome'
  | 'claimCombatRewards'
  | 'buySupply'
  | 'repairUnit'
  | 'buyCard'
  | 'buyMod'
  | 'hireUnit'
  | 'sellCargo'
  | 'raidCurrentSettlement'
  | 'leaveSettlement'
  | 'chooseEventOption'
  | 'claimEventMod'
  | 'skipEventMod'
  | 'dismissEventSummary'
  | 'chooseBivouacAction'
>;
