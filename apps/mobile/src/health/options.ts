import type { Permission } from './types';

/** What the Health Connect permission screens offer, in the order shown (onboarding and Settings share it). */
export const HEALTH_OPTIONS: { perm: Permission; label: string; hint: string }[] = [
  { perm: 'read:steps', label: 'Read steps', hint: 'Fills the steps ring on Today' },
  { perm: 'read:weight', label: 'Read weight', hint: 'Smart-scale readings join your trend' },
  { perm: 'read:exercise', label: 'Read workouts', hint: 'Walks and runs from other apps' },
  { perm: 'write:exercise', label: 'Save your workouts', hint: 'Strength sessions appear in Health Connect' },
  { perm: 'write:nutrition', label: 'Save your meals', hint: 'Calories and macros per meal' },
  { perm: 'write:weight', label: 'Save your weigh-ins', hint: 'Manual weigh-ins go to Health Connect' },
  { perm: 'read:background', label: 'Update with the app closed', hint: 'Steps and weight refresh in the background' },
  { perm: 'read:history', label: 'Import older history', hint: 'More than the last 30 days, on first sync' },
];
