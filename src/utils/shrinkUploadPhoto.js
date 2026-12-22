// Camera photos are made smaller before they are uploaded.
//
// Phone photos (visit reports, team pictures, certificates...) arrived at full
// camera size, 3 to 13 MB each: 1,670 JPEG photos filled 4.9 GB of the 5 GB
// Storage no-cost quota by December 2026. A photo whose longer side is cut to
// 2000 px at JPEG quality 0.85 is about 0.3 to 0.6 MB and still shows a
// register page or a poster clearly, full screen on a phone or printed on A4.
//
// Only JPEG photos over SHRINK_FROM_BYTES are touched. PNGs (logos,
// signatures, screenshots with transparency), PDFs and documents go up as they
// are, and so does anything the browser cannot draw or that would not get
// smaller.

export const SHRINK_FROM_BYTES = 600 * 1024;
export const MAX_SIDE = 2000;
export const QUALITY = 0.85;

/** Whether a file is a camera photo worth shrinking. */
export function shouldShrink(file) {
    if (!file || !(file.size > SHRINK_FROM_BYTES)) return false;
    const type = String(file.type || '').toLowerCase();
    if (type === 'image/jpeg' || type === 'image/jpg') return true;
    return !type && /\.jpe?g$/i.test(String(file.name || ''));
}

/** The drawn size: the longer side at most MAX_SIDE, never made larger. */
export function targetSize(width, height, maxSide = MAX_SIDE) {
    const scale = Math.min(1, maxSide / Math.max(width, height));
    return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** The photo, smaller; the original file whenever that cannot be done or would not help. */
export async function shrinkUploadPhoto(file) {
    if (!shouldShrink(file) || typeof document === 'undefined' || typeof createImageBitmap !== 'function') return file;
    try {
        // imageOrientation keeps portrait photos upright.
        const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        const { width, height } = targetSize(bitmap.width, bitmap.height);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(bitmap, 0, 0, width, height);
        bitmap.close?.();
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
        if (!blob || blob.size >= file.size) return file;
        return new File([blob], String(file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg', lastModified: file.lastModified });
    } catch {
        return file;
    }
}
