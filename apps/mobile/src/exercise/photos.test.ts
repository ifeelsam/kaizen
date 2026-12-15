import { exercises } from '@fitness/data';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXERCISE_PHOTOS } from './photoSets';
import { PHOTO_FILES, photosFor, pictureCount } from './photos';

const dir = join(__dirname, '../../assets/exercises');
const referenced = Object.values(EXERCISE_PHOTOS).flat();

describe('exercise photos', () => {
  it('belong to exercises that are in the library', () => {
    const ids = new Set(exercises.map((e) => e.id));
    for (const id of Object.keys(EXERCISE_PHOTOS)) expect(ids.has(id), `${id} is not a library exercise id`).toBe(true);
  });

  it('every name an exercise lists is a bundled photo, and every bundled photo is used once', () => {
    for (const name of referenced) expect(name in PHOTO_FILES, `${name} is not in PHOTO_FILES`).toBe(true);
    for (const name of Object.keys(PHOTO_FILES)) expect(referenced.filter((n) => n === name), `${name} should be listed exactly once`).toHaveLength(1);
  });

  it('the files in assets/exercises are exactly the ones the app imports', () => {
    const onDisk = readdirSync(dir).filter((f) => f.endsWith('.jpg')).map((f) => f.replace(/\.jpg$/, '')).sort();
    expect(onDisk).toEqual(Object.keys(PHOTO_FILES).sort());
  });

  it('photosFor gives the main photo first, and nothing for an exercise without one', () => {
    const lat = photosFor('Wide-Grip_Lat_Pulldown');
    expect(lat).toHaveLength(4);
    expect(lat[0]).toBe(PHOTO_FILES['lat-pulldown']);
    expect(photosFor('Barbell_Shoulder_Press')).toEqual([]);
    expect(photosFor('nope')).toEqual([]);
    expect(photosFor(null)).toEqual([]);
    expect(photosFor(undefined)).toEqual([]);
  });

  it("uses the design's photos where there are some and the library's where there are not", () => {
    expect(pictureCount('Wide-Grip_Lat_Pulldown', ['a/0.jpg', 'a/1.jpg'])).toBe(4);
    expect(pictureCount('Barbell_Curl', ['Barbell_Curl/0.jpg', 'Barbell_Curl/1.jpg'])).toBe(2);
    expect(pictureCount('Burpees', [])).toBe(0);
    expect(pictureCount(null, [])).toBe(0);
  });
});
