import { describe, expect, it } from 'vitest';
import { ago, weight } from './format';

describe('weight', () => {
  it('shows kg or lb', () => {
    expect(weight(62.5, 'metric')).toBe('62.5 kg');
    expect(weight(60, 'imperial')).toBe('132.3 lb');
    expect(weight(1250, 'metric')).toBe('1,250 kg');
    expect(weight(0, 'metric')).toBe('0 kg');
  });
});

describe('ago', () => {
  it('reads naturally', () => {
    const now = 1_800_000_000_000;
    expect(ago(0, now)).toBe('never');
    expect(ago(now - 10_000, now)).toBe('just now');
    expect(ago(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(ago(now - 3 * 3600_000, now)).toBe('3 h ago');
    expect(ago(now - 50 * 3600_000, now)).toBe('2 d ago');
  });
});
