import type { GridSide, RelativeTileCoordinate } from '../../types';

export type PlaybackSpeed = '1x' | '2x' | 'INSTANT';

export type VfxKind = 'tracer' | 'flank_arc' | 'mortar_arc' | 'aoe_cross';

export interface ActiveVfx {
  id: string;
  kind: VfxKind;
  attackerSide: GridSide;
  from: RelativeTileCoordinate;
  to: RelativeTileCoordinate;
  aoeTiles?: RelativeTileCoordinate[];
}

export type PopupTone =
  | 'hull'
  | 'shield'
  | 'armor'
  | 'status'
  | 'cargo'
  | 'heal'
  | 'destroyed';

export interface FloatingPopup {
  id: string;
  side: GridSide;
  coord: RelativeTileCoordinate;
  text: string;
  tone: PopupTone;
}
