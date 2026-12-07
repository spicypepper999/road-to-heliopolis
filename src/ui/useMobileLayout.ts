import { useEffect, useState } from 'react';

export interface MobileLayoutInfo {
  width: number;
  height: number;
  isTouchDevice: boolean;
  isCompactHeight: boolean;
  isNarrowWidth: boolean;
  isMobile: boolean;
  isMobileLandscape: boolean;
  isMobilePortrait: boolean;
}

export type CardSwipeGesture = 'pending' | 'drag' | 'scroll';

/**
 * Pure viewport classifier for responsive mobile/desktop layout switching.
 * Covers Samsung Galaxy S25 Ultra (~915x412 landscape / ~412x915 portrait)
 * as well as smaller/larger phones and tablets.
 */
export function classifyViewport(
  width: number,
  height: number,
  isTouchDevice: boolean,
): MobileLayoutInfo {
  const isCompactHeight = height <= 560;
  const isNarrowWidth = width < 768;
  const isMobile = isCompactHeight || isNarrowWidth;
  const isMobileLandscape = isCompactHeight && width > height;
  const isMobilePortrait = isNarrowWidth && height >= width;

  return {
    width,
    height,
    isTouchDevice,
    isCompactHeight,
    isNarrowWidth,
    isMobile,
    isMobileLandscape,
    isMobilePortrait,
  };
}

/**
 * Disambiguates a pointer drag starting on a hand card:
 * - Swiping mostly upward past `thresholdPx` lifts the card to play/target on the battlefield.
 * - Swiping mostly horizontally past `thresholdPx` lets the user scroll the hand smoothly.
 */
export function classifyCardSwipeGesture(
  dx: number,
  dy: number,
  thresholdPx = 14,
): CardSwipeGesture {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (Math.hypot(dx, dy) < thresholdPx) {
    return 'pending';
  }
  if (dy < -thresholdPx * 0.75 && absY >= absX * 0.85) {
    return 'drag';
  }
  return 'scroll';
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  if (typeof window.matchMedia === 'function') {
    if (window.matchMedia('(pointer: coarse)').matches) {
      return true;
    }
  }
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 0
  );
}

function readViewportLayout(): MobileLayoutInfo {
  if (typeof window === 'undefined') {
    return classifyViewport(1280, 800, false);
  }
  const width = window.visualViewport?.width ?? window.innerWidth;
  const height = window.visualViewport?.height ?? window.innerHeight;
  return classifyViewport(width, height, detectTouchDevice());
}

export function useMobileLayout(): MobileLayoutInfo {
  const [layout, setLayout] = useState<MobileLayoutInfo>(() =>
    readViewportLayout(),
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const update = () => {
      const next = readViewportLayout();
      setLayout((prev) =>
        prev.width === next.width &&
        prev.height === next.height &&
        prev.isTouchDevice === next.isTouchDevice
          ? prev
          : next,
      );
    };

    window.addEventListener('resize', update, { passive: true });
    window.addEventListener('orientationchange', update, { passive: true });
    const vv = window.visualViewport;
    vv?.addEventListener('resize', update);

    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      vv?.removeEventListener('resize', update);
    };
  }, []);

  return layout;
}
