type Rand = (n: number) => Uint8Array;

const defaultRand: Rand = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/**
 * UUIDv7 generator: 48-bit ms timestamp, then a 12-bit counter, then random bits.
 * Ids from one generator always increase, even if the clock repeats or goes backwards.
 * The app passes a rand backed by expo-crypto; tests use the Node default.
 */
export function createUuidv7(rand: Rand = defaultRand) {
  let lastMs = -1;
  let counter = 0;
  return (nowMs: number): string => {
    if (nowMs > lastMs) {
      lastMs = nowMs;
      counter = 0;
    } else if (++counter > 0xfff) {
      lastMs += 1;
      counter = 0;
    }
    const b = new Uint8Array(16);
    b.set(rand(16));
    const ms = lastMs;
    b[0] = Math.floor(ms / 2 ** 40) & 0xff;
    b[1] = Math.floor(ms / 2 ** 32) & 0xff;
    b[2] = Math.floor(ms / 2 ** 24) & 0xff;
    b[3] = Math.floor(ms / 2 ** 16) & 0xff;
    b[4] = Math.floor(ms / 2 ** 8) & 0xff;
    b[5] = ms & 0xff;
    b[6] = 0x70 | (counter >> 8);
    b[7] = counter & 0xff;
    b[8] = (b[8]! & 0x3f) | 0x80;
    const h = hex(b);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
}
