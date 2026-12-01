import { describe, expect, it } from 'vitest';
import { laneToPan } from '../../audio/soundManager';
import { computeBattlefieldLayout, findTileRect } from '../gridLayout';

describe('PixiJS Battlefield Grid Layout & Spatial Audio Panning', () => {
  it('aligns Lanes 0, 1, 2 vertically with Enemy Rear -> Enemy Front -> Divider -> Player Front -> Player Rear', () => {
    const layout = computeBattlefieldLayout(960, 540);
    expect(layout.tiles).toHaveLength(12);
    expect(layout.dividers).toHaveLength(3);

    for (const lane of [0, 1, 2] as const) {
      const enemyRear = findTileRect(layout, 'ENEMY', lane, 1)!;
      const enemyFront = findTileRect(layout, 'ENEMY', lane, 0)!;
      const divider = layout.dividers[lane]!;
      const playerFront = findTileRect(layout, 'PLAYER', lane, 0)!;
      const playerRear = findTileRect(layout, 'PLAYER', lane, 1)!;

      // Exact vertical ordering
      expect(enemyRear.y + enemyRear.height).toBeLessThan(enemyFront.y);
      expect(enemyFront.y + enemyFront.height).toBeLessThan(divider.y);
      expect(divider.y + divider.height).toBeLessThan(playerFront.y);
      expect(playerFront.y + playerFront.height).toBeLessThan(playerRear.y);

      // Exact horizontal alignment per lane
      expect(enemyRear.x).toBeCloseTo(enemyFront.x, 5);
      expect(enemyFront.x).toBeCloseTo(divider.x, 5);
      expect(divider.x).toBeCloseTo(playerFront.x, 5);
      expect(playerFront.x).toBeCloseTo(playerRear.x, 5);
    }
  });

  it('maps lane indices to spatial stereo pan (-0.45, 0, +0.45)', () => {
    expect(laneToPan(0)).toBe(-0.45);
    expect(laneToPan(1)).toBe(0);
    expect(laneToPan(2)).toBe(0.45);
  });
});
