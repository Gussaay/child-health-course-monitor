// CPAP pre-test for the Sick & Small Newborn Module 3 course (Qusay, 2026-12-02), written to the live app IN PLACE.
//  1. Exercise ssnb-m3-s2-cpap-pretest (exerciseDefinitions): the 15 questions of the Vayu bubble CPAP pre-test, new.
//  2. Lesson "CPAP: how it works and its parts" (module "Non-Invasive Ventilation" of the Module 3 course) is
//     patched, never replaced: the exercise block is added after its first paragraph. Lesson ids and learner
//     progress are kept.
// tag.txt names the run's tag, so --undo puts back exactly this run.
//   node cpap-pretest.cjs            dry run: shows what would change, writes nothing
//   node cpap-pretest.cjs --commit   writes it; every document touched is tagged
//   node cpap-pretest.cjs --undo     puts back what --commit changed
// KEY_FILE (or --key <file>) is the Firebase service-account JSON.
const path = require('path'), fs = require('fs');
const req = (m) => require(require.resolve(m, { paths: [process.cwd(), path.join(__dirname, '..', '..'), __dirname] }));
const admin = req('firebase-admin');
const TAG = fs.readFileSync(path.join(__dirname, 'tag.txt'), 'utf8').trim();
const PKG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'course-packages', 'ssnb-module-3-intensive-newborn-care.imnci.json'), 'utf8'));
const BATCH = 'ssnb-m3-2026-11-21', EX_ID = 'ssnb-m3-s2-cpap-pretest', MODULE = 'Non-Invasive Ventilation', LESSON = 'CPAP: how it works and its parts';
const a = process.argv.slice(2);
const keyPath = a.includes('--key') ? a[a.indexOf('--key') + 1] : process.env.KEY_FILE;
if (!keyPath || !fs.existsSync(keyPath)) { console.error('Pass --key <service-account.json> or set KEY_FILE'); process.exit(1); }
const COMMIT = a.includes('--commit'), UNDO = a.includes('--undo');
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(fs.readFileSync(keyPath, 'utf8'))) });
const db = admin.firestore(), now = () => admin.firestore.FieldValue.serverTimestamp(), DEL = admin.firestore.FieldValue.delete();
const norm = (s) => String(s || '').trim().toLowerCase();
const plain = (b) => String(b?.text || b?.title || b?.exerciseId || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

async function undo() {
  let n = 0;
  for (const col of ['exerciseDefinitions', 'onlineCourseItems']) {
    const s = await db.collection(col).where('pretestTag', '==', TAG).get();
    for (const d of s.docs) {
      const x = d.data();
      if (x.pretestCreated) { await d.ref.delete(); console.log(`  removed ${col}/${d.id}`); n++; continue; }
      const prev = JSON.parse(x.pretestPreviousJson || '{}');
      const back = Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, v === null ? DEL : v]));
      await d.ref.update({ ...back, pretestTag: DEL, pretestPreviousJson: DEL, lastUpdatedAt: now() });
      console.log(`  restored ${col}/${d.id} (${x.title || ''})`); n++;
    }
  }
  console.log(`Undo done: ${n} documents put back.`);
}

