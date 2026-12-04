import { describe, expect, it } from 'vitest';
import { parseRunSeed, useGameStore } from '../useGameStore';

describe('parseRunSeed & resetRun custom seed support', () => {
  it('returns undefined for empty or whitespace input so runs default to random', () => {
    expect(parseRunSeed('')).toBeUndefined();
    expect(parseRunSeed('   \t  ')).toBeUndefined();
  });

  it('preserves exact uint32 numeric seeds including zero and optional # prefix', () => {
    expect(parseRunSeed('0')).toBe(0);
    expect(parseRunSeed('42')).toBe(42);
    expect(parseRunSeed('512345678')).toBe(512345678);
    expect(parseRunSeed('#512345678')).toBe(512345678);
    expect(parseRunSeed('  #98765  ')).toBe(98765);
  });

  it('deterministically hashes non-numeric seed strings to uint32', () => {
    const a1 = parseRunSeed('heliopolis');
    const a2 = parseRunSeed('heliopolis');
    const b = parseRunSeed('tuzbair');

    expect(a1).toBeTypeOf('number');
    expect(a1).toBe(a2);
    expect(a1).not.toBe(b);
    expect(Number.isInteger(a1)).toBe(true);
    expect((a1 ?? -1) >= 0 && (a1 ?? 0) <= 0xffffffff).toBe(true);
  });

  it('generates identical sector maps for identical custom seeds via resetRun', () => {
    const seed = parseRunSeed('123456789');
    useGameStore.getState().resetRun(seed);
    const firstState = useGameStore.getState();

    expect(firstState.seed).toBe(123456789);
    expect(firstState.sectorMap.seed).toBe(123456789);
    const firstNodeTypes = firstState.sectorMap.nodes.map((n) => `${n.id}:${n.type}`);

    // Switch to a different seed, then back to the original custom seed
    useGameStore.getState().resetRun(parseRunSeed('987654321'));
    expect(useGameStore.getState().seed).toBe(987654321);

    useGameStore.getState().resetRun(seed);
    const replayState = useGameStore.getState();
    expect(replayState.seed).toBe(123456789);
    expect(replayState.sectorMap.nodes.map((n) => `${n.id}:${n.type}`)).toEqual(
      firstNodeTypes,
    );
  });

  it('supports seed 0 without falling back to random', () => {
    useGameStore.getState().resetRun(parseRunSeed('0'));
    expect(useGameStore.getState().seed).toBe(0);
    expect(useGameStore.getState().sectorMap.seed).toBe(0);
  });

  it('falls back to a random 9-digit seed when given undefined (blank input)', () => {
    useGameStore.getState().resetRun(parseRunSeed(''));
    const { seed, sectorMap } = useGameStore.getState();
    expect(seed).toBeGreaterThanOrEqual(100_000_000);
    expect(seed).toBeLessThan(1_000_000_000);
    expect(sectorMap.seed).toBe(seed);
  });
});
