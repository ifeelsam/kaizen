export type UrlCheck = { ok: true; url: string } | { ok: false; reason: string };

const isPrivateV4 = (host: string): boolean | null => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null; // not an IPv4 address
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127) // Tailscale's 100.64.0.0/10
  );
};

/** Where plain http is acceptable: the traffic never leaves your own network or your Tailscale network. */
export function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1') return true;
  const v4 = isPrivateV4(h);
  if (v4 !== null) return v4;
  if (h.endsWith('.local') || h.endsWith('.ts.net')) return true;
  return !h.includes('.'); // a bare name like "mynas" only resolves on the home network
}

/** An address on the home network (not this phone itself). Android 17 asks permission before an app may reach these. */
export function isHomeNetworkAddress(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || /^127\./.test(h)) return false;
  return isLocalHost(h);
}

/** An invite link pasted as the server address: the server's part of it, and the code. */
export function splitInvite(typed: string): { address: string; invite: string } | null {
  const m = /^(.+?)\/invite\/([^/?#\s]+)/.exec(typed.trim());
  return m ? { address: m[1]!, invite: m[2]! } : null;
}

/** True for an address that sends everything unencrypted (only ever a home network or Tailscale address, see checkServerUrl). */
export const usesPlainHttp = (url: string) => /^http:\/\//i.test(url);

/** Added to "cannot reach the server" when the address is on the home network, where a refused permission looks the same as a server that is down. */
export const LOCAL_NETWORK_HINT = ' If your phone asked to allow nearby devices, choose Allow (Settings, Apps, Kaizen, Permissions).';

/**
 * Cleans up what was typed into "server address". Adds a scheme if there is none, and refuses plain http unless the
 * server is on this network or Tailscale, so a password is never sent across the internet unencrypted.
 */
export function checkServerUrl(input: string): UrlCheck {
  const typed = input.trim();
  if (!typed) return { ok: false, reason: 'Enter the address of your server.' };
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed);
  let candidate = typed;
  if (!hasScheme) {
    const host = typed.split(/[/:?#]/)[0] ?? '';
    candidate = `${isLocalHost(host) ? 'http' : 'https'}://${typed}`;
  }
  let u: URL;
  try {
    u = new URL(candidate);
  } catch {
    return { ok: false, reason: 'That does not look like an address.' };
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, reason: 'The address has to start with http or https.' };
  if (!u.hostname || /\s/.test(typed)) return { ok: false, reason: 'That does not look like an address.' };
  if (u.protocol === 'http:' && !isLocalHost(u.hostname)) {
    return { ok: false, reason: 'Use https for a server on the internet. Plain http is only allowed on your home network or Tailscale.' };
  }
  const path = u.pathname.replace(/\/+$/, '');
  return { ok: true, url: `${u.protocol}//${u.host}${path}` };
}
