import { describe, expect, it } from 'vitest';
import { clampTo, parseNumber, stepValue } from './number';

describe('parseNumber', () => {
  it('reads plain, decimal and comma-decimal input', () => {
    expect(parseNumber('72')).toBe(72);
    expect(parseNumber('72.5')).toBe(72.5);
    expect(parseNumber('72,5')).toBe(72.5);
    expect(parseNumber('  80 ')).toBe(80);
  });
  it('returns null for empty or non-numeric text so the field can revert', () => {
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('.')).toBeNull();
    expect(parseNumber('1e999')).toBeNull();
  });
});

describe('clampTo', () => {
  it('keeps a value inside the range', () => {
    expect(clampTo(5, 10, 20)).toBe(10);
    expect(clampTo(25, 10, 20)).toBe(20);
    expect(clampTo(15, 10, 20)).toBe(15);
  });
});

describe('stepValue', () => {
  it('steps without float noise', () => {
    expect(stepValue(0.1, 1, 0.1, 0, 5, 1)).toBe(0.2);
    expect(stepValue(0.3, 1, 0.1, 0, 5, 1)).toBe(0.4);
    expect(stepValue(72.4, -1, 0.1, 30, 300, 1)).toBe(72.3);
  });
  it('stops at the limits', () => {
    expect(stepValue(300, 1, 1, 30, 300, 0)).toBe(300);
    expect(stepValue(30, -1, 1, 30, 300, 0)).toBe(30);
  });
});
