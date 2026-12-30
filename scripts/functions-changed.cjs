// Works out which Cloud Functions need deploying.
//
//   node scripts/functions-changed.cjs list <record.json>          names to deploy, one per line
//   node scripts/functions-changed.cjs mark <record.json> <name>...  records them as deployed
//
// The Firebase CLI compares the whole functions/ folder, so one changed line
// deployed all 35 functions. Here each function has its own fingerprint: the
// file that defines it, every local file that one requires, its settings, the
// installed packages and the runtime. The record holds the fingerprint of the
// last SUCCESSFUL deploy of each function, so one that failed is tried again
// by the next deploy whether or not its code changes.
//
// Not covered, because no file changes: a new value for a secret. Deploy
// everything for that (DEPLOY_ALL=true, see deploy.yml).
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const isFile = (p) => fs.existsSync(p) && fs.statSync(p).isFile();
const resolveLocal = (from, request) => {
    const base = path.resolve(path.dirname(from), request);
    return [base, `${base}.js`, `${base}.cjs`, `${base}.json`, path.join(base, 'index.js')].find(isFile);
};

/** The file and every local file it needs, found by reading its require("./...") calls. */
function filesOf(entry, skip = () => false) {
    const seen = new Set();
    const visit = (file) => {
        if (seen.has(file)) return;
        seen.add(file);
        if (!/\.c?js$/.test(file)) return;
        const text = fs.readFileSync(file, 'utf8');
        for (const [, request] of text.matchAll(/require\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/g)) {
            const found = resolveLocal(file, request);
            if (found && !skip(found)) visit(found);
        }
        // Data folders read at run time: path.join(__dirname, "folder").
        for (const [, name] of text.matchAll(/__dirname,\s*["']([^"']+)["']/g)) {
            const target = path.join(path.dirname(file), name);
            if (isFile(target)) seen.add(target);
            else if (fs.existsSync(target)) {
                for (const f of fs.readdirSync(target, { recursive: true })) {
                    if (isFile(path.join(target, f))) seen.add(path.join(target, f));
                }
            }
        }
    };
    visit(entry);
    return [...seen].sort();
}

function fingerprint(files, root, settings) {
    const hash = createHash('sha256');
    for (const file of files) {
        hash.update(`${path.relative(root, file)}\0`).update(fs.readFileSync(file)).update('\0');
    }
    return hash.update(JSON.stringify(settings)).digest('hex').slice(0, 24);
}

/** { functionName: fingerprint } for everything functions/index.js exports. */
function fingerprints(root) {
    const dir = path.join(root, 'functions');
    const index = path.join(dir, 'index.js');
    const all = require(index);
    const modules = Object.values(require.cache).filter((m) => m.filename.startsWith(dir + path.sep)
        && !m.filename.includes(`${path.sep}node_modules${path.sep}`) && m.filename !== index);
    const homeOf = (fn) => modules.find((m) => m.exports && Object.values(m.exports).includes(fn))?.filename;

    const names = Object.keys(all).filter((name) => all[name]?.__endpoint);
    const homes = new Set(names.map((name) => homeOf(all[name])).filter(Boolean));
    const common = [path.join(dir, 'package.json'), path.join(dir, 'package-lock.json')].filter(isFile);
    const runtime = JSON.parse(fs.readFileSync(path.join(root, 'firebase.json'), 'utf8')).functions;

    return Object.fromEntries(names.map((name) => {
        const home = homeOf(all[name]);
        // index.js requires every other function only to export it, so for the
        // functions written in index.js itself those files are left out.
        const files = home ? filesOf(home) : filesOf(index, (file) => homes.has(file));
        return [name, fingerprint([...files, ...common], root, { endpoint: all[name].__endpoint, runtime })];
    }));
}

function readRecord(file) {
    try {
        const record = JSON.parse(fs.readFileSync(file, 'utf8'));
        return record && typeof record === 'object' && !Array.isArray(record) ? record : {};
    } catch {
        return {}; // No record: everything counts as changed, which is always safe.
    }
}

const changed = (now, record) => Object.keys(now).filter((name) => record[name] !== now[name]);

module.exports = { filesOf, fingerprint, fingerprints, readRecord, changed };

if (require.main === module) {
    const [command, file, ...names] = process.argv.slice(2);
    // Reading a function's settings needs a project name; any will do, and the
    // same one everywhere keeps the fingerprints the same.
    process.env.GCLOUD_PROJECT = 'imnci-courses-monitor';
    const now = fingerprints(path.resolve(__dirname, '..'));
    if (command === 'list') {
        const list = process.env.DEPLOY_ALL === 'true' ? Object.keys(now) : changed(now, readRecord(file));
        fs.writeSync(1, list.map((name) => `FUNCTION ${name}\n`).join('') + `TOTAL ${Object.keys(now).length}\n`);
    } else if (command === 'mark') {
        const record = readRecord(file);
        // Forget functions that no longer exist.
        for (const name of Object.keys(record)) if (!now[name]) delete record[name];
        for (const name of names) if (now[name]) record[name] = now[name];
        fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
    } else {
        console.error('Use: list <record.json> | mark <record.json> <name>...');
        process.exit(2);
    }
}