(async () => {
  if (UNDO) return undo();
  const plan = [], notes = [];
  const e = PKG.exercises.find((x) => x.id === EX_ID);
  if (!e) throw new Error(`${EX_ID} is not in the course file`);
  const exRef = db.collection('exerciseDefinitions').doc(EX_ID);
  const exDoc = await exRef.get();
  if (exDoc.exists && !exDoc.data().isDeleted) notes.push(`exercise ${EX_ID}: already in the app, left as it is.`);
  else plan.push({ ref: exRef, create: true, label: `NEW exercise ${EX_ID} "${e.title}" (${e.questions.length} questions, published, not a draft)`,
    set: { id: e.id, order: Number(e.order) || 0, title: e.title, titleAr: '', subCourse: e.subCourse || '', kind: 'quiz', formType: 'child',
      passMark: Number(e.passMark) || 80, estimatedMinutes: Number(e.estimatedMinutes) || 10, draft: e.draft === true, arabicOn: false, explain: '',
      learningPointsJson: '[]', narrativeJson: JSON.stringify(e.narrative || []), narrativeArJson: '[]', expectedJson: '{}',
      questionsJson: JSON.stringify(e.questions), isDeleted: false, importBatch: TAG },
    show: () => e.questions.map((q, i) => `       Q${i + 1} ${q.question}\n            answer: ${q.options[q.correct[0]]}`) });

  const cs = (await db.collection('onlineCourses').where('importBatch', '==', BATCH).get()).docs.filter((d) => !d.data().isDeleted);
  if (cs.length !== 1) notes.push(`Module 3 course (batch ${BATCH}): found ${cs.length}, expected 1. Nothing patched.`);
  else {
    const c = cs[0];
    const items = (await db.collection('onlineCourseItems').where('courseId', '==', c.id).get()).docs.filter((d) => !d.data().isDeleted);
    const mod = items.filter((d) => d.data().kind === 'module' && norm(d.data().title) === norm(MODULE));
    const hit = mod.length === 1 && items.filter((d) => d.data().kind === 'section' && d.data().moduleId === mod[0].id && norm(d.data().title) === norm(LESSON));
    if (!hit || hit.length !== 1) notes.push(`Lesson "${LESSON}" not found once in module "${MODULE}". Nothing patched.`);
    else {
      const L = hit[0], read = L.data().read || [];
      if (read.some((b) => b.type === 'exercise' && b.exerciseId === EX_ID)) notes.push('lesson: pre-test already there.');
      else {
        const file = PKG.modules.find((m) => norm(m.title) === norm(MODULE)).sections.find((s) => norm(s.title) === norm(LESSON));
        const block = file.read.find((b) => b.type === 'exercise' && b.exerciseId === EX_ID);
        // after the first paragraph (the definition); at the top if the lesson was edited and has none
        let i = read.findIndex((b) => b.type === 'paragraph' && /^Definition is a non-invasive method/.test(plain(b)));
        i = i < 0 ? -1 : i;
        const next = [...read.slice(0, i + 1), block, ...read.slice(i + 1)];
        plan.push({ ref: L.ref, label: `${c.data().title} (${c.id}), module "${MODULE}", lesson "${L.id}" "${LESSON}": ${read.length} blocks -> ${next.length}; pre-test placed ${i < 0 ? 'at the top (definition paragraph not found)' : 'after the definition paragraph'}`,
          set: { read: next }, prev: { read },
          show: () => next.slice(0, 4).map((b, k) => `       ${k + 1}. ${b.type.padEnd(9)} ${plain(b).slice(0, 110)}${b === block ? `   <- NEW: "${b.note}"` : ''}`) });
      }
    }
  }
  console.log(`Changes (${plan.length}):`);
  plan.forEach((p) => { console.log(`\n  ${p.label}`); (p.show?.() || []).forEach((l) => console.log(l)); });
  if (notes.length) console.log(`\nNot changed:\n  ${notes.join('\n  ')}`);
  if (!COMMIT) return console.log('\nDry run: nothing written.');
  for (const p of plan) {
    if (p.create) await p.ref.set({ ...p.set, pretestTag: TAG, pretestCreated: true, createdAt: now(), lastUpdatedAt: now(), lastUpdatedAtLocal: new Date().toISOString() });
    else await p.ref.update({ ...p.set, pretestTag: TAG, pretestPreviousJson: JSON.stringify(p.prev), lastUpdatedAt: now(), lastUpdatedAtLocal: new Date().toISOString() });
  }
  console.log(`\nWrote ${plan.length} documents (tag ${TAG}; undo puts them back).`);
})().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
