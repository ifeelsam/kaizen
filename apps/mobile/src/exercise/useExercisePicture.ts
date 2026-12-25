import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import type { Db } from '../db/types';
import { loadExerciseImages } from './db';
import { cacheName, imageUrl } from './images';

// Pictures stay on GitHub and are fetched the first time an exercise is shown, then kept on the phone, so a screen never
// waits on the network: it shows an icon until the picture is here, and the icon stays if there is no signal.

const folder = () => new Directory(Paths.document, 'exercise-images');
const inflight = new Map<string, Promise<string | null>>();
const failedAt = new Map<string, number>();
const RETRY_AFTER_MS = 60_000;
const paths = new Map<string, string[]>();

async function ensureCached(path: string): Promise<string | null> {
  const file = new File(folder(), cacheName(path));
  if (file.exists) return file.uri;
  const failed = failedAt.get(path);
  if (failed && Date.now() - failed < RETRY_AFTER_MS) return null;
  let job = inflight.get(path);
  if (!job) {
    job = (async () => {
      try {
        folder().create({ intermediates: true, idempotent: true });
        return (await File.downloadFileAsync(imageUrl(path), file)).uri;
      } catch {
        failedAt.set(path, Date.now());
        try {
          if (file.exists) file.delete(); // never leave half a picture behind
        } catch {
          /* nothing to clean up */
        }
        return null;
      } finally {
        inflight.delete(path);
      }
    })();
    inflight.set(path, job);
  }
  return job;
}

/** The local file for picture `index` of an exercise, fetched if it is not here yet. Null if it cannot be had. */
export async function cachedPicture(db: Db, exerciseId: string, index = 0): Promise<string | null> {
  let list = paths.get(exerciseId);
  if (!list) paths.set(exerciseId, (list = await loadExerciseImages(db, exerciseId)));
  const path = list[index] ?? list[0];
  return path ? ensureCached(path) : null;
}

/** The local file for picture `index` of an exercise, or null while it is on its way (or if it cannot be had). */
export function useExercisePicture(db: Db, exerciseId: string | null | undefined, index = 0): string | null {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUri(null);
    if (!exerciseId) return;
    void (async () => {
      const local = await cachedPicture(db, exerciseId, index);
      if (live && local) setUri(local);
    })();
    return () => {
      live = false;
    };
  }, [db, exerciseId, index]);
  return uri;
}
