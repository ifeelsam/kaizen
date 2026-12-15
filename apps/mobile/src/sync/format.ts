/** "just now", "5 min ago", "3 h ago", "2 d ago": how long ago a sync finished. */
export function agoText(at: number | null, now: number): string {
  if (at === null) return 'not yet';
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.floor(h / 24)} d ago`;
}

/** The host of a server address, for showing: "fit.example.com" rather than "https://fit.example.com". */
export const hostOf = (url: string) => url.replace(/^https?:\/\//, '');
