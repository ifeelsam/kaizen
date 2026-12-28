import { describe, expect, it } from 'vitest';
import { checkServerUrl, isHomeNetworkAddress, usesPlainHttp, splitInvite } from './url';

const ok = (input: string) => {
  const r = checkServerUrl(input);
  if (!r.ok) throw new Error(`expected ok for ${input}: ${r.reason}`);
  return r.url;
};
const refused = (input: string) => {
  const r = checkServerUrl(input);
  if (r.ok) throw new Error(`expected refusal for ${input}, got ${r.url}`);
  return r.reason;
};

describe('checkServerUrl', () => {
  it('accepts https anywhere', () => {
    expect(ok('https://fit.example.com')).toBe('https://fit.example.com');
    expect(ok('  https://fit.example.com/  ')).toBe('https://fit.example.com');
    expect(ok('https://fit.example.com:8443/sub/')).toBe('https://fit.example.com:8443/sub');
  });

  it('accepts plain http only on this network, a private address or Tailscale', () => {
    for (const u of [
      'http://localhost:8080',
      'http://127.0.0.1:8080',
      'http://10.0.2.2:8080', // the Android emulator's name for the computer
      'http://192.168.1.20:8080',
      'http://172.16.0.5',
      'http://172.31.255.1',
      'http://100.64.0.1', // Tailscale's range starts here
      'http://100.127.255.255',
      'http://mynas:8080', // a bare name on the home network
      'http://nas.local',
      'http://pi.tail1234.ts.net',
      'http://[::1]:8080',
    ]) {
      expect(ok(u)).toBe(u);
    }
  });

  it('refuses plain http to the internet', () => {
    for (const u of ['http://fit.example.com', 'http://8.8.8.8', 'http://172.32.0.1', 'http://100.128.0.1', 'http://100.63.255.255', 'http://192.169.1.1', 'http://11.0.0.1']) {
      expect(refused(u)).toMatch(/https/i);
    }
  });

  it('adds a scheme when none is typed: http for home-network addresses, https otherwise', () => {
    expect(ok('192.168.1.20:8080')).toBe('http://192.168.1.20:8080');
    expect(ok('fit.example.com')).toBe('https://fit.example.com');
    expect(ok('localhost:8080')).toBe('http://localhost:8080');
  });

  it('refuses what is not an address', () => {
    expect(refused('')).toMatch(/address/i);
    expect(refused('   ')).toMatch(/address/i);
    expect(refused('ftp://fit.example.com')).toMatch(/http/i);
    expect(refused('https://')).toMatch(/address/i);
    expect(refused('not a url')).toMatch(/address/i);
  });

  it('drops anything after the address that is not part of a path', () => {
    expect(ok('https://fit.example.com/?a=1#x')).toBe('https://fit.example.com');
  });
});

describe('isHomeNetworkAddress', () => {
  it('is true for addresses Android asks permission for', () => {
    for (const u of ['http://192.168.1.20:8080', 'http://10.0.2.2:18080', 'http://172.16.0.5', 'http://nas.local', 'http://mynas:8080', 'http://100.64.0.1']) expect(isHomeNetworkAddress(u)).toBe(true);
  });
  it('is false for this phone itself and for the internet', () => {
    for (const u of ['http://localhost:8080', 'http://127.0.0.1:8080', 'http://[::1]:8080', 'https://fit.example.com', 'https://8.8.8.8', 'not a url']) expect(isHomeNetworkAddress(u)).toBe(false);
  });
});

describe('usesPlainHttp', () => {
  it('is true for an accepted http address and false for https, so the form knows when to warn', () => {
    const http = checkServerUrl('192.168.1.20:8080');
    const https = checkServerUrl('https://fit.example.com');
    expect(http.ok && usesPlainHttp(http.url)).toBe(true);
    expect(https.ok && usesPlainHttp(https.url)).toBe(false);
    expect(usesPlainHttp('HTTP://100.64.0.1')).toBe(true);
  });
  it('an http address on the internet never gets as far as a warning: it is refused', () => {
    expect(checkServerUrl('http://fit.example.com').ok).toBe(false);
  });
});

describe('splitInvite', () => {
  it('takes an invite link apart, with a port or a path', () => {
    expect(splitInvite(' https://fit.example.com/invite/abc-123?x=1 ')).toEqual({ address: 'https://fit.example.com', invite: 'abc-123' });
    expect(splitInvite('192.168.1.5:8420/kaizen/invite/t0k')).toEqual({ address: '192.168.1.5:8420/kaizen', invite: 't0k' });
  });
  it('finds the link inside the message it was sent in', () => {
    expect(splitInvite('Join me on Kaizen!\nhttps://fit.example.com/invite/abc_1-Z. See you there')).toEqual({ address: 'https://fit.example.com', invite: 'abc_1-Z' });
  });
  it('leaves a plain address alone', () => {
    expect(splitInvite('https://fit.example.com')).toBeNull();
    expect(splitInvite('https://fit.example.com/invite/')).toBeNull();
  });
});
