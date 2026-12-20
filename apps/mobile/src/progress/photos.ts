import { Directory, File, Paths } from 'expo-file-system';
import { listPhotos, photoName } from './photoNames';

// Progress photos stay on this phone: not synced, not in the export. The folder listing is the whole record.
// ponytail: full-size copies. Android's own backup stops at 25 MB for the whole app, so shrink them (or keep this folder
// out of the backup) if people keep many.
const folder = () => new Directory(Paths.document, 'progress-photos');

export function progressPhotos(): { uri: string; takenAt: number }[] {
  const dir = folder();
  if (!dir.exists) return [];
  return listPhotos(dir.list().map((f) => f.name)).map((p) => ({ uri: new File(dir, p.name).uri, takenAt: p.takenAt }));
}

/** Copies a picked picture in. `takenAt` comes from the file when the picker knows it. */
export async function addPhoto(source: { uri: string; name: string; takenAt: number }): Promise<void> {
  folder().create({ idempotent: true, intermediates: true });
  await new File(source.uri).copy(new File(folder(), photoName(source.takenAt, Math.random().toString(36).slice(2, 8), source.name)));
}

export function deletePhoto(uri: string): void {
  new File(uri).delete();
}

export function deleteAllPhotos(): void {
  if (folder().exists) folder().delete();
}
