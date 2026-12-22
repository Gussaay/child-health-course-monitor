// Read-only: do the replaced photos still open through their saved links?
const admin = require('firebase-admin');
admin.initializeApp({ credential: admin.credential.cert(require(process.env.KEY_FILE)) });
const B = 'imnci-courses-monitor.firebasestorage.app';
const bucket = admin.storage().bucket(B);
(async () => {
  const [files] = await bucket.getFiles({ prefix: 'uploads/' });
  const jpegs = files.filter((f) => /^image\/jpe?g$/i.test(f.metadata.contentType || ''));
  const sample = jpegs.sort(() => Math.random() - 0.5).slice(0, 60);
  let ok = 0, bad = 0, noToken = 0;
  for (const f of sample) {
    const tok = ((f.metadata.metadata || {}).firebaseStorageDownloadTokens || '').split(',')[0];
    if (!tok) { noToken += 1; continue; }
    const url = `https://firebasestorage.googleapis.com/v0/b/${B}/o/${encodeURIComponent(f.name)}?alt=media&token=${tok}`;
    const r = await fetch(url);
    const buf = Buffer.from(await r.arrayBuffer());
    if (r.ok && buf[0] === 0xff && buf[1] === 0xd8) ok += 1; else bad += 1;
  }
  const big = jpegs.filter((f) => Number(f.metadata.size) > 600 * 1024).length;
  console.log(`links checked: ${sample.length}; open as JPEG ${ok}; failed ${bad}; no link key ${noToken}`);
  console.log(`JPEG photos still over 600 KB: ${big}`);
})().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
