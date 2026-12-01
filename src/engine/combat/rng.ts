export interface Rng {
  /** Returns a deterministic float in [0, 1). */
  next: () => number;
}

/**
 * Seeded Mulberry32 PRNG for deterministic combat shuffles, enemy intent rolls,
 * and random targeting in headless tests and replays.
 */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return {
    next(): number {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

export function shuffleArray<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    const current = result[i];
    const swap = result[j];
    if (current !== undefined && swap !== undefined) {
      result[i] = swap;
      result[j] = current;
    }
  }
  return result;
}

export function pickWeighted<T extends { weight?: number }>(
  items: readonly T[],
  rng: Rng,
): T {
  if (items.length === 0) {
    throw new Error('Cannot pick from an empty weighted list.');
  }
  const totalWeight = items.reduce((sum, item) => sum + (item.weight ?? 1), 0);
  if (totalWeight <= 0) {
    const first = items[0];
    if (!first) {
      throw new Error('Cannot pick from an empty weighted list.');
    }
    return first;
  }
  let roll = rng.next() * totalWeight;
  for (const item of items) {
    roll -= item.weight ?? 1;
    if (roll < 0) {
      return item;
    }
  }
  const last = items[items.length - 1];
  if (!last) {
    throw new Error('Cannot pick from an empty weighted list.');
  }
  return last;
}
