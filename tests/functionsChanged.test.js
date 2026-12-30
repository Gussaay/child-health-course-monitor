// Which Cloud Functions a deploy sends (scripts/functions-changed.cjs).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { filesOf, fingerprints, readRecord, changed } = require('../scripts/functions-changed.cjs');

let root;
const write = (name, text) => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
};
// A fresh process state each time: index.js is really loaded.
const now = () => {
    Object.keys(require.cache).filter((k) => k.startsWith(root)).forEach((k) => delete require.cache[k]);
    return fingerprints(root);
};

beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fnchanged-')));
    write('firebase.json', '{"functions":[{"runtime":"nodejs22"}]}');
    write('functions/package.json', '{}');
    write('functions/package-lock.json', '{}');
    write('functions/shared.js', 'module.exports = 1;');
    write('functions/text.js', 'const p = require("path").join(__dirname, "texts"); module.exports = p;');
    write('functions/texts/a.json', '{}');
    write('functions/a.js', 'require("./shared"); exports.a = { __endpoint: { cpu: 1 } };');
    write('functions/b.js', 'require("./text"); exports.b = { __endpoint: { cpu: 1 } };');
    write('functions/index.js', 'const help = require("./shared");\nexports.own = { __endpoint: {} };\nexports.a = require("./a").a;\nexports.b = require("./b").b;');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('which functions changed', () => {
    it('sends everything when there is no record, and nothing when nothing changed', () => {
        const first = now();
        expect(changed(first, readRecord(path.join(root, 'none.json')))).toEqual(['own', 'a', 'b']);
        expect(changed(now(), first)).toEqual([]);
    });

    it.each([
        ['its own file', 'functions/a.js', 'require("./shared"); exports.a = { __endpoint: { cpu: 1 }, x: 1 };', ['a']],
        ['a file it requires', 'functions/shared.js', 'module.exports = 2;', ['own', 'a']],
        ['a data file it reads', 'functions/texts/a.json', '{"new":1}', ['b']],
        ['the installed packages', 'functions/package-lock.json', '{"v":2}', ['own', 'a', 'b']],
        ['the deploy stamp (never)', 'functions/deploy-stamp.txt', 'again', []],
    ])('sends only the functions affected by %s', (_, file, text, expected) => {
        const before = now();
        write(file, text);
        expect(changed(now(), before)).toEqual(expected);
    });

    it('tries a function that never deployed again', () => {
        const all = now();
        const { b: _failed, ...record } = all;
        expect(changed(all, record)).toEqual(['b']);
    });

    it('finds every local file of a real function', () => {
        const dir = path.resolve(__dirname, '../functions');
        const names = filesOf(path.join(dir, 'homeCopy.js')).map((f) => path.relative(dir, f));
        expect(names).toEqual(expect.arrayContaining(['homeCopy.js', 'homeCopyCore.js', 'usageTally.js']));
    });
});
