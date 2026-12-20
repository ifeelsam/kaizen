import { describe, expect, it } from 'vitest';
import { fmtWeight, lbToKg, kgToLb, toKg, weightLabel, weightStep, fmtLength, toCm } from './convert';

describe('conversion', () => {
  it('kg to lb and back', () => {
    expect(kgToLb(100)).toBeCloseTo(220.462, 3);
    expect(lbToKg(220.462)).toBeCloseTo(100, 2);
    expect(lbToKg(0)).toBe(0);
  });
});

describe('fmtWeight', () => {
  it('shows kg as stored, without trailing zeros', () => {
    expect(fmtWeight(35, 'metric')).toBe('35');
    expect(fmtWeight(32.5, 'metric')).toBe('32.5');
    expect(fmtWeight(61.234, 'metric')).toBe('61.23');
    expect(fmtWeight(0, 'metric')).toBe('0');
  });

  it('shows pounds to one decimal, without trailing zeros', () => {
    expect(fmtWeight(100, 'imperial')).toBe('220.5');
    expect(fmtWeight(0, 'imperial')).toBe('0');
  });

  it('a weight typed in pounds comes back as the same pounds: no 134.99 on a plate', () => {
    for (let lb = 2.5; lb <= 700; lb += 2.5) {
      expect(fmtWeight(toKg(lb, 'imperial'), 'imperial'), `${lb} lb`).toBe(String(lb));
    }
  });

  it('kg typed or stepped by 0.1 survives too', () => {
    for (let kg = 30; kg <= 300; kg = Number((kg + 0.1).toFixed(1))) {
      expect(fmtWeight(toKg(kg, 'metric'), 'metric')).toBe(String(kg));
    }
  });
});

describe('toKg', () => {
  it('leaves kg alone and converts pounds, to a tidy number of decimals', () => {
    expect(toKg(80.5, 'metric')).toBe(80.5);
    expect(toKg(135, 'imperial')).toBe(61.235);
  });
});

describe('weightLabel and weightStep', () => {
  it('names the unit and steps by 2.5 kg or 5 lb', () => {
    expect(weightLabel('metric')).toBe('kg');
    expect(weightLabel('imperial')).toBe('lb');
    expect(weightStep('metric')).toBe(2.5);
    expect(fmtWeight(weightStep('imperial'), 'imperial')).toBe('5');
  });
});

import { fmtVolume, fmtWeightFixed } from './convert';

describe('fmtWeightFixed and fmtVolume', () => {
  it('shows a trend weight or a weekly rate in the chosen unit, to the decimals asked', () => {
    expect(fmtWeightFixed(80.04, 'metric', 1)).toBe('80.0');
    expect(fmtWeightFixed(80, 'imperial', 1)).toBe('176.4');
    expect(fmtWeightFixed(0.5, 'imperial', 2)).toBe('1.10');
  });
  it('rounds a volume and adds thousands separators', () => {
    expect(fmtVolume(2640.4, 'metric')).toBe('2,640');
    expect(fmtVolume(1000, 'imperial')).toBe('2,205');
  });
});

describe('lengths', () => {
  it('stores centimetres and shows the inches typed', () => {
    expect(toCm(32, 'imperial')).toBe(81.28);
    expect(fmtLength(81.28, 'imperial')).toBe('32');
    expect(toCm(84.5, 'metric')).toBe(84.5);
    expect(fmtLength(84.5, 'metric')).toBe('84.5');
  });
});
