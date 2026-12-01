import type { CardInstance } from './card';
import type { FactionId, GamePhase, SectorNumber } from './common';
import type { UnitInstance } from './unit';

export interface Resources {
  scrap: number;
  fuel: number;
  supplies: number;
  ammo: number;
  cargo: number;
  max_cargo: number;
  bounty: number;
}

export interface ScoreEntry {
  source: string;
  points: number;
  sector: SectorNumber;
}

export interface RunState {
  faction_id: FactionId;
  sector: SectorNumber;
  current_node_id: string;
  phase: GamePhase;
  max_cp: number;
  resources: Resources;
  roster: UnitInstance[];
  deck: CardInstance[];
  relics: string[];
  score_log: ScoreEntry[];
}
