// Which uploads are shrunk, and to what size (src/utils/shrinkUploadPhoto.js).
import { describe, it, expect } from 'vitest';
import { shouldShrink, targetSize, shrinkUploadPhoto, SHRINK_FROM_BYTES } from '../src/utils/shrinkUploadPhoto.js';

const f = (type, size, name = 'x') => ({ type, size, name });

describe('shrink upload photo', () => {
    it('shrinks only JPEG photos over the threshold', () => {
        expect(shouldShrink(f('image/jpeg', 3_000_000))).toBe(true);
        expect(shouldShrink(f('', 3_000_000, 'IMG_1.JPG'))).toBe(true);
        expect(shouldShrink(f('image/jpeg', SHRINK_FROM_BYTES))).toBe(false);
        expect(shouldShrink(f('image/png', 3_000_000))).toBe(false);
        expect(shouldShrink(f('application/pdf', 9_000_000))).toBe(false);
        expect(shouldShrink(null)).toBe(false);
    });

    it('keeps the shape, caps the longer side, never enlarges', () => {
        expect(targetSize(4000, 3000)).toEqual({ width: 2000, height: 1500 });
        expect(targetSize(3000, 4000)).toEqual({ width: 1500, height: 2000 });
        expect(targetSize(1200, 900)).toEqual({ width: 1200, height: 900 });
    });

    it('hands back the original where it cannot draw', async () => {
        const file = f('image/jpeg', 3_000_000);
        expect(await shrinkUploadPhoto(file)).toBe(file);
    });
});
