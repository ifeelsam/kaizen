import { describe, expect, it } from 'vitest';
import type { Permission } from '../health/types';
import { runInBackground, type BackgroundJobs } from './run';

function jobs(over: Partial<BackgroundJobs> = {}) {
  const calls: string[] = [];
  const j: BackgroundJobs = {
    onboarded: async () => true,
    granted: async () => ['read:steps', 'read:background'] as Permission[],
    health: async () => void calls.push('health'),
    server: async () => void calls.push('server'),
    reminders: async () => void calls.push('reminders'),
    ...over,
  };
  return { j, calls };
}
const boom = async () => {
  throw new Error('boom');
};

describe('a run with the app closed', () => {
  it('reads health first, so what it finds goes to the server in the same run, then fixes the reminders', async () => {
    const { j, calls } = jobs();
    expect(await runInBackground(j)).toBe(true);
    expect(calls).toEqual(['health', 'server', 'reminders']);
  });

  it('leaves health alone when background reading was not allowed, and still syncs the server', async () => {
    const { j, calls } = jobs({ granted: async () => ['read:steps'] });
    expect(await runInBackground(j)).toBe(true);
    expect(calls).toEqual(['server', 'reminders']);
  });

  it('does nothing before setup is finished', async () => {
    const { j, calls } = jobs({ onboarded: async () => false });
    expect(await runInBackground(j)).toBe(true);
    expect(calls).toEqual([]);
  });

  it('one failing part does not stop the others, and the run is reported as failed', async () => {
    const a = jobs({ granted: boom });
    expect(await runInBackground(a.j)).toBe(false);
    expect(a.calls).toEqual(['server', 'reminders']);
    const b = jobs({ health: boom });
    expect(await runInBackground(b.j)).toBe(false);
    expect(b.calls).toEqual(['server', 'reminders']);
    const c = jobs({ server: boom });
    expect(await runInBackground(c.j)).toBe(false);
    expect(c.calls).toEqual(['health', 'reminders']);
  });
});
