import { describe, expect, it } from 'vitest';
import { TAB_PATHS, resistance, swipeOutcome, tabIndex } from './swipeTabs';

describe('tabIndex', () => {
  it('knows the three tabs by their path', () => {
    expect(TAB_PATHS).toEqual(['/', '/train', '/progress']);
    expect(['/', '/train', '/progress'].map(tabIndex)).toEqual([0, 1, 2]);
  });
  it('is -1 for anything else, so the gesture stays off', () => {
    expect(tabIndex('/settings')).toBe(-1);
    expect(tabIndex('/workout')).toBe(-1);
  });
});

describe('swipeOutcome', () => {
  const W = 400;
  it('a swipe left goes to the next tab, a swipe right to the one before', () => {
    expect(swipeOutcome({ index: 0, dx: -200, vx: 0, width: W })).toBe(1);
    expect(swipeOutcome({ index: 2, dx: 200, vx: 0, width: W })).toBe(1);
    expect(swipeOutcome({ index: 1, dx: -200, vx: 0, width: W })).toBe(2);
    expect(swipeOutcome({ index: 1, dx: 200, vx: 0, width: W })).toBe(0);
  });
  it('stays put at the ends: no tab before Today, none after Progress', () => {
    expect(swipeOutcome({ index: 0, dx: 300, vx: 2000, width: W })).toBe(0);
    expect(swipeOutcome({ index: 2, dx: -300, vx: -2000, width: W })).toBe(2);
  });
  it('a short, slow drag springs back', () => {
    expect(swipeOutcome({ index: 1, dx: -60, vx: -100, width: W })).toBe(1);
    expect(swipeOutcome({ index: 1, dx: 60, vx: 100, width: W })).toBe(1);
  });
  it('a quick flick goes even when it is short', () => {
    expect(swipeOutcome({ index: 1, dx: -50, vx: -900, width: W })).toBe(2);
    expect(swipeOutcome({ index: 1, dx: 50, vx: 900, width: W })).toBe(0);
  });
  it('a flick that is the other way from the drag does not count', () => {
    expect(swipeOutcome({ index: 1, dx: -50, vx: 900, width: W })).toBe(1);
  });
  it('going far enough counts at the exact threshold and not a pixel before', () => {
    expect(swipeOutcome({ index: 1, dx: -W * 0.3, vx: 0, width: W })).toBe(2);
    expect(swipeOutcome({ index: 1, dx: -(W * 0.3 - 1), vx: 0, width: W })).toBe(1);
  });
  it('does nothing when it is not on a tab', () => {
    expect(swipeOutcome({ index: -1, dx: -300, vx: -2000, width: W })).toBe(-1);
  });
});

describe('resistance', () => {
  it('follows the finger fully where there is a tab, and a fraction where there is not', () => {
    expect(resistance({ index: 1, dx: -100 })).toBe(-100);
    expect(resistance({ index: 1, dx: 100 })).toBe(100);
    expect(resistance({ index: 0, dx: 100 })).toBe(25);
    expect(resistance({ index: 2, dx: -100 })).toBe(-25);
    expect(resistance({ index: 0, dx: -100 })).toBe(-100);
  });
});
