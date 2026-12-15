import { describe, expect, it } from 'vitest';
import { agoText, hostOf } from './format';

const now = 1_800_000_000_000;
const MIN = 60_000;

describe('agoText', () => {
  it('reads naturally at each scale', () => {
    expect(agoText(null, now)).toBe('not yet');
    expect(agoText(now - 20_000, now)).toBe('just now');
    expect(agoText(now - 59 * 1000, now)).toBe('just now');
    expect(agoText(now - 5 * MIN, now)).toBe('5 min ago');
    expect(agoText(now - 59 * MIN, now)).toBe('59 min ago');
    expect(agoText(now - 60 * MIN, now)).toBe('1 h ago');
    expect(agoText(now - 23 * 60 * MIN, now)).toBe('23 h ago');
    expect(agoText(now - 48 * 60 * MIN, now)).toBe('2 d ago');
  });
  it('treats a clock slightly behind the server as just now, not a negative time', () => {
    expect(agoText(now + 5 * MIN, now)).toBe('just now');
  });
});

describe('hostOf', () => {
  it('drops the scheme', () => {
    expect(hostOf('https://fit.example.com')).toBe('fit.example.com');
    expect(hostOf('http://192.168.1.5:8080')).toBe('192.168.1.5:8080');
  });
});
