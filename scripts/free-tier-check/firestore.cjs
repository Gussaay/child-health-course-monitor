// Read-only, second pass: for the five users who read the most this month,
// which pages and lists the reads came from (no emails or names printed).
const admin = require('firebase-admin');
admin.initializeApp({ credential: admin.credential.cert(require(process.env.KEY_FILE)) });
const db = admin.firestore();
const top = (o, n = 6) => Object.entries(o || {}).sort((a, b) => b[1].r - a[1].r).slice(0, n).map(([k, v]) => `${k} ${v.r}`).join(', ');
(async () => {
  const snap = await db.collection('usageMonthly').where('month', '==', '2026-12').get();
  const docs = snap.docs.map((d) => d.data()).sort((a, b) => (b.reads || 0) - (a.reads || 0)).slice(0, 6);
  docs.forEach((x, i) => {
    console.log(`\n#${i + 1} ${x.reads} reads`);
    console.log('  pages:', top(x.byView)); console.log('  lists:', top(x.byCollection)); console.log('  source:', top(x.bySource));
  });
  for (const c of ['skillMentorship', 'healthFacilities', 'facilitySubmissions', 'observations', 'participants', 'imnciVisitReports', 'eencVisitReports']) {
    const all = (await db.collection(c).count().get()).data().count;
    const stamped = (await db.collection(c).where('lastUpdatedAt', '>', admin.firestore.Timestamp.fromMillis(0)).count().get()).data().count;
    console.log(`${c}: ${all} records, ${stamped} with lastUpdatedAt`);
  }
})().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
