import { beforeEach, describe, expect, it } from 'vitest';
import {
  getGraphicsMode,
  setGraphicsMode,
  toggleGraphicsMode,
} from '../graphicsSettings';

describe('graphicsSettings', () => {
  beforeEach(() => {
    setGraphicsMode('standard');
  });

  it('defaults to standard and toggles cleanly between standard and performance', () => {
    expect(getGraphicsMode()).toBe('standard');
    expect(toggleGraphicsMode()).toBe('performance');
    expect(getGraphicsMode()).toBe('performance');
    expect(toggleGraphicsMode()).toBe('standard');
    expect(getGraphicsMode()).toBe('standard');
  });

  it('supports explicit setGraphicsMode idempotently', () => {
    setGraphicsMode('performance');
    expect(getGraphicsMode()).toBe('performance');
    setGraphicsMode('performance');
    expect(getGraphicsMode()).toBe('performance');
    setGraphicsMode('standard');
    expect(getGraphicsMode()).toBe('standard');
  });
});
