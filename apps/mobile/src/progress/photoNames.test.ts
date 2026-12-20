import { describe, expect, it } from 'vitest';
import { listPhotos, photoName } from './photoNames';

describe('progress photo names', () => {
  it('keeps when it was taken and the kind of picture', () => {
    expect(photoName(1760000000000, 'ab12', 'IMG_0042.JPG')).toBe('1760000000000-ab12.jpg');
    expect(photoName(5, 'x', 'me.holiday.png')).toBe('5-x.png');
  });

  it('calls an unknown or missing extension jpg', () => {
    expect(photoName(5, 'x', 'photo')).toBe('5-x.jpg');
    expect(photoName(5, 'x', 'evil.sh')).toBe('5-x.jpg');
  });

  it('lists newest first and ignores files that are not ours', () => {
    expect(listPhotos(['100-a.jpg', 'notes.txt', '300-b.webp', '.DS_Store', '200-c.heic'])).toEqual([
      { name: '300-b.webp', takenAt: 300 },
      { name: '200-c.heic', takenAt: 200 },
      { name: '100-a.jpg', takenAt: 100 },
    ]);
  });
});
