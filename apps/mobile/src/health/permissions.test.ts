import { describe, expect, it } from 'vitest';
import { FakeBridge } from './fakeBridge';
import { askPermissions } from './permissions';
import type { Permission } from './types';

/** A stand-in for "the app left and came back": call `comeBack()` to fire it. */
function returnSignal() {
  let fire: () => void = () => {};
  return { onReturn: (cb: () => void) => { fire = cb; return () => { fire = () => {}; }; }, comeBack: () => fire() };
}

describe('askPermissions', () => {
  it('returns what the permission request says when it comes back normally', async () => {
    const b = new FakeBridge();
    b.perms = [];
    const r = returnSignal();
    const got = await askPermissions(b, ['read:weight', 'write:weight'], { onReturn: r.onReturn, settleMs: 0 });
    expect(got.sort()).toEqual(['read:weight', 'write:weight']);
  });

  it('when the request never reports back, it checks what is granted once the app returns to the front', async () => {
    const b = new FakeBridge();
    b.perms = [];
    b.requestPermissions = () => new Promise<Permission[]>(() => {}); // the result is lost
    const r = returnSignal();
    const pending = askPermissions(b, ['read:steps'], { onReturn: r.onReturn, settleMs: 0 });
    b.perms = ['read:steps']; // the user allowed it on the system screen
    r.comeBack();
    expect(await pending).toEqual(['read:steps']);
  });

  it('reports only what is really granted, not what was asked for', async () => {
    const b = new FakeBridge();
    b.perms = [];
    b.requestPermissions = () => new Promise<Permission[]>(() => {});
    const r = returnSignal();
    const pending = askPermissions(b, ['read:steps', 'read:weight'], { onReturn: r.onReturn, settleMs: 0 });
    b.perms = ['read:weight']; // allowed one, refused the other
    r.comeBack();
    expect(await pending).toEqual(['read:weight']);
  });

  it('a request that throws still ends with the granted list instead of an error', async () => {
    const b = new FakeBridge();
    b.perms = ['read:steps'];
    b.requestPermissions = async () => {
      throw new Error('boom');
    };
    const got = await askPermissions(b, ['read:steps'], { onReturn: returnSignal().onReturn, settleMs: 0 });
    expect(got).toEqual(['read:steps']);
  });

  it('stops listening for the return once it has an answer', async () => {
    const b = new FakeBridge();
    b.perms = [];
    let removed = false;
    await askPermissions(b, ['read:steps'], { onReturn: () => () => { removed = true; }, settleMs: 0 });
    expect(removed).toBe(true);
  });
});
