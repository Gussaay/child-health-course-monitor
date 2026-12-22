import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import {
    initializeTestEnvironment,
    assertFails,
    assertSucceeds,
} from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { ref, uploadBytes, getMetadata, deleteObject, listAll } from 'firebase/storage';
import fs from 'node:fs';

// Run with:  npm run test:rules   (starts the Firestore and Storage emulators)
//
// storage.rules reads the person's users/{uid} document from Firestore, so
// both emulators run together. Sign-up is open to anyone, so the point of
// these tests is that a brand-new account can no longer replace or delete
// shared course and library files, while staff still can.

let testEnv;

const PROFILES = {
    plainUser:      { role: 'user', roles: ['user'], permissions: {} },
    libraryEditor:  { role: 'user', roles: ['user'], permissions: { moduleEditAccess: { library: true } } },
    courseEditor:   { role: 'user', roles: ['user'], permissions: { canManageOnlineCourses: true } },
    facilitator:    { role: 'facilitator', roles: ['facilitator'], permissions: {} },
    federalManager: { role: 'federal_manager', roles: ['federal_manager'], permissions: {} },
};

const PDF = new Uint8Array([37, 80, 68, 70]);
const pdf = { contentType: 'application/pdf' };

beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
        projectId: 'imnci-courses-monitor-test',
        firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') },
        storage: { rules: fs.readFileSync('storage.rules', 'utf8') },
    });
});

afterAll(async () => {
    await testEnv?.cleanup();
});

beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.clearStorage();
    await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        for (const [uid, profile] of Object.entries(PROFILES)) {
            await setDoc(doc(db, 'users', uid), { email: `${uid}@example.org`, ...profile });
        }
        const st = context.storage();
        await uploadBytes(ref(st, 'online-courses/imnci/module1.pdf'), PDF, pdf);
        await uploadBytes(ref(st, 'library/files/guide.pdf'), PDF, pdf);
        await uploadBytes(ref(st, 'uploads/1700000000000_report.pdf'), PDF, pdf);
    });
});

const as = (uid) => testEnv.authenticatedContext(uid).storage();
const anonymous = () => testEnv.unauthenticatedContext().storage();

describe('online-courses/ — only staff or granted course editors change files', () => {
    it('lets a signed-in account read a course file', async () => {
        await assertSucceeds(getMetadata(ref(as('plainUser'), 'online-courses/imnci/module1.pdf')));
    });

    it('does NOT let an anonymous visitor read a course file', async () => {
        await assertFails(getMetadata(ref(anonymous(), 'online-courses/imnci/module1.pdf')));
    });

    it('does NOT let a brand-new account replace, add or delete course files', async () => {
        await assertFails(uploadBytes(ref(as('plainUser'), 'online-courses/imnci/module1.pdf'), PDF, pdf));
        await assertFails(uploadBytes(ref(as('plainUser'), 'online-courses/imnci/new.pdf'), PDF, pdf));
        await assertFails(deleteObject(ref(as('plainUser'), 'online-courses/imnci/module1.pdf')));
    });

    it('lets staff and granted course editors upload and delete', async () => {
        await assertSucceeds(uploadBytes(ref(as('federalManager'), 'online-courses/imnci/new.pdf'), PDF, pdf));
        await assertSucceeds(uploadBytes(ref(as('courseEditor'), 'online-courses/imnci/new2.pdf'), PDF, pdf));
        await assertSucceeds(deleteObject(ref(as('facilitator'), 'online-courses/imnci/module1.pdf')));
    });

    it('does NOT let anyone list the folder', async () => {
        await assertFails(listAll(ref(as('federalManager'), 'online-courses/imnci')));
    });
});

describe('library/ — public to read, only staff or library editors change files', () => {
    it('lets an anonymous visitor read a library file', async () => {
        await assertSucceeds(getMetadata(ref(anonymous(), 'library/files/guide.pdf')));
    });

    it('does NOT let a brand-new account replace or delete library files', async () => {
        await assertFails(uploadBytes(ref(as('plainUser'), 'library/files/guide.pdf'), PDF, pdf));
        await assertFails(deleteObject(ref(as('plainUser'), 'library/files/guide.pdf')));
    });

    it('lets staff and granted library editors upload and delete', async () => {
        await assertSucceeds(uploadBytes(ref(as('libraryEditor'), 'library/files/new.pdf'), PDF, pdf));
        await assertSucceeds(deleteObject(ref(as('federalManager'), 'library/files/guide.pdf')));
    });

    it('does NOT let an anonymous visitor list the library folder', async () => {
        await assertFails(listAll(ref(anonymous(), 'library/files')));
    });
});

describe('uploads/ — anyone signed in adds a file; only staff replace or delete', () => {
    it('keeps download links public', async () => {
        await assertSucceeds(getMetadata(ref(anonymous(), 'uploads/1700000000000_report.pdf')));
    });

    it('does NOT let anyone list the folder', async () => {
        await assertFails(listAll(ref(anonymous(), 'uploads')));
        await assertFails(listAll(ref(as('federalManager'), 'uploads')));
    });

    it('lets a signed-in account add a new file', async () => {
        await assertSucceeds(uploadBytes(ref(as('plainUser'), 'uploads/1800000000000_sig.pdf'), PDF, pdf));
    });

    it('does NOT let a brand-new account replace or delete an existing file', async () => {
        await assertFails(uploadBytes(ref(as('plainUser'), 'uploads/1700000000000_report.pdf'), PDF, pdf));
        await assertFails(deleteObject(ref(as('plainUser'), 'uploads/1700000000000_report.pdf')));
    });

    it('lets staff delete a file', async () => {
        await assertSucceeds(deleteObject(ref(as('facilitator'), 'uploads/1700000000000_report.pdf')));
    });
});
