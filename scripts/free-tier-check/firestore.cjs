// Read-only, third pass: approval queues and the release history.
const admin = require('firebase-admin');
admin.initializeApp({ credential: admin.credential.cert(require(process.env.KEY_FILE)) });
const db = admin.firestore();
(async () => {
  for (const c of ['facilitySubmissions', 'facilitatorSubmissions', 'coordinatorSubmissions', 'localityCoordinatorSubmissions', 'federalCoordinatorSubmissions']) {
    const p = (await db.collection(c).where('status', '==', 'pending').count().get()).data().count;
    console.log(`${c}: ${p} pending`);
  }
  const h = (await db.collection('update_history').count().get()).data().count;
  const live = (await db.collection('meta').doc('update_config').get()).data() || {};
  console.log(`update_history: ${h} records; live release ${live.versionString} (build ${live.latestNativeBuild})`);
})().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
