import type {
  GridSide,
  LaneIndex,
  RelativeTileCoordinate,
  RowIndex,
} from '../types';
import type { PredictedDamage } from '../engine/combat';

export type UnitAnimationState = 'idle' | 'fire' | 'hit' | 'move' | 'wrecked';

export interface TileRect {
  side: GridSide;
  lane: LaneIndex;
  row: RowIndex;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export interface DividerRect {
  lane: LaneIndex;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BattlefieldLayout {
  width: number;
  height: number;
  tiles: TileRect[];
  dividers: DividerRect[];
  enemyHeaderY: number;
  playerHeaderY: number;
}

export interface StageInteractionState {
  isDeployment: boolean;
  inputLocked: boolean;
  selectedDeployUnitId: string | null;
  validEnemyTargets: RelativeTileCoordinate[];
  isSelectedEnemyTargeting: boolean;
  isPlayerFlankShot: boolean;
  targetPreviews: Record<string, PredictedDamage>;
  highlightedPlayerTiles: RelativeTileCoordinate[];
}

export interface BattlefieldCallbacks {
  onPlayerTileClick: (lane: LaneIndex, row: RowIndex) => void;
  onEnemyTileClick: (lane: LaneIndex, row: RowIndex) => void;
  onPlaybackChange?: (isPlaying: boolean) => void;
}
