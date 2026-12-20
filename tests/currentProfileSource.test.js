// One source for the signed-in person's role and permissions.
// App.jsx resolves the profile (server read, retries, backup, role
// blueprint, "View as role") and shares it through hooks/useCurrentProfile.js.
// A screen that reads users/{own uid} itself can disagree with it, and shows
// the real role while a super user previews another one. This test fails if
// a screen starts doing that again.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Allowed: the resolver itself, and the problem report, which must record
// the account's real role.
const ALLOWED = new Set(['src/App.jsx', 'src/data.js']);

const walk = (dir) => readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : /\.(jsx?|tsx?)$/.test(name) ? [p] : [];
});

// getDoc / getDocFromServer / getDocCacheFirst / onSnapshot of
// doc(db, 'users', <someone>.uid) — the signed-in account's own document.
const OWN_PROFILE_READ = /(getDoc|getDocFromServer|getDocCacheFirst|getDocFromCache|onSnapshot)\(\s*doc\(\s*db\s*,\s*['"]users['"]\s*,\s*[\w.?]*\buid\s*\)/;
const OWN_REF = /doc\(\s*db\s*,\s*['"]users['"]\s*,\s*(auth\.currentUser|user|currentUser|authUser|firebaseUser)\??\.uid\s*\)/;

describe('the signed-in profile has one source', () => {
    it('no screen reads its own users/{uid} document', () => {
        const offenders = [];
        for (const file of walk('src')) {
            const rel = file.replace(/\\\\/g, '/');
            if (ALLOWED.has(rel)) continue;
            const src = readFileSync(file, 'utf8');
            src.split('\n').forEach((line, i) => {
                if (line.trim().startsWith('//')) return;
                if (OWN_PROFILE_READ.test(line)) offenders.push(`${rel}:${i + 1}`);
                // A ref to the own document that is then read (not only written).
                const m = line.match(new RegExp(`const (\\w+) = ${OWN_REF.source}`));
                if (m && new RegExp(`(getDoc\\w*|onSnapshot)\\(\\s*${m[1]}\\b`).test(src)) offenders.push(`${rel}:${i + 1}`);
            });
        }
        expect(offenders, 'Use useCurrentProfile() (src/hooks/useCurrentProfile.js) instead').toEqual([]);
    });
});
