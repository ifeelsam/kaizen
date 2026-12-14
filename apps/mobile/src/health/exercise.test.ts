import { describe, expect, it } from 'vitest';
import { exerciseLabel } from './exercise';

describe('exerciseLabel', () => {
  it('prefers the title the other app gave it', () => {
    expect(exerciseLabel('79', 'Evening walk')).toBe('Evening walk');
  });
  it('falls back to the type', () => {
    expect(exerciseLabel('79', null)).toBe('Walk');
    expect(exerciseLabel('56', '  ')).toBe('Run');
    expect(exerciseLabel('83', null)).toBe('Yoga');
  });
  it('says Workout for a type it does not know, or a kind that is not a number', () => {
    expect(exerciseLabel('999', null)).toBe('Workout');
    expect(exerciseLabel('walking', null)).toBe('Workout');
  });
});
