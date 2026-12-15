import { describe, expect, it } from 'vitest';
import { cacheName, imageUrl, parseImages } from './images';

describe('imageUrl', () => {
  it('joins the library address and the stored path', () => {
    expect(imageUrl('Wide-Grip_Lat_Pulldown/0.jpg', 'https://x.test/ex/')).toBe('https://x.test/ex/Wide-Grip_Lat_Pulldown/0.jpg');
    expect(imageUrl('A/0.jpg', 'https://x.test/ex')).toBe('https://x.test/ex/A/0.jpg');
  });
  it('escapes characters that are not safe in an address', () => {
    expect(imageUrl('Bench Press (Wide)/0.jpg', 'https://x.test/')).toBe('https://x.test/Bench%20Press%20(Wide)/0.jpg'.replace('(', '(').replace(')', ')'));
  });
  it('uses the real library by default', () => {
    expect(imageUrl('A/0.jpg')).toMatch(/^https:\/\/raw\.githubusercontent\.com\/.+\/A\/0\.jpg$/);
  });
});

describe('cacheName', () => {
  it('is one flat, filesystem-safe name per picture, and different pictures never share one', () => {
    expect(cacheName('Wide-Grip_Lat_Pulldown/0.jpg')).toBe('Wide-Grip_Lat_Pulldown__0.jpg');
    expect(cacheName('A/0.jpg')).not.toBe(cacheName('A/1.jpg'));
    expect(cacheName('A/0.jpg')).not.toBe(cacheName('B/0.jpg'));
    expect(cacheName('../../etc/passwd')).not.toContain('/');
    expect(cacheName('a b/c?.jpg')).toBe('a_b__c_.jpg');
  });
});

describe('parseImages', () => {
  it('reads the stored list and survives bad data', () => {
    expect(parseImages('["A/0.jpg","A/1.jpg"]')).toEqual(['A/0.jpg', 'A/1.jpg']);
    expect(parseImages('[]')).toEqual([]);
    expect(parseImages(null)).toEqual([]);
    expect(parseImages('not json')).toEqual([]);
    expect(parseImages('{"a":1}')).toEqual([]);
    expect(parseImages('["ok", 3, "", null]')).toEqual(['ok']);
  });
});
