// A progress photo is just a file, and its name is all there is to know about it: when it was taken.

const TYPES = ['jpg', 'jpeg', 'png', 'webp', 'heic'];

export function photoName(takenAt: number, id: string, sourceName: string): string {
  const ext = sourceName.split('.').pop()!.toLowerCase();
  return `${takenAt}-${id}.${TYPES.includes(ext) ? ext : 'jpg'}`;
}

export function listPhotos(names: readonly string[]): { name: string; takenAt: number }[] {
  return names
    .flatMap((name) => {
      const m = name.match(/^(\d+)-[a-z0-9]+\.[a-z]+$/);
      return m ? [{ name, takenAt: Number(m[1]) }] : [];
    })
    .sort((a, b) => b.takenAt - a.takenAt);
}
