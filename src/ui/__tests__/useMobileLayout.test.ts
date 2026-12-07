import { describe, expect, it } from 'vitest';
import {
  classifyCardSwipeGesture,
  classifyViewport,
} from '../useMobileLayout';

describe('useMobileLayout helpers', () => {
  it('classifies Samsung Galaxy S25 Ultra landscape as mobile landscape', () => {
    const info = classifyViewport(915, 412, true);
    expect(info.isMobile).toBe(true);
    expect(info.isCompactHeight).toBe(true);
    expect(info.isMobileLandscape).toBe(true);
    expect(info.isMobilePortrait).toBe(false);
    expect(info.isTouchDevice).toBe(true);
  });

  it('classifies Samsung Galaxy S25 Ultra portrait as mobile portrait', () => {
    const info = classifyViewport(412, 915, true);
    expect(info.isMobile).toBe(true);
    expect(info.isNarrowWidth).toBe(true);
    expect(info.isMobilePortrait).toBe(true);
    expect(info.isMobileLandscape).toBe(false);
  });

  it('keeps standard desktop and ultrawide monitors in desktop mode', () => {
    const desktop = classifyViewport(1920, 1080, false);
    expect(desktop.isMobile).toBe(false);
    expect(desktop.isCompactHeight).toBe(false);
    expect(desktop.isNarrowWidth).toBe(false);

    const ultrawide = classifyViewport(3440, 1440, false);
    expect(ultrawide.isMobile).toBe(false);
  });

  it('disambiguates upward card drags from horizontal hand swipes', () => {
    // Small jitter stays pending
    expect(classifyCardSwipeGesture(4, -5)).toBe('pending');
    // Upward swipe lifts card for battlefield targeting/activation
    expect(classifyCardSwipeGesture(6, -24)).toBe('drag');
    expect(classifyCardSwipeGesture(-10, -22)).toBe('drag');
    // Horizontal swipe scrolls the hand carousel
    expect(classifyCardSwipeGesture(28, -4)).toBe('scroll');
    expect(classifyCardSwipeGesture(-25, 6)).toBe('scroll');
    // Downward swipe does not accidentally trigger card play
    expect(classifyCardSwipeGesture(2, 24)).toBe('scroll');
  });
});
