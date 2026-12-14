import { describe, expect, it } from 'vitest';
import { cap, dayLabel, dowName, shortName, swapMessage } from './format';

describe('shortName', () => {
  it('keeps a trailing letter or number so A and B stay apart', () => {
    expect(shortName('Full body A')).toBe('Full A');
    expect(shortName('Lower 2')).toBe('Lower 2');
    expect(shortName('Upper B')).toBe('Upper B');
  });
  it('otherwise uses the first word', () => {
    expect(shortName('Push')).toBe('Push');
    expect(shortName('Full body')).toBe('Full');
    expect(shortName('Legs')).toBe('Legs');
  });
});

describe('dayLabel and dowName', () => {
  it('says TODAY for today and the weekday and date otherwise', () => {
    expect(dayLabel('2026-12-16', '2026-12-16')).toBe('TODAY');
    expect(dayLabel('2026-12-18', '2026-12-16')).toBe('FRI 18');
    expect(dayLabel('2027-01-01', '2026-12-16')).toBe('FRI 1');
  });
  it('names weekdays from the date', () => {
    expect(dowName('2026-12-14')).toBe('Mon');
    expect(dowName('2026-12-20')).toBe('Sun');
  });
});

describe('swapMessage', () => {
  const wed = '2026-12-16', fri = '2026-12-18';
  it('names both sessions after a swap', () => {
    expect(swapMessage({ date: wed, name: 'Full body B' }, { date: fri, name: 'Full body C' })).toBe('Full body B is now Fri, Full body C is Wed.');
  });
  it('says which day becomes the rest day', () => {
    expect(swapMessage({ date: wed, name: 'Full body B' }, { date: '2026-12-17', name: null })).toBe('Full body B moved to Thu. Wed is a rest day.');
    expect(swapMessage({ date: '2026-12-17', name: null }, { date: wed, name: 'Full body B' })).toBe('Full body B moved to Thu. Wed is a rest day.');
  });
});

describe('cap', () => {
  it('capitalises the first letter', () => expect(cap('middle back')).toBe('Middle back'));
});
