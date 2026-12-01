import type { GridSide, LaneIndex, RowIndex } from '../types';
import type { BattlefieldLayout, DividerRect, TileRect } from './types';

const LANES: readonly LaneIndex[] = [0, 1, 2];

/**
 * Computes vertically aligned 3-lane pixel rectangles for the WebGL battlefield:
 * - Top block: Enemy ROW_REAR (row 1), then Enemy ROW_FRONT (row 0, facing DOWN)
 * - Center strip: 3-lane Engagement Divider (Massed Fire counters)
 * - Bottom block: Player ROW_FRONT (row 0, facing UP), then Player ROW_REAR (row 1)
 */
export function computeBattlefieldLayout(
  width: number,
  height: number,
): BattlefieldLayout {
  const safeW = Math.max(360, width);
  const safeH = Math.max(420, height);

  const padX = 16;
  const padY = 12;
  const colGap = 10;
  const rowGap = 8;
  const headerH = 20;
  const dividerH = 28;
  const sectionGap = 10;

  const tileW = (safeW - padX * 2 - colGap * 2) / 3;
  const usableTileH =
    safeH - padY * 2 - headerH * 2 - dividerH - sectionGap * 2 - rowGap * 2;
  const tileH = Math.max(76, usableTileH / 4);

  const tiles: TileRect[] = [];
  const dividers: DividerRect[] = [];

  // Enemy Header + Enemy ROW_REAR (1) + Enemy ROW_FRONT (0)
  const enemyHeaderY = padY;
  const enemyRearY = enemyHeaderY + headerH;
  const enemyFrontY = enemyRearY + tileH + rowGap;

  for (const [row, y] of [
    [1 as RowIndex, enemyRearY],
    [0 as RowIndex, enemyFrontY],
  ] as const) {
    for (const lane of LANES) {
      const x = padX + lane * (tileW + colGap);
      tiles.push({
        side: 'ENEMY',
        lane,
        row,
        x,
        y,
        width: tileW,
        height: tileH,
        centerX: x + tileW / 2,
        centerY: y + tileH / 2,
      });
    }
  }

  // Center Engagement Divider
  const dividerY = enemyFrontY + tileH + sectionGap;
  for (const lane of LANES) {
    const x = padX + lane * (tileW + colGap);
    dividers.push({
      lane,
      x,
      y: dividerY,
      width: tileW,
      height: dividerH,
    });
  }

  // Player Header + Player ROW_FRONT (0) + Player ROW_REAR (1)
  const playerHeaderY = dividerY + dividerH + sectionGap;
  const playerFrontY = playerHeaderY + headerH;
  const playerRearY = playerFrontY + tileH + rowGap;

  for (const [row, y] of [
    [0 as RowIndex, playerFrontY],
    [1 as RowIndex, playerRearY],
  ] as const) {
    for (const lane of LANES) {
      const x = padX + lane * (tileW + colGap);
      tiles.push({
        side: 'PLAYER',
        lane,
        row,
        x,
        y,
        width: tileW,
        height: tileH,
        centerX: x + tileW / 2,
        centerY: y + tileH / 2,
      });
    }
  }

  return {
    width: safeW,
    height: safeH,
    tiles,
    dividers,
    enemyHeaderY,
    playerHeaderY,
  };
}

export function findTileRect(
  layout: BattlefieldLayout,
  side: GridSide,
  lane: LaneIndex,
  row: RowIndex,
): TileRect | undefined {
  return layout.tiles.find(
    (t) => t.side === side && t.lane === lane && t.row === row,
  );
}
