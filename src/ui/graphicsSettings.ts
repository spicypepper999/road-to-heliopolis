import { useSyncExternalStore } from 'react';

export type GraphicsMode = 'standard' | 'performance';

const STORAGE_KEY = 'rth_graphics_mode_v1';
const listeners = new Set<() => void>();

function readStoredMode(): GraphicsMode {
  if (typeof window === 'undefined' || !window.localStorage) {
    return 'standard';
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'performance' || raw === 'standard') {
      return raw;
    }
  } catch {
    // ignore storage access issues
  }
  return 'standard';
}

let currentMode: GraphicsMode = readStoredMode();

function applyDocumentClass(mode: GraphicsMode): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement.classList.toggle('perf-low', mode === 'performance');
}

applyDocumentClass(currentMode);

export function getGraphicsMode(): GraphicsMode {
  return currentMode;
}

export function setGraphicsMode(mode: GraphicsMode): void {
  if (currentMode === mode) {
    return;
  }
  currentMode = mode;
  applyDocumentClass(mode);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // ignore storage access issues
    }
  }
  for (const listener of listeners) {
    listener();
  }
}

export function toggleGraphicsMode(): GraphicsMode {
  const next: GraphicsMode =
    currentMode === 'standard' ? 'performance' : 'standard';
  setGraphicsMode(next);
  return next;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useGraphicsMode(): GraphicsMode {
  return useSyncExternalStore(subscribe, getGraphicsMode, () => 'standard');
}
