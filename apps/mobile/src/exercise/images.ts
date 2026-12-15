import { IMAGE_BASE_URL } from '@fitness/data';

/** Where an exercise picture lives: the library stores a path like "Wide-Grip_Lat_Pulldown/0.jpg". */
export const imageUrl = (path: string, base: string = IMAGE_BASE_URL) => (base.endsWith('/') ? base : `${base}/`) + path.split('/').map(encodeURIComponent).join('/');

/** A file name for a cached picture: one flat folder, so the path's slash becomes a double underscore. */
export const cacheName = (path: string) => path.replace(/\//g, '__').replace(/[^A-Za-z0-9._-]/g, '_');

/** The pictures of an exercise as stored in the catalog table (a JSON array of paths). Bad data gives none. */
export function parseImages(json: string | null | undefined): string[] {
  try {
    const v = JSON.parse(json ?? '[]');
    return Array.isArray(v) ? v.filter((p): p is string => typeof p === 'string' && p.length > 0) : [];
  } catch {
    return [];
  }
}
