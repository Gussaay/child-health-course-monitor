// Read-only: which records point at files in uploads/, by collection (counts only).
const admin = require('firebase-admin');
admin.initializeApp({ credential: admin.credential.cert(require(process.env.KEY_FILE)) });
const db = admin.firestore();
const RX = /uploads%2F[^?"]+/g;
(async () => {
  const cols = (await db.listCollections()).map((c) => c.id);
  const skip = new Set(['observations', 'cases', 'usageMonthly', 'skillMentorship', 'healthFacilities', 'facilitySnapshots', '_dashboardCopies', 'participantTests', 'onlineProgress', 'guidelineUsage', 'userUsageStats', 'aiLog', 'aiBookChunks']);
  let refs = new Set(); const per = {};
  for (const c of cols) {
    if (skip.has(c)) continue;
    const n = (await db.collection(c).count().get()).data().count;
    if (n > 3000) { console.log(`skipped ${c} (${n} records)`); continue; }
    const s = await db.collection(c).get();
    let k = 0;
    s.docs.forEach((d) => { const m = JSON.stringify(d.data()).match(RX); if (m) { k += m.length; m.forEach((x) => refs.add(decodeURIComponent(x))); } });
    if (k) per[c] = k;
  }
  console.log('links to uploads/ by collection:', JSON.stringify(per));
  console.log('distinct files linked:', refs.size);
  require('fs').writeFileSync('/tmp/linked.txt', [...refs].join('\n'));
})().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
