// Read-only. What the app itself counted this month and last (usageMonthly),
// and how many people used the phone app vs the website (userUsageStats).
// Prints totals only: no emails, no names.
const admin = require('firebase-admin');
admin.initializeApp({ credential: admin.credential.cert(require(process.env.KEY_FILE)) });
const db = admin.firestore();
const top = (o, n = 15) => Object.entries(o).sort((a, b) => b[1].r - a[1].r).slice(0, n)
  .map(([k, v]) => `  ${String(v.r).padStart(10)} r ${String(v.w).padStart(8)} w  ${k}`).join('\n');
const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : 0);
(async () => {
  for (const month of ['2026-12', '2026-11']) {
    const snap = await db.collection('usageMonthly').where('month', '==', month).get();
    const g = { byCollection: {}, byView: {}, bySource: {} }; let reads = 0, writes = 0, tw = 0; const per = [];
    snap.docs.forEach((d) => {
      const x = d.data(); reads += x.reads || 0; writes += x.writes || 0; tw += x.trackingWrites || 0; per.push(x.reads || 0);
      Object.keys(g).forEach((k) => Object.entries(x[k] || {}).forEach(([n, v]) => {
        const row = g[k][n] || (g[k][n] = { r: 0, w: 0 }); row.r += v.r || 0; row.w += v.w || 0; }));
    });
    per.sort((a, b) => b - a);
    console.log(`\n=== app-counted ${month}: ${snap.size} users, ${reads} reads, ${writes} writes (${tw} of them tracking)`);
    console.log(`top 10 users' reads: ${per.slice(0, 10).join(', ')}`);
    for (const k of Object.keys(g)) console.log(`-- ${k}\n${top(g[k])}`);
  }
  const s = await db.collection('userUsageStats').get();
  const dec1 = Date.UTC(2026, 11, 1), dec14 = Date.UTC(2026, 11, 14);
  let app = 0, app14 = 0, web = 0, web14 = 0; const ver = {};
  s.docs.forEach((d) => {
    const x = d.data(); const a = ms(x.lastAppAccess), w = ms(x.lastWebAccess);
    if (a >= dec1) { app++; ver[x.appVersion || '?'] = (ver[x.appVersion || '?'] || 0) + 1; }
    if (a >= dec14) app14++;
    if (w >= dec1) web++;
    if (w >= dec14) web14++;
  });
  console.log(`\n=== people: ${s.size} with usage stats; phone app used since Dec 1: ${app} (since Dec 14: ${app14}); website since Dec 1: ${web} (since Dec 14: ${web14})`);
  console.log('phone app versions (since Dec 1):', Object.entries(ver).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k}:${v}`).join('  '));
})().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
