// scripts/push-update.js
const admin = require('firebase-admin');
const fs = require('fs');

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });

const db = admin.firestore();
const BUCKET = 'imnci-courses-monitor.firebasestorage.app';
const bucket = admin.storage().bucket(BUCKET);

// Newest releases whose APKs stay in Storage (plus the one users are told to
// download). Each release adds about 80 MB per app (three apps), and the
// Storage no-cost quota is 5 GB for everything, uploads included.
const KEEP_VERSIONS = 5;
const APK_PREFIXES = ['National_Child_Health_Program_APP', 'RH_Program_APP', 'EmONC_APP', 'CH_Sudan_APP'];

const apkPathFor = (versionString) =>
  `apks/National_Child_Health_Program_APP_v${versionString}.apk`;

const apkUrlFor = (versionString) =>
  `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(
    apkPathFor(versionString)
  )}?alt=media`;

async function pushUpdate() {
  const config = JSON.parse(fs.readFileSync('./public/native-version.json', 'utf8'));

  const versionString = config.versionString;
  if (!versionString || versionString === 'Unknown') {
    // The old script fell back to "Unknown" and then happily wrote a history
    // record pointing at an APK named ..._vUnknown.apk, which does not exist.
    throw new Error('versionString is missing from public/native-version.json');
  }

  const downloadUrl = apkUrlFor(versionString);

  const payload = {
    latestNativeBuild: config.latestNativeBuild || 0,
    versionString,

    // The app reads `apkUrl` (useAppUpdate.jsx). The old payload only had
    // `downloadUrl`, so when the dashboard promoted a record to
    // meta/update_config the Download button had no link and did nothing.
    // Both names are written so old and new readers work.
    apkUrl: downloadUrl,
    downloadUrl,

    // Was hard-coded to false, which threw away the [force-update] decision
    // made in the workflow.
    mandatory: config.mandatory === true,

    message: config.message || `New version ${versionString} is available.`,
    releaseNotes: config.releaseNotes || `Automated deployment for v${versionString}`,
  };

  // Confirms the APK really is in Storage before recording it. Without this a
  // history record can point at a file the upload step failed to write.
  const [apkExists] = await bucket.file(apkPathFor(versionString)).exists();
  if (!apkExists) {
    throw new Error(`APK not found in Storage: ${apkPathFor(versionString)}`);
  }

  // ====================================================================
  // 1. HISTORY LOG
  // GitHub Actions still does NOT write meta/update_config. The release goes
  // live only when the Admin Dashboard promotes this record.
  // ====================================================================
  const historyRef = db.collection('update_history').doc(versionString);
  const existing = await historyRef.get();

  if (existing.exists) {
    await historyRef.set(payload, { merge: true }); // keep the original timestamp
    console.log(`⚠️ v${versionString} already existed. Fields updated.`);
  } else {
    await historyRef.set({
      ...payload,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
    console.log(`✅ v${versionString} recorded in the history log.`);
  }

  // ====================================================================
  // 2. CLEANUP
  // ====================================================================
  console.log('Running cleanup...');

  // The live release must never be deleted. The old script could delete the
  // APK that meta/update_config was still telling users to download, so the
  // Download button returned "file not found" for everyone.
  let liveVersion = null;
  try {
    const liveSnap = await db.collection('meta').doc('update_config').get();
    if (liveSnap.exists) {
      liveVersion = liveSnap.data().versionString || null;
    }
  } catch (e) {
    console.warn('Could not read meta/update_config, keeping everything:', e.message);
    return;
  }

  // Ordering by latestNativeBuild instead of timestamp. Records written before
  // the timestamp field existed were skipped entirely by orderBy('timestamp'),
  // so they were never counted and never cleaned up.
  const snapshot = await db.collection('update_history').get();
  const records = snapshot.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.latestNativeBuild || 0) - (a.latestNativeBuild || 0));

  // Older than the newest KEEP_VERSIONS goes, except the build just made and
  // the live release. Builds newer than the live one used to be kept as well,
  // but the live release is promoted by hand and had stayed at 36.8.0, so
  // every later build was kept: 342 APKs, about 12 GB, against a 5 GB quota.
  const toDelete = records.slice(KEEP_VERSIONS).filter((r) => {
    if (r.versionString === versionString) return false;      // the build just made
    if (liveVersion && r.versionString === liveVersion) return false; // the live release
    return true;
  });
  const kept = new Set(records.filter((r) => !toDelete.includes(r)).map((r) => r.versionString).concat([versionString, liveVersion].filter(Boolean)));

  if (!toDelete.length) {
    console.log(`Keeping all ${records.length} record(s).`);
  }

  console.log(`Deleting ${toDelete.length} old version(s).`);
  for (const record of toDelete) {
    // The RH (formerly EmONC) and CH Sudan apps. APKs of the same release go with them (deploy.yml).
    const paths = record.versionString
      ? [apkPathFor(record.versionString), `apks/RH_Program_APP_v${record.versionString}.apk`, `apks/EmONC_APP_v${record.versionString}.apk`, `apks/CH_Sudan_APP_v${record.versionString}.apk`]
      : [];
    for (const path of paths) {
      try {
        await bucket.file(path).delete();
        console.log(`✅ Deleted from Storage: ${path}`);
      } catch (err) {
        if (err.code === 404) console.log(`⚠️ Already gone: ${path}`);
        else console.error(`❌ Could not delete ${path}:`, err.message);
      }
    }
    await db.collection('update_history').doc(record.id).delete();
    console.log(`✅ Deleted history record: ${record.id}`);
  }
  // APKs no history record names any more (left by older cleanups or a
  // record deleted by hand). Only files in apks/ named like a release APK of
  // one of the apps, and only versions not kept above.
  const [files] = await bucket.getFiles({ prefix: 'apks/' });
  const apkName = new RegExp(`^apks/(${APK_PREFIXES.join('|')})_v(\\d+\\.\\d+\\.\\d+)\\.apk$`);
  for (const file of files) {
    const m = apkName.exec(file.name);
    if (!m || kept.has(m[2])) continue;
    try {
      await file.delete();
      console.log(`✅ Deleted unlisted APK: ${file.name}`);
    } catch (err) {
      if (err.code !== 404) console.error(`❌ Could not delete ${file.name}:`, err.message);
    }
  }
  console.log('Cleanup complete.');
}

pushUpdate()
  .then(() => process.exit(0))
  .catch((error) => {
    // The old version caught everything and could exit 0 on a real failure,
    // so a broken release looked like a green build.
    console.error('Pipeline error:', error);
    process.exit(1);
  });
