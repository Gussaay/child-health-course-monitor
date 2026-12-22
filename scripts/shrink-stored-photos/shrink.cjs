// Shrinks the JPEG photos already in uploads/ the same way the app now shrinks
// new ones (src/utils/shrinkUploadPhoto.js): longer side 2000 px, JPEG 0.85.
//
// MODE=dry (default): downloads each photo, shrinks it in memory, reports the
// sizes. Writes nothing.
// MODE=commit: replaces each photo with its smaller version under the same
// name, keeping its custom metadata (the download token every saved link
// uses), so every report still opens its photos. Never run without the
// user's yes after a dry run.
// Prints counts only: file names stay out of the (public) log.
const admin = require('firebase-admin');
const sharp = require('sharp');
admin.initializeApp({ credential: admin.credential.cert(require(process.env.KEY_FILE)) });
const bucket = admin.storage().bucket('imnci-courses-monitor.firebasestorage.app');
const MODE = process.env.MODE || 'dry';
const FROM = 600 * 1024;
(async () => {
  const [files] = await bucket.getFiles({ prefix: 'uploads/' });
  const jpegs = files.filter((f) => /^image\/jpe?g$/i.test(f.metadata.contentType || '') && Number(f.metadata.size) > FROM);
  let before = 0, after = 0, done = 0, skipped = 0, failed = 0, written = 0, tokenLost = 0;
  const bands = {};
  for (const f of jpegs) {
    try {
      const [buf] = await f.download();
      const out = await sharp(buf).rotate().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85, mozjpeg: true }).toBuffer();
      if (out.length >= buf.length) { skipped += 1; continue; }
      before += buf.length; after += out.length; done += 1;
      const r = Math.round((out.length / buf.length) * 10) * 10; bands[r] = (bands[r] || 0) + 1;
      if (MODE === 'commit') {
        const token = (f.metadata.metadata || {}).firebaseStorageDownloadTokens || '';
        await f.save(out, { resumable: false, contentType: 'image/jpeg', metadata: { cacheControl: f.metadata.cacheControl, metadata: f.metadata.metadata || {} } });
        const [m] = await f.getMetadata();
        if (((m.metadata || {}).firebaseStorageDownloadTokens || '') !== token) tokenLost += 1;
        written += 1;
      }
    } catch (e) { failed += 1; }
  }
  const all = files.reduce((s, f) => s + Number(f.metadata.size || 0), 0);
  console.log(`MODE ${MODE}: ${files.length} files in uploads/, ${(all / 1e9).toFixed(2)} GB`);
  console.log(`JPEG photos over 600 KB: ${jpegs.length}; would shrink ${done}, left as they are ${skipped} (no gain), could not open ${failed}`);
  console.log(`those ${done} photos: ${(before / 1e9).toFixed(2)} GB -> ${(after / 1e9).toFixed(2)} GB`);
  console.log(`uploads/ would be about ${((all - before + after) / 1e9).toFixed(2)} GB`);
  console.log('new size as % of old (photos):', JSON.stringify(bands));
  if (MODE === 'commit') console.log(`replaced ${written}; link key changed on ${tokenLost}`);
})().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
