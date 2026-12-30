import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
    initializeTestEnvironment,
    assertFails,
    assertSucceeds,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, writeBatch, Timestamp, addDoc, serverTimestamp, arrayUnion, arrayRemove } from 'firebase/firestore';
import fs from 'node:fs';

// Run with:  npm run test:rules   (starts the Firestore emulator around them)
//
// Two jobs here, and the second matters as much as the first:
//
//   1. Prove the privilege-escalation path on users/{uid} is closed.
//   2. Prove every PUBLIC path the app depends on still works. An earlier
//      ruleset written from scratch quietly denied participant registration,
//      public course reports, online exercises and the sub-course catalogue.
//      Those are the tests that would have caught it.

let testEnv;

// The roles this app actually defines (src/components/permissions.js).
// There is no 'manager' role — isManager() in the rules means super_user,
// federal_manager or states_manager.
const PROFILES = {
    plainUser:      { role: 'user', roles: ['user'], permissions: {} },
    facilitator:    { role: 'facilitator', roles: ['facilitator'], permissions: { canViewCourse: true } },
    statesManager:  { role: 'states_manager', roles: ['states_manager'], permissions: { canManageCourse: true } },
    federalManager: { role: 'federal_manager', roles: ['federal_manager'], permissions: { canManageCourse: true } },
    superUser:      { role: 'super_user', roles: ['super_user'], permissions: { canViewAdmin: true } },
};

beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
        projectId: 'imnci-courses-monitor-test',
        firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') },
    });
});

afterAll(async () => {
    await testEnv?.cleanup();
});

beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        for (const [uid, profile] of Object.entries(PROFILES)) {
            await setDoc(doc(db, 'users', uid), { email: `${uid}@example.org`, ...profile });
        }
        await setDoc(doc(db, 'courses', 'publicCourse'), { isPublic: true, course_type: 'IMNCI' });
        await setDoc(doc(db, 'courses', 'privateCourse'), { isPublic: false, course_type: 'IMNCI' });
        await setDoc(doc(db, 'participants', 'p1'), { courseId: 'publicCourse', name: 'Test', phone: '0900000000' });
        await setDoc(doc(db, 'observations', 'o1'), { courseId: 'publicCourse', score: 3 });
        await setDoc(doc(db, 'course_sub_types', 's1'), { course_type: 'ETAT', name: 'ETAT TOT' });
        await setDoc(doc(db, 'appSettings', 'facilitatorApplication'), { isActive: true, openCount: 5 });
    });
});

const as = (uid) => testEnv.authenticatedContext(uid).firestore();
const anonymous = () => testEnv.unauthenticatedContext().firestore();

// =============================================================================
// The change: nobody can promote themselves.
// =============================================================================
describe('users/{uid} — privilege escalation is closed', () => {
    it('does NOT let a user grant themselves permissions', async () => {
        await assertFails(updateDoc(doc(as('plainUser'), 'users', 'plainUser'), {
            permissions: { canUseSuperUserAdvancedFeatures: true },
        }));
    });

    it('does NOT let a user change their own role or roles', async () => {
        await assertFails(updateDoc(doc(as('plainUser'), 'users', 'plainUser'), { role: 'super_user' }));
        await assertFails(updateDoc(doc(as('plainUser'), 'users', 'plainUser'), { roles: ['super_user'] }));
    });

    it('does NOT let a user widen their own geographic scope', async () => {
        await assertFails(updateDoc(doc(as('plainUser'), 'users', 'plainUser'), { assignedState: 'Khartoum' }));
        await assertFails(updateDoc(doc(as('plainUser'), 'users', 'plainUser'), { assignedLocality: 'Omdurman' }));
    });

    it('does NOT let a user set isAdmin on themselves', async () => {
        await assertFails(updateDoc(doc(as('plainUser'), 'users', 'plainUser'), { isAdmin: true }));
    });

    it('does NOT let a user create a fresh profile carrying privileges', async () => {
        await assertFails(setDoc(doc(as('plainUser'), 'users', 'plainUser'), {
            email: 'x@example.org', role: 'super_user',
        }));
    });

    it('does NOT let a facilitator promote themselves', async () => {
        await assertFails(updateDoc(doc(as('facilitator'), 'users', 'facilitator'), {
            permissions: { canViewAdmin: true },
        }));
    });
});

// =============================================================================
// ...without taking anything away from the people who legitimately had it.
// =============================================================================
describe('users/{uid} — legitimate access is unchanged', () => {
    it('lets a user update harmless fields on their own profile', async () => {
        await assertSucceeds(updateDoc(doc(as('plainUser'), 'users', 'plainUser'), {
            fcmToken: 'abc123', displayName: 'Dr Test', phone: '0900000001',
        }));
    });

    it('lets a user read their own profile', async () => {
        await assertSucceeds(getDoc(doc(as('plainUser'), 'users', 'plainUser')));
    });

    it('does not let a user read someone else\'s profile', async () => {
        await assertFails(getDoc(doc(as('plainUser'), 'users', 'superUser')));
    });

    // All three of these count as isManager() in the rules. A states_manager
    // losing admin rights is exactly the kind of silent regression a rules
    // rewrite causes.
    for (const admin of ['superUser', 'federalManager', 'statesManager']) {
        it(`lets a ${admin} administer another user's roles`, async () => {
            await assertSucceeds(updateDoc(doc(as(admin), 'users', 'plainUser'), {
                roles: ['facilitator'], permissions: { canViewCourse: true },
            }));
        });

        it(`lets a ${admin} read the user list`, async () => {
            await assertSucceeds(getDocs(collection(as(admin), 'users')));
        });
    }

    it('does not let a plain user read the user list', async () => {
        await assertFails(getDocs(collection(as('plainUser'), 'users')));
    });

    it('keeps the rate-limit collection off-limits to every client', async () => {
        await assertFails(getDoc(doc(as('superUser'), 'notificationRateLimits', 'superUser')));
        await assertFails(setDoc(doc(as('superUser'), 'notificationRateLimits', 'superUser'), { sentAt: [] }));
    });
});

// =============================================================================
// Public paths the app depends on. These must keep working.
// =============================================================================
describe('public flows still work', () => {
    it('lets an anonymous visitor register as a participant', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'participants', 'newSignup'), {
            courseId: 'publicCourse', name: 'Walk-in', phone: '0911111111',
        }));
    });

    it('lets an anonymous visitor read participants', async () => {
        await assertSucceeds(getDoc(doc(anonymous(), 'participants', 'p1')));
    });

    it('still lets the public monitoring and test links update a participant', async () => {
        // Participant writes are deliberately open: the public registration,
        // monitoring and test links all write here unsigned.
        await assertSucceeds(updateDoc(doc(anonymous(), 'participants', 'p1'), {
            post_test_score: 88,
        }));
    });

    // =========================================================================
    // certificateApproval records what a manager signed when they approved this
    // participant's certificate, and the app compares it against the current
    // name and sub-course to decide whether the certificate still has an
    // approval behind it. If anybody could write the field they could approve
    // their own certificate, and the check would be decorative.
    // =========================================================================
    it('refuses to let an anonymous visitor approve a certificate', async () => {
        await assertFails(updateDoc(doc(anonymous(), 'participants', 'p1'), {
            certificateApproval: { name: 'Test', subCourse: 'x', at: '2026-01-01', by: 'me' },
        }));
    });

    it('refuses a plain signed-up account too', async () => {
        // Sign-up is open to the public, so being signed in proves nothing.
        await assertFails(updateDoc(doc(as('plainUser'), 'participants', 'p1'), {
            certificateApproval: { name: 'Test', subCourse: 'x', at: '2026-01-01', by: 'me' },
        }));
    });

    it('refuses an anonymous visitor smuggling it in beside a legitimate field', async () => {
        await assertFails(updateDoc(doc(anonymous(), 'participants', 'p1'), {
            post_test_score: 90,
            certificateApproval: { name: 'Test', subCourse: 'x', at: '2026-01-01', by: 'me' },
        }));
    });

    it('lets a manager approve a certificate', async () => {
        await assertSucceeds(updateDoc(doc(as('federalManager'), 'participants', 'p1'), {
            certificateApproval: { name: 'Test', subCourse: 'x', at: '2026-01-01', by: 'pm' },
        }));
    });

    it('lets an anonymous visitor read any course', async () => {
        await assertSucceeds(getDoc(doc(anonymous(), 'courses', 'publicCourse')));
        await assertSucceeds(getDoc(doc(anonymous(), 'courses', 'privateCourse')));
    });

    it('lets an anonymous visitor read observations of a public course', async () => {
        await assertSucceeds(getDoc(doc(anonymous(), 'observations', 'o1')));
    });

    it('lets an anonymous visitor submit a course test', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'participantTests', 't1'), {
            courseId: 'publicCourse', participantId: 'p1', score: 80,
        }));
    });

    it('lets an anonymous visitor read the sub-course catalogue', async () => {
        await assertSucceeds(getDoc(doc(anonymous(), 'course_sub_types', 's1')));
    });

    it('lets an anonymous visitor read health facilities', async () => {
        await assertSucceeds(getDocs(collection(anonymous(), 'healthFacilities')));
    });

    it('lets an anonymous visitor submit a facility update', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'facilitySubmissions', 'sub1'), {
            facilityId: 'f1', status: 'pending',
        }));
    });

    it('lets an anonymous visitor submit a facilitator application', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'facilitatorSubmissions', 'fa1'), {
            name: 'A', phone: '09', email: 'a@b.c', status: 'pending',
        }));
    });

    it('lets an anonymous visitor increment the application open counter', async () => {
        await assertSucceeds(updateDoc(doc(anonymous(), 'appSettings', 'facilitatorApplication'), {
            openCount: 6,
        }));
    });
});

// =============================================================================
// Restrictions that were already in the live rules and must survive.
// =============================================================================
describe('existing restrictions are preserved', () => {
    it('edited tests and checklists: public read, federal write, one version at a time, never deleted', async () => {
        const form = (rev, extra) => ({ type: 'test', entries: [{ id: 'q1' }], rev, updatedByUid: 'x', updatedByRole: 'federal_manager', updatedAt: serverTimestamp(), ...extra });
        const at = (who) => doc(who, 'course_forms', 'test_ETAT');
        await assertFails(setDoc(at(as('statesManager')), form(1)));
        await assertFails(setDoc(at(anonymous()), form(1)));
        await assertFails(setDoc(at(as('federalManager')), form(2)));
        await assertFails(setDoc(at(as('federalManager')), form(1, { entries: [] })));
        await assertFails(setDoc(at(as('federalManager')), form(1, { other: true })));
        await assertSucceeds(setDoc(at(as('federalManager')), form(1)));
        await assertFails(setDoc(at(as('federalManager')), form(1)));
        await assertSucceeds(setDoc(at(as('federalManager')), form(2)));
        await assertSucceeds(getDoc(at(anonymous())));
        await assertFails(deleteDoc(at(as('federalManager'))));
    });

    it('only a federal manager or super user may add a sub-course', async () => {
        const entry = { course_type: 'ETAT', name: 'New TOT' };
        await assertSucceeds(setDoc(doc(as('federalManager'), 'course_sub_types', 'new1'), entry));
        await assertFails(setDoc(doc(as('statesManager'), 'course_sub_types', 'new2'), entry));
        await assertFails(setDoc(doc(as('plainUser'), 'course_sub_types', 'new3'), entry));
    });

    it('accepts the batch the app writes for a package list, and refuses creating an entry twice', async () => {
        const db = as('federalManager');
        const entry = (name, extra) => ({ course_type: 'ICCM', name, kind: 'general', label: '', hidden: false, createdByUid: 'federalManager', createdByRole: 'federal_manager', createdAt: serverTimestamp(), ...extra });
        const batch = writeBatch(db);
        batch.set(doc(db, 'course_sub_types', 'sub__ICCM__a%20b'), entry('A B'));
        batch.set(doc(db, 'course_sub_types', 'sub__ICCM__c'), entry('C', { hidden: true }));
        await assertSucceeds(batch.commit());
        await assertFails(setDoc(doc(db, 'course_sub_types', 'sub__ICCM__c'), entry('C')));
        await assertFails(setDoc(doc(db, 'course_sub_types', 'sub__ICCM__d'), entry('D', { kind: 'made_up' })));
        await assertSucceeds(setDoc(doc(db, 'course_sub_types', 'sub__ICCM__e'), entry('E', { kind: 'etat_operational_guide' })));
    });

    it('lets a federal manager rename, retype and hide a sub-course, and nothing else', async () => {
        const change = { kind: 'mentorship', label: 'New wording', hidden: true, updatedByUid: 'x', updatedAt: serverTimestamp() };
        const at = (uid) => doc(as(uid), 'course_sub_types', 's1');
        await assertSucceeds(updateDoc(at('federalManager'), change));
        await assertSucceeds(updateDoc(at('superUser'), { hidden: false }));
        await assertFails(updateDoc(at('statesManager'), change));
        await assertFails(updateDoc(at('plainUser'), change));
        await assertFails(updateDoc(doc(anonymous(), 'course_sub_types', 's1'), change));
        // The stored name and package are what courses point to.
        await assertFails(updateDoc(at('federalManager'), { name: 'Other' }));
        await assertFails(updateDoc(at('federalManager'), { course_type: 'IMNCI' }));
        await assertFails(updateDoc(at('federalManager'), { kind: 'made_up' }));
        await assertFails(updateDoc(at('federalManager'), { label: 'x'.repeat(121) }));
        await assertFails(updateDoc(at('federalManager'), { hidden: 'yes' }));
        await assertFails(deleteDoc(at('superUser')));
    });

    it('rejects a sub-course entry carrying an unexpected field', async () => {
        await assertFails(setDoc(doc(as('federalManager'), 'course_sub_types', 'new4'), {
            course_type: 'ETAT', name: 'X', sortOrder: 1,
        }));
    });

    it('validates that an exercise attempt id matches its own contents', async () => {
        const body = { courseId: 'c1', participantId: 'p1', exerciseId: 'e1', attemptNo: 1, percent: 90 };
        await assertSucceeds(setDoc(doc(anonymous(), 'exerciseAttempts', 'c1__p1__e1__1'), body));
        // An anonymous caller must not be able to write into someone else's attempt.
        await assertFails(setDoc(doc(anonymous(), 'exerciseAttempts', 'someone__else__e1__1'), body));
    });

    it('keeps the email queue unreadable', async () => {
        await assertFails(getDoc(doc(as('superUser'), 'mail', 'm1')));
    });

    it('only a super user may write meta and update history', async () => {
        await assertSucceeds(setDoc(doc(as('superUser'), 'meta', 'update_config'), { apkUrl: 'x' }));
        await assertFails(setDoc(doc(as('federalManager'), 'meta', 'update_config'), { apkUrl: 'x' }));
    });

    it('only a manager may write health facilities', async () => {
        await assertSucceeds(setDoc(doc(as('statesManager'), 'healthFacilities', 'f1'), { name: 'X' }));
        await assertFails(setDoc(doc(as('plainUser'), 'healthFacilities', 'f2'), { name: 'Y' }));
    });
});

// =============================================================================
// Online courses. Anyone signed in may learn; only the federal level publishes.
// =============================================================================
describe('onlineCourses — everyone signed in learns, federal authors', () => {
    const course = { title: 'IMNCI', isPublished: true };
    const item = { courseId: 'c1', kind: 'section', title: 'Intro' };

    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            await setDoc(doc(db, 'onlineCourses', 'c1'), course);
            await setDoc(doc(db, 'onlineCourseItems', 'i1'), item);
        });
    });

    it('lets any signed-in user read the catalogue and its content', async () => {
        await assertSucceeds(getDocs(collection(as('plainUser'), 'onlineCourses')));
        await assertSucceeds(getDocs(collection(as('plainUser'), 'onlineCourseItems')));
    });

    it('lets a federal manager and a super user author', async () => {
        await assertSucceeds(setDoc(doc(as('federalManager'), 'onlineCourses', 'c2'), course));
        await assertSucceeds(setDoc(doc(as('superUser'), 'onlineCourseItems', 'i2'), item));
    });

    it('does NOT let a states manager or a facilitator publish content', async () => {
        await assertFails(setDoc(doc(as('statesManager'), 'onlineCourses', 'c3'), course));
        await assertFails(setDoc(doc(as('facilitator'), 'onlineCourseItems', 'i3'), item));
    });

    it('does NOT let an anonymous visitor read the courses', async () => {
        await assertFails(getDocs(collection(anonymous(), 'onlineCourses')));
    });

    // Emptying the course bin removes the document for good, so the rule that
    // gates authoring has to gate this too — `write` covers delete, and this is
    // what proves it does rather than assuming it.
    it('lets the federal level delete content permanently', async () => {
        await assertSucceeds(deleteDoc(doc(as('federalManager'), 'onlineCourseItems', 'i1')));
        await assertSucceeds(deleteDoc(doc(as('superUser'), 'onlineCourses', 'c1')));
    });

    it('does NOT let anyone else delete content permanently', async () => {
        await assertFails(deleteDoc(doc(as('statesManager'), 'onlineCourseItems', 'i1')));
        await assertFails(deleteDoc(doc(as('facilitator'), 'onlineCourses', 'c1')));
        await assertFails(deleteDoc(doc(as('plainUser'), 'onlineCourseItems', 'i1')));
    });

    // Progress is personal. One learner must not be able to read or rewrite
    // another's record.
    it('lets a learner read and write only their own progress', async () => {
        await assertSucceeds(setDoc(doc(as('plainUser'), 'onlineProgress', 'plainUser'), { completed: {} }));
        await assertSucceeds(getDoc(doc(as('plainUser'), 'onlineProgress', 'plainUser')));
    });

    it('does NOT let anyone touch another learner\'s progress', async () => {
        await assertFails(getDoc(doc(as('plainUser'), 'onlineProgress', 'facilitator')));
        await assertFails(setDoc(doc(as('plainUser'), 'onlineProgress', 'facilitator'), { completed: {} }));
        await assertFails(getDoc(doc(as('superUser'), 'onlineProgress', 'plainUser')));
    });
});

// =============================================================================
// Clinical protocols. Every clinician reads them; only the federal level may
// change the guidance they contain.
// =============================================================================
describe('imnciProtocols — everyone signed in reads, federal writes', () => {
    const protocol = { formType: 'child', version: '1.0', categories: {} };

    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'imnciProtocols', 'child'), protocol);
        });
    });

    // The assessment form classifies nothing without these, so a plain
    // clinician account has to be able to read them.
    it('lets any signed-in user read the protocol', async () => {
        await assertSucceeds(getDoc(doc(as('plainUser'), 'imnciProtocols', 'child')));
        await assertSucceeds(getDocs(collection(as('facilitator'), 'imnciProtocols')));
    });

    it('lets a federal manager and a super user edit it', async () => {
        await assertSucceeds(setDoc(doc(as('federalManager'), 'imnciProtocols', 'child'), protocol));
        await assertSucceeds(setDoc(doc(as('superUser'), 'imnciProtocols', 'dosages_child'), protocol));
    });

    it('does NOT let a states manager or a facilitator change the guidance', async () => {
        await assertFails(setDoc(doc(as('statesManager'), 'imnciProtocols', 'child'), protocol));
        await assertFails(setDoc(doc(as('facilitator'), 'imnciProtocols', 'child'), protocol));
    });

    it('does NOT let an anonymous visitor read or write', async () => {
        await assertFails(getDocs(collection(anonymous(), 'imnciProtocols')));
        await assertFails(setDoc(doc(anonymous(), 'imnciProtocols', 'child'), protocol));
        await assertFails(getDoc(doc(anonymous(), 'imnciProtocols', 'child')));
    });

    // A shared guideline link opened without an account shows what editors
    // approved for users, and nothing else (drafts, working copies, history).
    it('lets an anonymous visitor read only the approved copies', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            await setDoc(doc(db, 'imnciProtocols', 'approved_child'), { ...protocol, formType: 'approved_child' });
            await setDoc(doc(db, 'imnciProtocols', 'ng_approved_1.1'), { formType: 'ng_approved_1.1', sectionId: '1.1', blocks: [] });
            await setDoc(doc(db, 'imnciProtocols', 'ng_draft_1.1'), { formType: 'ng_draft_1.1', sectionId: '1.1', blocks: [] });
        });
        const db = anonymous();
        await assertSucceeds(getDoc(doc(db, 'imnciProtocols', 'approved_child')));
        await assertSucceeds(getDoc(doc(db, 'imnciProtocols', 'ng_approved_1.1')));
        await assertFails(getDoc(doc(db, 'imnciProtocols', 'ng_draft_1.1')));
        await assertFails(getDoc(doc(db, 'imnciProtocols', 'history_2026_01')));
        const col = collection(db, 'imnciProtocols');
        const approved = await assertSucceeds(getDocs(query(col, where('formType', '>=', 'ng_approved_'), where('formType', '<', 'ng_approved_~'))));
        expect(approved.docs.map((d) => d.id)).toEqual(['ng_approved_1.1']);
        await assertFails(getDocs(query(col, where('formType', '>=', 'ng_draft_'), where('formType', '<', 'ng_draft_~'))));
        await assertFails(setDoc(doc(db, 'imnciProtocols', 'approved_child'), protocol));
    });
});

// =============================================================================
// Supervision assessments.
// =============================================================================
describe('supervisionAssessments — supervising managers write, staff read', () => {
    const assessment = {
        checklistId: 'nicu_coe', facilityName: 'Test Hospital',
        stateKey: 'Gezira', status: 'draft', responses: {},
    };

    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'supervisionAssessments', 'a1'), assessment);
        });
    });

    it('lets the managers who supervise write an assessment', async () => {
        await assertSucceeds(setDoc(doc(as('federalManager'), 'supervisionAssessments', 'a2'), assessment));
        await assertSucceeds(setDoc(doc(as('statesManager'), 'supervisionAssessments', 'a3'), assessment));
    });

    it('lets staff read the findings', async () => {
        await assertSucceeds(getDocs(collection(as('facilitator'), 'supervisionAssessments')));
    });

    it('does NOT let a facilitator write an assessment', async () => {
        await assertFails(setDoc(doc(as('facilitator'), 'supervisionAssessments', 'a4'), assessment));
    });

    it('does NOT let a self-registered account read or write', async () => {
        await assertFails(getDocs(collection(as('plainUser'), 'supervisionAssessments')));
        await assertFails(setDoc(doc(as('plainUser'), 'supervisionAssessments', 'a5'), assessment));
    });

    it('does NOT let an anonymous visitor read them', async () => {
        await assertFails(getDocs(collection(anonymous(), 'supervisionAssessments')));
    });

    it('lets any signed-in person submit through the public link, as themselves', async () => {
        const viaLink = (uid) => ({ ...assessment, status: 'submitted', submittedVia: 'public_link', createdByUid: uid });
        await assertSucceeds(setDoc(doc(as('plainUser'), 'supervisionAssessments', 'p1'), viaLink('plainUser')));
        await assertSucceeds(setDoc(doc(as('facilitator'), 'supervisionAssessments', 'p2'), viaLink('facilitator')));
        await assertFails(setDoc(doc(as('plainUser'), 'supervisionAssessments', 'p3'), viaLink('someoneElse')));
        await assertFails(setDoc(doc(as('plainUser'), 'supervisionAssessments', 'p4'), { ...viaLink('plainUser'), status: 'draft' }));
        await assertFails(setDoc(doc(anonymous(), 'supervisionAssessments', 'p5'), viaLink('anon')));
    });

    it('does NOT let a public-link submitter change an existing assessment', async () => {
        await assertFails(setDoc(doc(as('plainUser'), 'supervisionAssessments', 'a1'),
            { ...assessment, status: 'submitted', submittedVia: 'public_link', createdByUid: 'plainUser' }));
    });
});

// =============================================================================
// Survey responses (Community Midwives Mapping and later surveys).
// =============================================================================
describe('surveyResponses — managers write, staff read', () => {
    const response = { surveyId: 'community_midwives_mapping', stateKey: 'Gezira', village: 'Test', hasMidwives: false };

    it('lets the managers write a response', async () => {
        await assertSucceeds(setDoc(doc(as('federalManager'), 'surveyResponses', 's1'), response));
        await assertSucceeds(setDoc(doc(as('statesManager'), 'surveyResponses', 's2'), response));
    });

    it('lets staff read, but not write', async () => {
        await assertSucceeds(getDocs(collection(as('facilitator'), 'surveyResponses')));
        await assertFails(setDoc(doc(as('facilitator'), 'surveyResponses', 's3'), response));
    });

    it('does NOT let a self-registered account or a visitor in', async () => {
        await assertFails(getDocs(collection(as('plainUser'), 'surveyResponses')));
        await assertFails(setDoc(doc(as('plainUser'), 'surveyResponses', 's4'), response));
        await assertFails(getDocs(collection(anonymous(), 'surveyResponses')));
    });

    it('lets anyone add a response through the public link, but not change one', async () => {
        const viaLink = (uid) => ({ ...response, isDeleted: false, submittedVia: 'public_link', createdByUid: uid });
        await assertSucceeds(setDoc(doc(anonymous(), 'surveyResponses', 'p1'), viaLink(null)));
        await assertSucceeds(setDoc(doc(as('plainUser'), 'surveyResponses', 'p2'), viaLink('plainUser')));
        await assertFails(setDoc(doc(as('plainUser'), 'surveyResponses', 'p3'), viaLink('someoneElse')));
        await assertFails(setDoc(doc(anonymous(), 'surveyResponses', 'p4'), viaLink('someoneElse')));
        await assertFails(setDoc(doc(anonymous(), 'surveyResponses', 'p5'), { ...response, isDeleted: false }));
        await assertFails(setDoc(doc(anonymous(), 'surveyResponses', 'p1'), { ...viaLink(null), village: 'changed' }));
    });
});

// =============================================================================
// Population targets. These are the denominators every coverage figure and
// every supply forecast divides by, so a state needs to read its own while
// only the federal level may publish them.
//
// The operations here mirror exactly what src/data.js does: listPopulationTargets
// runs a collection query (a LIST, not a get), and the import writes a batch.
// =============================================================================
describe('aiBooks — learners read, course authors add books, only the function writes summaries', () => {
    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            await setDoc(doc(db, 'aiBooks', 'b1'), { title: 'IMNCI chart booklet', service: 'IMNCI', pageCount: 2 });
            await setDoc(doc(db, 'aiBooks', 'b1', 'pages', '000'), { from: 1, to: 2, pages: ['a', 'b'] });
            await setDoc(doc(db, 'aiBooks', 'b1', 'summaries', 's1'), { text: 'summary' });
        });
    });

    it('any signed-in learner reads books, pages, summaries and section notes', async () => {
        await assertSucceeds(getDocs(collection(as('plainUser'), 'aiBooks')));
        await assertSucceeds(getDoc(doc(as('plainUser'), 'aiBooks', 'b1', 'pages', '000')));
        await assertSucceeds(getDocs(collection(as('facilitator'), 'aiBooks', 'b1', 'summaries')));
        await assertSucceeds(getDoc(doc(as('plainUser'), 'aiSectionNotes', 'sec1__summary__en')));
    });

    it('anonymous callers read nothing', async () => {
        await assertFails(getDocs(collection(anonymous(), 'aiBooks')));
        await assertFails(getDoc(doc(anonymous(), 'aiSectionNotes', 'sec1__summary__en')));
    });

    it('federal managers and super users add books; others cannot', async () => {
        await assertSucceeds(setDoc(doc(as('federalManager'), 'aiBooks', 'b2'), { title: 'ETAT', service: 'ETAT' }));
        await assertSucceeds(setDoc(doc(as('superUser'), 'aiBooks', 'b2', 'pages', '000'), { from: 1, to: 1, pages: ['x'] }));
        await assertFails(setDoc(doc(as('statesManager'), 'aiBooks', 'b3'), { title: 'EENC', service: 'EENC' }));
        await assertFails(setDoc(doc(as('facilitator'), 'aiBooks', 'b1', 'pages', '001'), { from: 3, to: 3, pages: ['x'] }));
    });

    it('nobody writes summaries from the app; editors may delete them', async () => {
        await assertFails(setDoc(doc(as('superUser'), 'aiBooks', 'b1', 'summaries', 's2'), { text: 'made up' }));
        await assertFails(deleteDoc(doc(as('facilitator'), 'aiBooks', 'b1', 'summaries', 's1')));
        await assertFails(setDoc(doc(as('superUser'), 'aiSectionNotes', 'sec1__summary__en'), { text: 'made up' }));
        await assertSucceeds(deleteDoc(doc(as('federalManager'), 'aiBooks', 'b1', 'summaries', 's1')));
    });

    it('the daily AI counter is the function\'s alone', async () => {
        await assertFails(setDoc(doc(as('facilitator'), 'aiUsage', 'facilitator'), { day: '2026-01-01', count: 0 }));
    });
});

describe('populationTargets — federal writes, everyone signed in reads', () => {
    const target = {
        year: 2026, stateKey: 'Gezira', localityKey: 'Al Hasahisa',
        totalPopulation: 500000, under5: 80000,
    };
    const id = '2026__Gezira__Al Hasahisa';

    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'populationTargets', id), target);
        });
    });

    it('lets a signed-in user LIST the collection, which is how the app reads it', async () => {
        await assertSucceeds(getDocs(collection(as('plainUser'), 'populationTargets')));
    });

    it('lets a signed-in user read one target', async () => {
        await assertSucceeds(getDoc(doc(as('plainUser'), 'populationTargets', id)));
    });

    it('does NOT let an anonymous visitor read the targets', async () => {
        await assertFails(getDocs(collection(anonymous(), 'populationTargets')));
    });

    it('lets a federal manager and a super user import targets', async () => {
        await assertSucceeds(setDoc(doc(as('federalManager'), 'populationTargets', '2027__Gezira__Al Kamlin'), target));
        await assertSucceeds(setDoc(doc(as('superUser'), 'populationTargets', '2027__Gezira__Al Manaqil'), target));
    });

    it('does NOT let a states manager or a plain user publish targets', async () => {
        await assertFails(setDoc(doc(as('statesManager'), 'populationTargets', '2027__Gezira__Al Qurashi'), target));
        await assertFails(setDoc(doc(as('plainUser'), 'populationTargets', '2027__Gezira__Um Algura'), target));
    });

    // The locality "As Salam / Ar Rawat" contains a slash; data.js replaces it
    // so the id stays a single path segment. The sanitised id must be writable.
    it('accepts the sanitised id for a locality whose name contains a slash', async () => {
        await assertSucceeds(setDoc(
            doc(as('federalManager'), 'populationTargets', '2026__White Nile__As Salam - Ar Rawat'),
            { ...target, stateKey: 'White Nile', localityKey: 'As Salam / Ar Rawat' }
        ));
    });
});

// =============================================================================
// Supply Management. The essential lists drive the national forecast, so
// writing them is a federal decision; reading them is not, because a state or
// locality has to see what it is expected to stock.
// =============================================================================
describe('supplyItems — federal writes, everyone signed in reads', () => {
    const item = { category: 'drugs', service: 'IMNCI', name: 'Amoxicillin DT', unit: 'Tablet' };

    it('lets a federal manager and a super user maintain the list', async () => {
        await assertSucceeds(setDoc(doc(as('federalManager'), 'supplyItems', 'i1'), item));
        await assertSucceeds(setDoc(doc(as('superUser'), 'supplyItems', 'i2'), item));
    });

    it('does NOT let a states manager or a facilitator write the list', async () => {
        await assertFails(setDoc(doc(as('statesManager'), 'supplyItems', 'i3'), item));
        await assertFails(setDoc(doc(as('facilitator'), 'supplyItems', 'i4'), item));
    });

    it('does NOT let a self-registered account write the list', async () => {
        await assertFails(setDoc(doc(as('plainUser'), 'supplyItems', 'i5'), item));
    });

    it('lets any signed-in user read the list', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'supplyItems', 'i6'), item);
        });
        await assertSucceeds(getDoc(doc(as('plainUser'), 'supplyItems', 'i6')));
    });

    it('does NOT let an anonymous visitor read the list', async () => {
        await assertFails(getDocs(collection(anonymous(), 'supplyItems')));
    });
});

// =============================================================================
// Identifiable clinical data about children. Both read and create used to be
// `if true`, so the collection could be downloaded by anyone holding the
// project id — which ships in the client bundle.
// =============================================================================
describe('imnciPatientRecords — clinical data is not public', () => {
    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'imnciPatientRecords', 'r1'), {
                childName: 'Test Child', age: 3, classification: 'pneumonia',
            });
        });
    });

    it('does NOT let an anonymous visitor read a patient record', async () => {
        await assertFails(getDoc(doc(anonymous(), 'imnciPatientRecords', 'r1')));
    });

    it('does NOT let an anonymous visitor list the collection', async () => {
        await assertFails(getDocs(collection(anonymous(), 'imnciPatientRecords')));
    });

    it('does NOT let an anonymous visitor create a patient record', async () => {
        await assertFails(setDoc(doc(anonymous(), 'imnciPatientRecords', 'r2'), { childName: 'X', age: 1 }));
    });

    it('does NOT let a brand-new account create a patient record', async () => {
        await assertFails(setDoc(doc(as('plainUser'), 'imnciPatientRecords', 'r3'), { childName: 'X', age: 1 }));
    });

    // Sign-up is open (email and Google), so a signed-in account is not
    // enough: before this, anyone could make an account and read every child.
    it('does NOT let a brand-new account read a patient record', async () => {
        await assertFails(getDoc(doc(as('plainUser'), 'imnciPatientRecords', 'r1')));
    });

    it('does NOT let a brand-new account list the collection', async () => {
        await assertFails(getDocs(collection(as('plainUser'), 'imnciPatientRecords')));
    });

    it('lets clinical staff read and write records', async () => {
        await assertSucceeds(getDoc(doc(as('facilitator'), 'imnciPatientRecords', 'r1')));
        await assertSucceeds(setDoc(doc(as('facilitator'), 'imnciPatientRecords', 'r4'), { childName: 'Y', age: 2 }));
    });
});

// =============================================================================
// Sign-up is open to the public, so `request.auth != null` on a write rule
// meant "anyone who filled in the sign-up form". Programme data now needs a
// real role.
// =============================================================================
describe('a self-registered account cannot write programme data', () => {
    const collectionsNeedingStaff = [
        'facilitators', 'federalCoordinators', 'stateCoordinators', 'localityCoordinators',
        'coordinators', 'funders', 'skillMentorship', 'courses', 'exerciseDefinitions',
    ];

    for (const name of collectionsNeedingStaff) {
        it(`does NOT let a plain user write ${name}`, async () => {
            await assertFails(setDoc(doc(as('plainUser'), name, 'x1'), { name: 'Injected' }));
        });

        it(`still lets a facilitator write ${name}`, async () => {
            await assertSucceeds(setDoc(doc(as('facilitator'), name, 'x2'), { name: 'Legitimate' }));
        });
    }

    it('does NOT let a plain user delete a participant', async () => {
        await assertFails(deleteDoc(doc(as('plainUser'), 'participants', 'p1')));
    });

    // Permanent delete frees a phone number for a re-add, so it belongs to
    // the people who approve re-adds, not to every staff member.
    it('lets only federal managers and super users permanently delete a participant', async () => {
        await assertFails(deleteDoc(doc(as('facilitator'), 'participants', 'p1')));
        await assertFails(deleteDoc(doc(as('statesManager'), 'participants', 'p1')));
        await assertSucceeds(deleteDoc(doc(as('federalManager'), 'participants', 'p1')));
    });

    it('lets staff ask to re-add a participant and only federal managers decide', async () => {
        const body = { courseId: 'c1', phone: '0900000000', status: 'pending' };
        await assertFails(setDoc(doc(anonymous(), 'participantReaddRequests', 'r0'), body));
        await assertFails(setDoc(doc(as('plainUser'), 'participantReaddRequests', 'r0'), body));
        await assertFails(setDoc(doc(as('facilitator'), 'participantReaddRequests', 'r0'), { ...body, status: 'approved' }));
        await assertSucceeds(setDoc(doc(as('facilitator'), 'participantReaddRequests', 'r1'), body));
        await assertSucceeds(getDoc(doc(as('facilitator'), 'participantReaddRequests', 'r1')));
        await assertFails(updateDoc(doc(as('facilitator'), 'participantReaddRequests', 'r1'), { status: 'approved' }));
        await assertFails(updateDoc(doc(as('statesManager'), 'participantReaddRequests', 'r1'), { status: 'approved' }));
        await assertSucceeds(updateDoc(doc(as('federalManager'), 'participantReaddRequests', 'r1'), { status: 'approved' }));
        await assertSucceeds(updateDoc(doc(as('superUser'), 'participantReaddRequests', 'r1'), { status: 'rejected' }));
    });

    it('does NOT let a plain user reconfigure the application', async () => {
        await assertFails(updateDoc(doc(as('plainUser'), 'appSettings', 'facilitatorApplication'), {
            isActive: false,
        }));
    });

    it('does NOT let a plain user read the facilitator application queue', async () => {
        await assertFails(getDocs(collection(as('plainUser'), 'facilitatorSubmissions')));
    });
});

// =============================================================================
// The Trigger Email extension delivers whatever lands in /mail from the
// programme's verified sender address.
// =============================================================================
describe('mail queue is not an open relay', () => {
    const wellFormed = {
        to: 'participant@example.org',
        message: { subject: 'Your certificate', html: '<p>Hello</p>' },
    };

    it('does NOT let a self-registered account queue an email', async () => {
        await assertFails(setDoc(doc(as('plainUser'), 'mail', 'm1'), wellFormed));
    });

    it('lets staff queue a certificate email', async () => {
        await assertSucceeds(setDoc(doc(as('facilitator'), 'mail', 'm2'), wellFormed));
    });

    it('rejects a message carrying extra delivery fields', async () => {
        await assertFails(setDoc(doc(as('facilitator'), 'mail', 'm3'), {
            ...wellFormed, bcc: 'everyone@example.org',
        }));
        await assertFails(setDoc(doc(as('facilitator'), 'mail', 'm4'), {
            to: 'a@b.c', message: { subject: 'S', html: '<p>x</p>', attachments: [] },
        }));
    });
});

// =============================================================================
// Exercise scores feed certificates, so they must not be rewritable by whoever
// can guess an attempt id.
// =============================================================================
describe('exercise attempts cannot be re-scored anonymously', () => {
    const body = { courseId: 'c1', participantId: 'p1', exerciseId: 'e1', attemptNo: 1, percent: 40 };

    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'exerciseAttempts', 'c1__p1__e1__1'), body);
        });
    });

    it('does NOT let an anonymous caller raise an existing score', async () => {
        await assertFails(setDoc(doc(anonymous(), 'exerciseAttempts', 'c1__p1__e1__1'), {
            ...body, percent: 100,
        }));
    });

    it('still lets the offline queue replay an identical write', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'exerciseAttempts', 'c1__p1__e1__1'), body));
    });

    it('still lets a fresh attempt be created anonymously', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'exerciseAttempts', 'c1__p1__e1__2'), {
            ...body, attemptNo: 2, percent: 95,
        }));
    });
});

// =============================================================================
// The public /public/meeting/{id} link marks attendance without signing in.
// =============================================================================
describe('unitMeetings — the anonymous link only marks attendance', () => {
    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'unitMeetings', 'm1'), {
                title: 'Federal review', invitees: ['a', 'b'], attendance: {},
            });
        });
    });

    it('lets an anonymous invitee mark attendance', async () => {
        await assertSucceeds(updateDoc(doc(anonymous(), 'unitMeetings', 'm1'), {
            attendance: { a: ['2026-01-01'] },
        }));
    });

    it('does NOT let an anonymous visitor rewrite the meeting itself', async () => {
        await assertFails(updateDoc(doc(anonymous(), 'unitMeetings', 'm1'), { title: 'Hijacked' }));
        await assertFails(updateDoc(doc(anonymous(), 'unitMeetings', 'm1'), { invitees: [] }));
    });
});

// =============================================================================
// AdminDashboard writes users/{uid} straight from the browser, so the
// setUserRoles Cloud Function's guards were never in the path.
// =============================================================================
describe('only a super user may grant super_user', () => {
    it('does NOT let a federal manager mint a super user', async () => {
        await assertFails(updateDoc(doc(as('federalManager'), 'users', 'plainUser'), {
            role: 'super_user', roles: ['super_user'],
        }));
    });

    it('does NOT let a states manager mint a super user', async () => {
        await assertFails(updateDoc(doc(as('statesManager'), 'users', 'plainUser'), {
            role: 'super_user', roles: ['super_user'],
        }));
    });

    it('lets a super user grant super_user', async () => {
        await assertSucceeds(updateDoc(doc(as('superUser'), 'users', 'plainUser'), {
            role: 'super_user', roles: ['super_user'],
        }));
    });

    it('still lets a manager assign the non-admin roles they administer', async () => {
        await assertSucceeds(updateDoc(doc(as('federalManager'), 'users', 'plainUser'), {
            role: 'facilitator', roles: ['facilitator'],
        }));
    });

    it('still lets a manager edit an existing super user without demoting them', async () => {
        await assertSucceeds(updateDoc(doc(as('federalManager'), 'users', 'superUser'), {
            assignedState: 'Khartoum',
        }));
    });
});

// Deleted Items (src/components/DeletedItemsView.jsx) lets a federal manager
// remove soft-deleted records of every type for good. Each of those
// collections must actually let them.
describe('Deleted Items: federal managers can delete every soft-deleted type', () => {
    const collections = [
        'courses', 'participants', 'participantTests', 'cases', 'observations', 'finalReports',
        'facilitators', 'federalCoordinators', 'stateCoordinators', 'localityCoordinators', 'coordinators', 'funders',
        'skillMentorship', 'imnciVisitReports', 'eencVisitReports', 'imnciPatientRecords', 'supervisionAssessments', 'surveyResponses',
        'projects', 'masterPlans', 'operationalPlans', 'unitMeetings', 'populationTargets', 'supplyItems',
        'exerciseAttempts', 'exerciseDefinitions',
    ];

    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            for (const name of collections) {
                await setDoc(doc(db, name, 'gone1'), { isDeleted: true, courseId: 'publicCourse' });
                await setDoc(doc(db, name, 'gone2'), { isDeleted: true, courseId: 'publicCourse' });
            }
        });
    });

    for (const name of collections) {
        it(`${name}`, async () => {
            await assertSucceeds(deleteDoc(doc(as('federalManager'), name, 'gone1')));
            await assertSucceeds(deleteDoc(doc(as('superUser'), name, 'gone2')));
        });
    }
});

// The shared course monitoring link (/monitor/course/{id}) needs a sign-in but
// not a staff role, so observers are often plain 'user' accounts. They used to
// get "Missing or insufficient permissions" on Submit Case.
describe('cases/observations — observers on the shared monitoring link', () => {
    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            await setDoc(doc(db, 'courses', 'deletedCourse'), { isDeleted: true, course_type: 'IMNCI' });
            await setDoc(doc(db, 'cases', 'mine'), { courseId: 'privateCourse', createdByUid: 'plainUser' });
            await setDoc(doc(db, 'observations', 'mineObs'), { courseId: 'privateCourse', caseId: 'mine', createdByUid: 'plainUser' });
            await setDoc(doc(db, 'cases', 'theirs'), { courseId: 'privateCourse', createdByUid: 'facilitator' });
            await setDoc(doc(db, 'observations', 'theirsObs'), { courseId: 'privateCourse', caseId: 'theirs' });
        });
    });

    it('lets a signed-in user add a case and its observations, stamped with their uid', async () => {
        const db = as('plainUser');
        await assertSucceeds(setDoc(doc(db, 'cases', 'c1'), { courseId: 'privateCourse', createdByUid: 'plainUser' }, { merge: true }));
        await assertSucceeds(setDoc(doc(db, 'observations', 'n1'), { courseId: 'privateCourse', caseId: 'c1', createdByUid: 'plainUser' }));
    });

    it('lets them save a case with many observations in one batch, as Submit Case does', async () => {
        const db = as('plainUser');
        const batch = writeBatch(db);
        batch.set(doc(db, 'cases', 'b1'), { courseId: 'privateCourse', createdByUid: 'plainUser' }, { merge: true });
        for (let i = 0; i < 25; i++) {
            batch.set(doc(db, 'observations', `b1-${i}`), { courseId: 'privateCourse', caseId: 'b1', createdByUid: 'plainUser' });
        }
        await assertSucceeds(batch.commit());
    });

    it('does NOT let anyone add a case without their own uid, or as someone else', async () => {
        await assertFails(setDoc(doc(as('plainUser'), 'cases', 'c2'), { courseId: 'privateCourse' }));
        await assertFails(setDoc(doc(as('plainUser'), 'cases', 'c3'), { courseId: 'privateCourse', createdByUid: 'facilitator' }));
        await assertFails(setDoc(doc(anonymous(), 'cases', 'c4'), { courseId: 'privateCourse', createdByUid: null }));
    });

    it('does NOT let a non-staff user add cases to a deleted or missing course', async () => {
        await assertFails(setDoc(doc(as('plainUser'), 'cases', 'c5'), { courseId: 'deletedCourse', createdByUid: 'plainUser' }));
        await assertFails(setDoc(doc(as('plainUser'), 'cases', 'c6'), { courseId: 'noSuchCourse', createdByUid: 'plainUser' }));
    });

    it('lets them edit, soft-delete and replace observations of their own case', async () => {
        const db = as('plainUser');
        await assertSucceeds(setDoc(doc(db, 'cases', 'mine'), { courseId: 'privateCourse', allCorrect: true }, { merge: true }));
        await assertSucceeds(updateDoc(doc(db, 'cases', 'mine'), { isDeleted: true }));
        await assertSucceeds(deleteDoc(doc(db, 'observations', 'mineObs')));
    });

    it('does NOT let them touch other people\'s cases or move their own to another course', async () => {
        const db = as('plainUser');
        await assertFails(updateDoc(doc(db, 'cases', 'theirs'), { isDeleted: true }));
        await assertFails(deleteDoc(doc(db, 'observations', 'theirsObs')));
        await assertFails(updateDoc(doc(db, 'cases', 'mine'), { createdByUid: 'facilitator' }));
        await assertFails(updateDoc(doc(db, 'cases', 'mine'), { courseId: 'publicCourse' }));
    });

    it('still lets staff edit any case', async () => {
        await assertSucceeds(updateDoc(doc(as('facilitator'), 'cases', 'mine'), { allCorrect: false }));
        await assertSucceeds(deleteDoc(doc(as('facilitator'), 'observations', 'theirsObs')));
    });
});

// The mentorship submission link: staff, or a plain account an administrator
// gave mentorship access in person. Not every signed-in account — sign-up is open.
describe('mentorship visits — mentors on the public submission link', () => {
    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            await setDoc(doc(db, 'users', 'mentor1'), { email: 'mentor1@example.org', role: 'user', roles: ['user'],
                permissions: { moduleAccess: { skillsMentorship: true }, canViewSkillsMentorship: true, canAddMentorshipVisit: true } });
            await setDoc(doc(db, 'skillMentorship', 'mine'), { status: 'draft', createdByUid: 'mentor1' });
            await setDoc(doc(db, 'skillMentorship', 'plainOld'), { status: 'draft', createdByUid: 'plainUser' });
            await setDoc(doc(db, 'skillMentorship', 'theirs'), { status: 'complete', createdByUid: 'facilitator' });
        });
    });

    it('does NOT let a normal signed-in account use the link', async () => {
        const db = as('plainUser');
        await assertFails(setDoc(doc(db, 'skillMentorship', 'm1'), { status: 'complete', createdByUid: 'plainUser' }));
        await assertFails(setDoc(doc(db, 'imnciVisitReports', 'v1'), { state: 'Khartoum', createdByUid: 'plainUser' }));
        await assertFails(setDoc(doc(db, 'eencVisitReports', 'v2'), { state: 'Khartoum', createdByUid: 'plainUser' }));
        // nor keep editing a visit it sent before the link was closed to it
        await assertFails(updateDoc(doc(db, 'skillMentorship', 'plainOld'), { status: 'complete' }));
    });

    it('does NOT let the Standard User role open it for everyone who signs up', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'meta', 'roles'), { user: { moduleAccess: { skillsMentorship: true }, canAddMentorshipVisit: true } });
            await setDoc(doc(context.firestore(), 'users', 'brandNew'), { role: 'user', roles: ['user'], permissions: {} });
        });
        await assertFails(setDoc(doc(as('brandNew'), 'skillMentorship', 'm9'), { status: 'complete', createdByUid: 'brandNew' }));
    });

    it('needs both the module and Add Mentorship Visit for a normal account', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'users', 'halfMentor'), { role: 'user', roles: ['user'], permissions: { canViewSkillsMentorship: true, canAddMentorshipVisit: true } });
        });
        await assertFails(setDoc(doc(as('halfMentor'), 'skillMentorship', 'm8'), { status: 'complete', createdByUid: 'halfMentor' }));
    });

    it('lets staff and a mentor given access add visits and IMNCI/EENC visit reports as themselves', async () => {
        const db = as('mentor1');
        await assertSucceeds(setDoc(doc(db, 'skillMentorship', 'm1'), { status: 'complete', createdByUid: 'mentor1' }));
        await assertSucceeds(setDoc(doc(db, 'imnciVisitReports', 'v1'), { state: 'Khartoum', createdByUid: 'mentor1' }));
        await assertSucceeds(setDoc(doc(db, 'eencVisitReports', 'v2'), { state: 'Khartoum', createdByUid: 'mentor1' }));
        await assertSucceeds(setDoc(doc(as('facilitator'), 'skillMentorship', 'm5'), { status: 'complete', createdByUid: 'facilitator' }));
    });

    it('does NOT let them add visits without their uid or as someone else', async () => {
        await assertFails(setDoc(doc(as('mentor1'), 'skillMentorship', 'm2'), { status: 'complete' }));
        await assertFails(setDoc(doc(as('mentor1'), 'skillMentorship', 'm3'), { createdByUid: 'facilitator' }));
        await assertFails(setDoc(doc(as('mentor1'), 'imnciVisitReports', 'v3'), { state: 'Khartoum' }));
        await assertFails(setDoc(doc(anonymous(), 'eencVisitReports', 'v4'), { createdByUid: null }));
    });

    it('lets a mentor save facility edits from the mentorship forms directly, without approval', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'healthFacilities', 'fac1'), { 'اسم_المؤسسة': 'Clinic', imnci_staff: [] });
        });
        const db = as('mentor1');
        await assertSucceeds(setDoc(doc(db, 'healthFacilities', 'fac1'), { imnci_staff: [{ name: 'Nurse' }] }, { merge: true }));
        await assertSucceeds(setDoc(doc(db, 'facilitySnapshots', 'snap1'), { facilityId: 'fac1', effectiveDate: Timestamp.now() }));
        await assertSucceeds(setDoc(doc(as('facilitator'), 'healthFacilities', 'fac1'), { imnci_staff: [] }, { merge: true }));
        // deleting a facility or rewriting its history stays with managers
        await assertFails(deleteDoc(doc(db, 'healthFacilities', 'fac1')));
        await assertFails(updateDoc(doc(db, 'facilitySnapshots', 'snap1'), { facilityId: 'other' }));
        // and a normal signed-in account still cannot touch facilities
        await assertFails(setDoc(doc(as('plainUser'), 'healthFacilities', 'fac1'), { imnci_staff: [] }, { merge: true }));
        await assertFails(setDoc(doc(as('plainUser'), 'facilitySnapshots', 'snap2'), { facilityId: 'fac1' }));
        await assertFails(setDoc(doc(anonymous(), 'healthFacilities', 'fac1'), { imnci_staff: [] }, { merge: true }));
    });

    it('lets them finish or soft-delete their own visit, not anyone else\'s', async () => {
        const db = as('mentor1');
        await assertSucceeds(setDoc(doc(db, 'skillMentorship', 'mine'), { status: 'complete' }, { merge: true }));
        await assertSucceeds(updateDoc(doc(db, 'skillMentorship', 'mine'), { isDeleted: true }));
        await assertFails(updateDoc(doc(db, 'skillMentorship', 'mine'), { createdByUid: 'facilitator' }));
        await assertFails(updateDoc(doc(db, 'skillMentorship', 'theirs'), { isDeleted: true }));
        await assertFails(deleteDoc(doc(db, 'skillMentorship', 'mine')));
    });

    it('still keeps visit reports readable by staff only', async () => {
        await assertFails(getDocs(collection(as('plainUser'), 'imnciVisitReports')));
    });
});

// =============================================================================
// usageMonthly / usageBills — the cost tracking in the admin usage tab.
// =============================================================================
describe('usageMonthly — each device adds to its own month, only a super user reads', () => {
    const entry = (month) => ({ month, email: 'x@example.org', reads: 5, writes: 1 });

    it('lets a signed-in user write their own monthly document', async () => {
        await assertSucceeds(setDoc(doc(as('plainUser'), 'usageMonthly', '2026-11_plainUser'), entry('2026-11'), { merge: true }));
    });
    it('refuses writing another user\'s document, or one whose id does not match its month', async () => {
        await assertFails(setDoc(doc(as('plainUser'), 'usageMonthly', '2026-11_facilitator'), entry('2026-11')));
        await assertFails(setDoc(doc(as('plainUser'), 'usageMonthly', '2026-10_plainUser'), entry('2026-11')));
        await assertFails(setDoc(doc(anonymous(), 'usageMonthly', '2026-11_plainUser'), entry('2026-11')));
    });
    it('lets only a super user read them, and nobody delete', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'usageMonthly', '2026-11_plainUser'), entry('2026-11'));
        });
        await assertSucceeds(getDocs(collection(as('superUser'), 'usageMonthly')));
        await assertFails(getDocs(collection(as('federalManager'), 'usageMonthly')));
        await assertFails(getDoc(doc(as('plainUser'), 'usageMonthly', '2026-11_plainUser')));
        await assertFails(deleteDoc(doc(as('superUser'), 'usageMonthly', '2026-11_plainUser')));
    });
    it('keeps the typed-in bill to the super user', async () => {
        await assertSucceeds(setDoc(doc(as('superUser'), 'usageBills', '2026-11'), { actualUsd: 8 }));
        await assertFails(setDoc(doc(as('federalManager'), 'usageBills', '2026-11'), { actualUsd: 8 }));
        await assertFails(getDoc(doc(as('plainUser'), 'usageBills', '2026-11')));
    });
});

// =============================================================================
// IMCI operational guide workshop: daily evaluation, filled from a public
// link signed in or not.
// =============================================================================
describe('dailyEval — staff set up the form, anyone answers, staff read answers', () => {
    const answer = (over = {}) => ({ formId: 'publicCourse_2026-11-10', courseId: 'publicCourse', date: '2026-11-10', dayNumber: 1, lectures: {}, general: {}, ...over });

    it('lets staff set up the form and anyone read it', async () => {
        await assertSucceeds(setDoc(doc(as('facilitator'), 'dailyEvalForms', 'publicCourse_2026-11-10'), { courseId: 'publicCourse', dayNumber: 1, lectures: [], general: [] }));
        await assertFails(setDoc(doc(anonymous(), 'dailyEvalForms', 'x'), { courseId: 'publicCourse' }));
        await assertSucceeds(getDoc(doc(anonymous(), 'dailyEvalForms', 'publicCourse_2026-11-10')));
    });
    it('lets anyone send one answer, nobody change it, only staff read it', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'dailyEvalResponses', 'r1'), answer()));
        await assertSucceeds(setDoc(doc(as('plainUser'), 'dailyEvalResponses', 'r2'), answer()));
        await assertFails(setDoc(doc(anonymous(), 'dailyEvalResponses', 'r3'), answer({ formId: 'otherCourse_2026-11-10' })));
        await assertFails(setDoc(doc(anonymous(), 'dailyEvalResponses', 'r1'), answer({ dayNumber: 2 })));
        await assertFails(getDoc(doc(anonymous(), 'dailyEvalResponses', 'r1')));
        await assertSucceeds(getDoc(doc(as('facilitator'), 'dailyEvalResponses', 'r1')));
    });
});

// =============================================================================
// Training links (src/training/): a practice copy of the app per course,
// open only during the course's practice window.
// =============================================================================
describe('trainingSandboxes — practice data only while the course window is open', () => {
    const HOUR = 60 * 60 * 1000;
    const setCourse = (id, training) => testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), 'courses', id), { course_type: 'Program Management', ...(training ? { training } : {}) });
    });
    const window = (fromMs, toMs, enabled = true) => ({
        enabled,
        startsAt: Timestamp.fromMillis(Date.now() + fromMs),
        endsAt: Timestamp.fromMillis(Date.now() + toMs),
    });

    it('lets a signed-in trainee read and write while the window is open', async () => {
        await setCourse('openCourse', window(-HOUR, HOUR));
        await assertSucceeds(setDoc(doc(as('plainUser'), 'trainingSandboxes', 'openCourse', 'participants', 'p1'), { name: 'Practice' }));
        await assertSucceeds(getDoc(doc(as('plainUser'), 'trainingSandboxes', 'openCourse', 'participants', 'p1')));
        await assertSucceeds(setDoc(doc(as('plainUser'), 'trainingSandboxes', 'openCourse'), { seededAt: 1 }));
    });
    it('refuses anyone not signed in', async () => {
        await setCourse('openCourse', window(-HOUR, HOUR));
        await assertFails(setDoc(doc(anonymous(), 'trainingSandboxes', 'openCourse', 'participants', 'p1'), { name: 'x' }));
        await assertFails(getDoc(doc(anonymous(), 'trainingSandboxes', 'openCourse', 'participants', 'p1')));
    });
    it('refuses writes after the window, before it, when switched off, or never shared', async () => {
        await setCourse('expired', window(-2 * HOUR, -HOUR));
        await setCourse('future', window(HOUR, 2 * HOUR));
        await setCourse('off', window(-HOUR, HOUR, false));
        await setCourse('never', null);
        for (const id of ['expired', 'future', 'off', 'never', 'noSuchCourse']) {
            await assertFails(setDoc(doc(as('plainUser'), 'trainingSandboxes', id, 'courses', 'c1'), { course_type: 'IMNCI' }));
            await assertFails(getDoc(doc(as('plainUser'), 'trainingSandboxes', id, 'courses', 'c1')));
        }
    });
    it('lets staff review and prepare a sandbox outside the window, but not trainees', async () => {
        await setCourse('future', window(HOUR, 2 * HOUR));
        await assertSucceeds(getDoc(doc(as('facilitator'), 'trainingSandboxes', 'future', 'courses', 'c1')));
        await assertSucceeds(setDoc(doc(as('facilitator'), 'trainingSandboxes', 'future', 'healthFacilities', 'f1'), { x: 1 }));
        await assertFails(setDoc(doc(as('plainUser'), 'trainingSandboxes', 'future', 'healthFacilities', 'f1'), { x: 1 }));
    });
    it('does not let a plain user switch the window on', async () => {
        await setCourse('never', null);
        await assertFails(updateDoc(doc(as('plainUser'), 'courses', 'never'), { training: window(-HOUR, HOUR) }));
        await assertSucceeds(updateDoc(doc(as('facilitator'), 'courses', 'never'), { training: window(-HOUR, HOUR) }));
    });
});

describe('trainingProgress — trainees log their own practice, staff read it', () => {
    const HOUR = 60 * 60 * 1000;
    const setCourse = (id, fromMs, toMs) => testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), 'courses', id), {
            course_type: 'Program Management',
            training: { enabled: true, startsAt: Timestamp.fromMillis(Date.now() + fromMs), endsAt: Timestamp.fromMillis(Date.now() + toMs) },
        });
    });

    it('lets a trainee write their own profile and activity while open', async () => {
        await setCourse('open', -HOUR, HOUR);
        await assertSucceeds(setDoc(doc(as('plainUser'), 'trainingProgress', 'open', 'trainees', 'plainUser'), { uid: 'plainUser', participantId: 'p1', saves: 0 }));
        await assertSucceeds(updateDoc(doc(as('plainUser'), 'trainingProgress', 'open', 'trainees', 'plainUser'), { saves: 1 }));
        await assertSucceeds(getDoc(doc(as('plainUser'), 'trainingProgress', 'open', 'trainees', 'plainUser')));
        await assertSucceeds(setDoc(doc(as('plainUser'), 'trainingProgress', 'open', 'activity', 'a1'), { uid: 'plainUser', kind: 'view', view: 'courses' }));
    });
    it('refuses writing as someone else, editing activity, or reading others', async () => {
        await setCourse('open', -HOUR, HOUR);
        await assertFails(setDoc(doc(as('plainUser'), 'trainingProgress', 'open', 'trainees', 'facilitator'), { uid: 'facilitator' }));
        await assertFails(setDoc(doc(as('plainUser'), 'trainingProgress', 'open', 'activity', 'a2'), { uid: 'facilitator', kind: 'view' }));
        await assertSucceeds(setDoc(doc(as('plainUser'), 'trainingProgress', 'open', 'activity', 'a3'), { uid: 'plainUser', kind: 'view' }));
        await assertFails(updateDoc(doc(as('plainUser'), 'trainingProgress', 'open', 'activity', 'a3'), { kind: 'save' }));
        await assertFails(getDoc(doc(as('plainUser'), 'trainingProgress', 'open', 'activity', 'a3')));
        await assertFails(getDocs(collection(as('plainUser'), 'trainingProgress', 'open', 'trainees')));
    });
    it('refuses trainee writes after the course and lets staff read', async () => {
        await setCourse('done', -2 * HOUR, -HOUR);
        await assertFails(setDoc(doc(as('plainUser'), 'trainingProgress', 'done', 'trainees', 'plainUser'), { uid: 'plainUser' }));
        await assertFails(setDoc(doc(as('plainUser'), 'trainingProgress', 'done', 'activity', 'a1'), { uid: 'plainUser' }));
        await assertSucceeds(getDocs(collection(as('facilitator'), 'trainingProgress', 'done', 'trainees')));
        await assertSucceeds(getDocs(collection(as('facilitator'), 'trainingProgress', 'done', 'activity')));
    });
});

describe('participants — the training link is saved on the course record', () => {
    it('lets a signed-in trainee save and clear their link on a participant', async () => {
        await assertSucceeds(updateDoc(doc(as('plainUser'), 'participants', 'p1'), { trainingLink: { uid: 'plainUser', courseId: 'publicCourse', method: 'email' } }));
        await assertSucceeds(updateDoc(doc(as('plainUser'), 'participants', 'p1'), { trainingLink: null }));
    });
});


// =============================================================================
// Patch: notifications marking-seen + facilitySnapshots read.
// Both come from Admin → Problems permission reports: recipients could not
// clear a notification (update/delete were manager-only, while the bell
// tried to delete direct notifications), and the Child Health Services
// screens read facilitySnapshots for users the rules restricted to
// managers.
// =============================================================================
describe('notifications — a recipient can mark seen, and nothing more', () => {
    const seedNotification = async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            await setDoc(doc(db, 'notifications', 'n1'), {
                title: 'Course update', message: 'Your course moved',
                targetUser: 'plainUser', readBy: [], deletedBy: [],
            });
        });
    };

    it('lets a plain user add their own uid to readBy and deletedBy', async () => {
        await seedNotification();
        await assertSucceeds(updateDoc(doc(as('plainUser'), 'notifications', 'n1'), {
            readBy: ['plainUser'], deletedBy: ['plainUser'],
        }));
    });

    it('does NOT let a plain user change the content', async () => {
        await seedNotification();
        await assertFails(updateDoc(doc(as('plainUser'), 'notifications', 'n1'), { title: 'Changed' }));
        await assertFails(updateDoc(doc(as('plainUser'), 'notifications', 'n1'), {
            readBy: ['plainUser'], title: 'Changed',
        }));
    });

    it('does NOT let a plain user remove someone else from readBy', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            await setDoc(doc(db, 'notifications', 'n2'), {
                title: 'T', message: 'M', readBy: ['facilitator'], deletedBy: [],
            });
        });
        await assertFails(updateDoc(doc(as('plainUser'), 'notifications', 'n2'), { readBy: [] }));
    });

    it('does NOT let a plain user delete a notification, but a manager can', async () => {
        await seedNotification();
        await assertFails(deleteDoc(doc(as('plainUser'), 'notifications', 'n1')));
        await assertSucceeds(deleteDoc(doc(as('federalManager'), 'notifications', 'n1')));
    });
});

describe('facilitySnapshots — signed-in users can read, managers write', () => {
    const seedSnapshot = async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            await setDoc(doc(db, 'facilitySnapshots', 's1'), { facilityId: 'f1', effectiveDate: Timestamp.now() });
        });
    };

    it('lets a plain signed-in user read a snapshot', async () => {
        await seedSnapshot();
        await assertSucceeds(getDoc(doc(as('plainUser'), 'facilitySnapshots', 's1')));
        await assertSucceeds(getDocs(collection(as('facilitator'), 'facilitySnapshots')));
    });

    it('still blocks anonymous reads and non-manager writes', async () => {
        await seedSnapshot();
        await assertFails(getDoc(doc(anonymous(), 'facilitySnapshots', 's1')));
        await assertFails(setDoc(doc(as('plainUser'), 'facilitySnapshots', 's2'), { facilityId: 'f1' }));
        await assertSucceeds(setDoc(doc(as('statesManager'), 'facilitySnapshots', 's2'), { facilityId: 'f1' }));
    });
});

describe('libraryItems — public library, federal authors', () => {
    const item = { service: 'IMNCI', category: 'training', name: 'Chart booklet', linkUrl: 'https://example.org/a.pdf' };

    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'libraryItems', 'l1'), item);
        });
    });

    it('lets anyone, signed in or not, read the library', async () => {
        await assertSucceeds(getDocs(collection(anonymous(), 'libraryItems')));
        await assertSucceeds(getDoc(doc(anonymous(), 'libraryItems', 'l1')));
        await assertSucceeds(getDocs(collection(as('plainUser'), 'libraryItems')));
    });

    it('lets a federal manager and a super user add, edit and remove', async () => {
        await assertSucceeds(setDoc(doc(as('federalManager'), 'libraryItems', 'l2'), item));
        await assertSucceeds(updateDoc(doc(as('superUser'), 'libraryItems', 'l1'), { name: 'New name' }));
        await assertSucceeds(deleteDoc(doc(as('superUser'), 'libraryItems', 'l2')));
    });

    it('does NOT let anyone else write', async () => {
        await assertFails(setDoc(doc(anonymous(), 'libraryItems', 'l3'), item));
        await assertFails(setDoc(doc(as('plainUser'), 'libraryItems', 'l3'), item));
        await assertFails(setDoc(doc(as('statesManager'), 'libraryItems', 'l3'), item));
        await assertFails(deleteDoc(doc(as('facilitator'), 'libraryItems', 'l1')));
    });
});

describe('webinarSeries — signed-in readers, federal editors', () => {
    const series = { title: 'Neonatal Guidelines in Action', sessions: [{ id: 's1', date: '2026-08-14', topic: 'Perinatal care' }] };

    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'webinarSeries', 'w1'), series);
        });
    });

    it('lets any signed-in user read, but not an anonymous visitor', async () => {
        await assertSucceeds(getDocs(collection(as('plainUser'), 'webinarSeries')));
        await assertSucceeds(getDoc(doc(as('facilitator'), 'webinarSeries', 'w1')));
        await assertFails(getDocs(collection(anonymous(), 'webinarSeries')));
    });

    it('lets a federal manager and a super user save series', async () => {
        await assertSucceeds(setDoc(doc(as('federalManager'), 'webinarSeries', 'w2'), series));
        await assertSucceeds(updateDoc(doc(as('superUser'), 'webinarSeries', 'w1'), { title: 'New title' }));
    });

    it('does NOT let anyone else write', async () => {
        await assertFails(setDoc(doc(anonymous(), 'webinarSeries', 'w3'), series));
        await assertFails(setDoc(doc(as('plainUser'), 'webinarSeries', 'w3'), series));
        await assertFails(setDoc(doc(as('statesManager'), 'webinarSeries', 'w3'), series));
        await assertFails(deleteDoc(doc(as('facilitator'), 'webinarSeries', 'w1')));
    });
});

describe('webinarViews — each person their own, editors read all', () => {
    const view = (uid, extra = {}) => ({
        seriesId: 'ngia', sessionId: 's1', uid, name: 'Person', email: `${uid}@example.org`, position: 120, duration: 7000,
        watchedSec: 110, seen: 'f', visits: 1, finished: false, firstAtMs: 1, lastAtMs: 2, updatedAt: serverTimestamp(), ...extra,
    });

    it('lets a person save and read their own viewing record', async () => {
        await assertSucceeds(setDoc(doc(as('plainUser'), 'webinarViews', 'ngia__s1__plainUser'), view('plainUser')));
        await assertSucceeds(setDoc(doc(as('plainUser'), 'webinarViews', 'ngia__s1__plainUser'), view('plainUser', { position: 500 })));
        await assertSucceeds(getDoc(doc(as('plainUser'), 'webinarViews', 'ngia__s1__plainUser')));
        await assertSucceeds(getDocs(query(collection(as('plainUser'), 'webinarViews'), where('uid', '==', 'plainUser'))));
    });

    it('does NOT let anyone write someone else\'s record, under the wrong id, or with extra fields', async () => {
        await assertFails(setDoc(doc(as('plainUser'), 'webinarViews', 'ngia__s1__facilitator'), view('facilitator')));
        await assertFails(setDoc(doc(as('plainUser'), 'webinarViews', 'ngia__s1__facilitator'), view('plainUser')));
        await assertFails(setDoc(doc(as('plainUser'), 'webinarViews', 'ngia__s1__plainUser'), view('plainUser', { role: 'x' })));
        await assertFails(setDoc(doc(as('plainUser'), 'webinarViews', 'ngia__s1__plainUser'), view('plainUser', { position: -1 })));
        await assertFails(setDoc(doc(anonymous(), 'webinarViews', 'ngia__s1__x'), view('x')));
    });

    it('lets editors read everyone\'s records for the dashboard, and nobody else', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'webinarViews', 'ngia__s1__facilitator'), { ...view('facilitator'), updatedAt: 1 });
        });
        await assertSucceeds(getDocs(query(collection(as('federalManager'), 'webinarViews'), where('seriesId', '==', 'ngia'))));
        await assertSucceeds(getDocs(collection(as('superUser'), 'webinarViews')));
        await assertFails(getDocs(collection(as('plainUser'), 'webinarViews')));
        await assertFails(getDoc(doc(as('plainUser'), 'webinarViews', 'ngia__s1__facilitator')));
        await assertFails(getDocs(query(collection(as('statesManager'), 'webinarViews'), where('seriesId', '==', 'ngia'))));
        await assertFails(deleteDoc(doc(as('facilitator'), 'webinarViews', 'ngia__s1__facilitator')));
    });
});

describe('webinarComments — signed-in people post in their own name', () => {
    const comment = (uid, extra = {}) => ({
        seriesId: 'ngia', sessionId: 's1', key: 'ngia/s1', uid, name: 'Person', text: 'Useful case', at: 95, parentId: '',
        createdAt: serverTimestamp(), ...extra,
    });

    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'webinarComments', 'c1'), { ...comment('facilitator'), createdAt: 1 });
        });
    });

    it('lets anyone signed in read and post, not an anonymous visitor', async () => {
        await assertSucceeds(getDocs(query(collection(as('plainUser'), 'webinarComments'), where('key', '==', 'ngia/s1'))));
        await assertSucceeds(addDoc(collection(as('plainUser'), 'webinarComments'), comment('plainUser')));
        await assertSucceeds(addDoc(collection(as('plainUser'), 'webinarComments'), comment('plainUser', { parentId: 'c1', at: -1 })));
        await assertFails(getDocs(collection(anonymous(), 'webinarComments')));
        await assertFails(addDoc(collection(anonymous(), 'webinarComments'), comment('x')));
    });

    it('does NOT accept a comment in someone else\'s name, empty, or with a wrong key', async () => {
        await assertFails(addDoc(collection(as('plainUser'), 'webinarComments'), comment('facilitator')));
        await assertFails(addDoc(collection(as('plainUser'), 'webinarComments'), comment('plainUser', { text: '' })));
        await assertFails(addDoc(collection(as('plainUser'), 'webinarComments'), comment('plainUser', { key: 'other/s1' })));
        await assertFails(addDoc(collection(as('plainUser'), 'webinarComments'), comment('plainUser', { text: 'x'.repeat(2001) })));
    });

    it('lets the author or an editor delete, nobody edit', async () => {
        await assertFails(deleteDoc(doc(as('plainUser'), 'webinarComments', 'c1')));
        await assertFails(updateDoc(doc(as('facilitator'), 'webinarComments', 'c1'), { text: 'changed' }));
        await assertSucceeds(deleteDoc(doc(as('facilitator'), 'webinarComments', 'c1')));
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'webinarComments', 'c2'), { ...comment('plainUser'), createdAt: 1 });
        });
        await assertSucceeds(deleteDoc(doc(as('federalManager'), 'webinarComments', 'c2')));
    });
});

describe('libraryEvents — anyone records library use, federal reads it', () => {
    const anon = () => ({
        type: 'open', itemId: 'l1', itemName: 'Chart booklet', service: 'IMNCI', category: 'training',
        at: serverTimestamp(), deviceId: 'dev-1', signedIn: false, uid: '', email: '', name: '', role: '',
        state: '', locality: '', entry: 'link', platform: 'Android browser', tz: 'Africa/Khartoum', lang: 'ar', ref: '',
    });
    // Real sign-ins carry the account's e-mail in the token.
    const asUser = (uid) => testEnv.authenticatedContext(uid, { email: `${uid}@example.org` }).firestore();
    const signed = (uid) => ({ ...anon(), signedIn: true, uid, email: `${uid}@example.org`, name: 'Dr X', role: 'facilitator', state: 'Khartoum', entry: 'app' });

    it('lets an anonymous visitor and a signed-in user record an event', async () => {
        await assertSucceeds(addDoc(collection(anonymous(), 'libraryEvents'), anon()));
        await assertSucceeds(addDoc(collection(asUser('plainUser'), 'libraryEvents'), signed('plainUser')));
        await assertSucceeds(addDoc(collection(asUser('plainUser'), 'libraryEvents'), anon()));
    });

    it('refuses events that pretend to be someone else or have the wrong shape', async () => {
        await assertFails(addDoc(collection(anonymous(), 'libraryEvents'), signed('facilitator')));
        await assertFails(addDoc(collection(asUser('plainUser'), 'libraryEvents'), signed('facilitator')));
        await assertFails(addDoc(collection(asUser('plainUser'), 'libraryEvents'), { ...signed('plainUser'), email: 'someone@else.org' }));
        await assertFails(addDoc(collection(anonymous(), 'libraryEvents'), { ...anon(), type: 'delete' }));
        await assertFails(addDoc(collection(anonymous(), 'libraryEvents'), { ...anon(), at: Timestamp.fromMillis(0) }));
        await assertFails(addDoc(collection(anonymous(), 'libraryEvents'), { ...anon(), extra: 'x' }));
    });

    it('only federal managers and super users read the events; nobody edits them', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'libraryEvents', 'e1'), { ...anon(), at: Timestamp.now() });
        });
        await assertSucceeds(getDocs(collection(as('federalManager'), 'libraryEvents')));
        await assertSucceeds(getDocs(collection(as('superUser'), 'libraryEvents')));
        await assertFails(getDocs(collection(anonymous(), 'libraryEvents')));
        await assertFails(getDocs(collection(as('plainUser'), 'libraryEvents')));
        await assertFails(getDocs(collection(as('statesManager'), 'libraryEvents')));
        await assertFails(updateDoc(doc(as('superUser'), 'libraryEvents', 'e1'), { type: 'share' }));
        await assertFails(deleteDoc(doc(as('federalManager'), 'libraryEvents', 'e1')));
        await assertSucceeds(deleteDoc(doc(as('superUser'), 'libraryEvents', 'e1')));
    });
});

// =============================================================================
// Module permissions (Admin > permissions > Modules). What the app offers a
// person, the rules must accept — and nothing more for a plain account.
// =============================================================================
describe('module View/Edit permissions match the app', () => {
    const MODULE_PROFILES = {
        facilitiesEditor: { role: 'user', roles: ['user'], permissions: { canViewFacilities: true, canManageFacilities: true } },
        projectsEditor:   { role: 'user', roles: ['user'], permissions: { moduleAccess: { projects: true }, moduleEditAccess: { projects: true } } },
        projectsViewer:   { role: 'user', roles: ['user'], permissions: { moduleAccess: { projects: true }, moduleEditAccess: { projects: false } } },
        fedNoProjects:    { role: 'user', roles: ['user'], permissions: { canUseFederalManagerAdvancedFeatures: true, moduleEditAccess: { projects: false } } },
        surveyViewer:     { role: 'user', roles: ['user'], permissions: { moduleAccess: { survey: true } } },
        aboutEditor:      { role: 'user', roles: ['user'], permissions: { moduleEditAccess: { about: true } } },
        courseAdder:      { role: 'user', roles: ['user'], permissions: { canViewCourse: true, canAddCourse: true } },
        meetingsEditor:   { role: 'user', roles: ['user'], permissions: { moduleEditAccess: { meetings: true } } },
        newUser:          { role: 'user', roles: ['user'], permissions: {} },
    };

    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            for (const [uid, profile] of Object.entries(MODULE_PROFILES)) {
                await setDoc(doc(db, 'users', uid), { email: `${uid}@example.org`, ...profile });
            }
            await setDoc(doc(db, 'projects', 'pr1'), { title: 'Plan' });
            await setDoc(doc(db, 'unitMeetings', 'm1'), { title: 'Weekly', attendance: {} });
            await setDoc(doc(db, 'courses', 'c1'), { course_type: 'IMNCI' });
        });
    });

    it('lets a person with a module’s manage permission save in it', async () => {
        await assertSucceeds(setDoc(doc(as('facilitiesEditor'), 'healthFacilities', 'f1'), { name: 'Clinic' }));
        await assertFails(setDoc(doc(as('newUser'), 'healthFacilities', 'f1'), { name: 'Clinic' }));
    });

    it('follows the Edit switch of modules that had no edit permission', async () => {
        await assertSucceeds(updateDoc(doc(as('projectsEditor'), 'projects', 'pr1'), { title: 'Changed' }));
        await assertFails(updateDoc(doc(as('projectsViewer'), 'projects', 'pr1'), { title: 'Changed' }));
        await assertFails(updateDoc(doc(as('plainUser'), 'projects', 'pr1'), { title: 'Changed' }));
    });

    it('shows a task inbox to its owner only, and lets no client write it', async () => {
        await testEnv.withSecurityRulesDisabled((context) => setDoc(doc(context.firestore(), 'taskInbox', 'newUser'), { projects: {} }));
        await assertSucceeds(getDoc(doc(as('newUser'), 'taskInbox', 'newUser')));
        await assertFails(getDoc(doc(as('federalManager'), 'taskInbox', 'newUser')));
        await assertFails(setDoc(doc(as('newUser'), 'taskInbox', 'newUser'), { projects: {} }));
    });

    it('lets an explicit Edit choice override the default permission', async () => {
        await assertFails(updateDoc(doc(as('fedNoProjects'), 'projects', 'pr1'), { title: 'Changed' }));
    });

    it('keeps the role-based access managers already had', async () => {
        await assertSucceeds(updateDoc(doc(as('federalManager'), 'projects', 'pr1'), { title: 'Changed' }));
        await assertSucceeds(setDoc(doc(as('statesManager'), 'healthFacilities', 'f2'), { name: 'Hospital' }));
    });

    it('lets the View switch open a module whose data was staff-only', async () => {
        await assertSucceeds(getDocs(collection(as('surveyViewer'), 'surveyResponses')));
        await assertFails(getDocs(collection(as('plainUser'), 'surveyResponses')));
    });

    it('limits the About Team Edit switch to the team photos', async () => {
        await assertSucceeds(setDoc(doc(as('aboutEditor'), 'settings', 'aboutTeamImages'), { m1: 'https://x/y.png' }, { merge: true }));
        await assertFails(setDoc(doc(as('aboutEditor'), 'settings', 'other'), { a: 1 }));
    });

    it('lets only super users edit the About Team member list', async () => {
        await assertSucceeds(setDoc(doc(as('superUser'), 'settings', 'aboutTeam'), { members: [{ id: 'm1', name: 'A' }] }));
        await assertFails(setDoc(doc(as('federalManager'), 'settings', 'aboutTeam'), { members: [] }));
        await assertFails(setDoc(doc(as('aboutEditor'), 'settings', 'aboutTeam'), { members: [] }));
        await assertFails(setDoc(doc(as('plainUser'), 'settings', 'aboutTeam'), { members: [] }));
    });

    it('lets Add Course create a course but not change one', async () => {
        await assertSucceeds(setDoc(doc(as('courseAdder'), 'courses', 'c2'), { course_type: 'ETAT' }));
        await assertFails(updateDoc(doc(as('courseAdder'), 'courses', 'c1'), { course_type: 'ETAT' }));
    });

    it('lets the Meeting Tracker Edit switch create and change meetings', async () => {
        await assertSucceeds(setDoc(doc(as('meetingsEditor'), 'unitMeetings', 'm2'), { title: 'New' }));
        await assertSucceeds(updateDoc(doc(as('meetingsEditor'), 'unitMeetings', 'm1'), { title: 'Renamed' }));
        await assertFails(updateDoc(doc(as('plainUser'), 'unitMeetings', 'm1'), { title: 'Taken over' }));
    });

    it('uses the role blueprint for a staff account with no permissions of its own', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            await setDoc(doc(db, 'users', 'newFacilitator'), { role: 'facilitator', roles: ['facilitator'], permissions: {} });
            await setDoc(doc(db, 'meta', 'roles'), { facilitator: { canManageFacilities: true } });
        });
        await assertSucceeds(setDoc(doc(as('newFacilitator'), 'healthFacilities', 'f3'), { name: 'Clinic' }));
    });

    it('never lets the Standard User role grant edit rights to everyone who signs up', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'meta', 'roles'), {
                user: { canManageFacilities: true, canAddCourse: true, moduleEditAccess: { projects: true }, moduleAccess: { survey: true } },
            });
        });
        await assertFails(setDoc(doc(as('newUser'), 'healthFacilities', 'f3'), { name: 'Clinic' }));
        await assertFails(setDoc(doc(as('newUser'), 'courses', 'c9'), { course_type: 'ETAT' }));
        await assertFails(updateDoc(doc(as('newUser'), 'projects', 'pr1'), { title: 'Changed' }));
        await assertFails(getDocs(collection(as('newUser'), 'surveyResponses')));
    });

    it('opens staff-only records to a plain account only by an explicit per-person choice', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            // An old Standard User blueprint carried canViewSkillsMentorship, and
            // syncing copied it onto every standard user.
            await setDoc(doc(db, 'users', 'staleViewer'), { role: 'user', roles: ['user'], permissions: { canViewSkillsMentorship: true } });
            await setDoc(doc(db, 'users', 'chosenViewer'), { role: 'user', roles: ['user'], permissions: { moduleAccess: { skillsMentorship: true } } });
            await setDoc(doc(db, 'imnciVisitReports', 'v1'), { mentorEmail: 'm@example.org', facility: 'Clinic' });
        });
        await assertFails(getDoc(doc(as('staleViewer'), 'imnciVisitReports', 'v1')));
        await assertSucceeds(getDoc(doc(as('chosenViewer'), 'imnciVisitReports', 'v1')));
    });

    it('ignores the blueprint once a person has permissions of their own', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'meta', 'roles'), { user: { moduleEditAccess: { projects: true } } });
        });
        await assertFails(updateDoc(doc(as('projectsViewer'), 'projects', 'pr1'), { title: 'Changed' }));
    });

    it('still refuses anonymous writes', async () => {
        await assertFails(setDoc(doc(anonymous(), 'healthFacilities', 'f4'), { name: 'Clinic' }));
        await assertFails(setDoc(doc(anonymous(), 'courses', 'c3'), { course_type: 'ETAT' }));
    });

    it('still stops people granting themselves module edit rights', async () => {
        await assertFails(updateDoc(doc(as('projectsViewer'), 'users', 'projectsViewer'), {
            permissions: { moduleEditAccess: { projects: true } },
        }));
    });
});

// =============================================================================
// Signed-out visitors: every public path the courses run on stays open,
// whatever the module permissions say.
// =============================================================================
describe('signed-out visitors keep every public path', () => {
    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            await setDoc(doc(db, 'settings', 'stats'), { openCount: 1 });
            await setDoc(doc(db, 'unitMeetings', 'm1'), { title: 'Weekly', attendance: {} });
            await setDoc(doc(db, 'meta', 'roles'), { user: { moduleAccess: { courses: false } } });
        });
    });

    it('register, sit pre/post tests and send evaluations', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'participants', 'v1'), { courseId: 'publicCourse', name: 'Visitor', phone: '0911111111' }));
        await assertSucceeds(setDoc(doc(anonymous(), 'participantTests', 'pre1'), { courseId: 'publicCourse', participantId: 'v1', testType: 'pre-test', score: 7 }));
        await assertSucceeds(setDoc(doc(anonymous(), 'participantTests', 'post1'), { courseId: 'publicCourse', participantId: 'v1', testType: 'post-test', score: 9 }));
        await assertSucceeds(setDoc(doc(anonymous(), 'dailyEvalResponses', 'e1'), { formId: 'publicCourse_2026-11-10', courseId: 'publicCourse', date: '2026-11-10', dayNumber: 1, lectures: {}, general: {} }));
        await assertSucceeds(setDoc(doc(anonymous(), 'exerciseAttempts', 'publicCourse__v1__ex1__1'), { courseId: 'publicCourse', participantId: 'v1', exerciseId: 'ex1', attemptNo: 1, percent: 80 }));
    });

    it('apply, submit public forms and mark meeting attendance', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'facilitySubmissions', 's1'), { name: 'Clinic' }));
        await assertSucceeds(setDoc(doc(anonymous(), 'facilitatorSubmissions', 's1'), { name: 'A', phone: '1', email: 'a@x.org', status: 'pending' }));
        for (const coll of ['coordinatorSubmissions', 'federalCoordinatorSubmissions', 'localityCoordinatorSubmissions']) {
            await assertSucceeds(setDoc(doc(anonymous(), coll, 's1'), { name: 'A', email: 'a@x.org', status: 'pending' }));
        }
        await assertSucceeds(setDoc(doc(anonymous(), 'surveyResponses', 'r1'), { submittedVia: 'public_link', isDeleted: false, surveyId: 'cmm', createdByUid: null }));
        await assertSucceeds(updateDoc(doc(anonymous(), 'unitMeetings', 'm1'), { attendance: { Ali: ['2026-11-10'] } }));
    });

    it('read public pages and count app opens', async () => {
        await assertSucceeds(getDoc(doc(anonymous(), 'courses', 'publicCourse')));
        await assertSucceeds(getDoc(doc(anonymous(), 'participants', 'p1')));
        await assertSucceeds(getDocs(collection(anonymous(), 'healthFacilities')));
        await assertSucceeds(getDocs(collection(anonymous(), 'libraryItems')));
        await assertSucceeds(updateDoc(doc(anonymous(), 'settings', 'stats'), { openCount: 2 }));
        await assertSucceeds(updateDoc(doc(anonymous(), 'appSettings', 'facilitatorApplication'), { openCount: 6 }));
    });
});

// =============================================================================
// Every form that opens without signing in, with the writes its screen sends.
// =============================================================================
describe('forms filled without signing in still save', () => {
    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'participants', 'p2'), { courseId: 'publicCourse', name: 'Amna', attendance: [] });
        });
    });

    it('course registration (/public/register/course) and its facility update', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'participants', 'reg1'), { courseId: 'publicCourse', name: 'New', phone: '0912345678', lastUpdatedAt: serverTimestamp() }));
        await assertSucceeds(setDoc(doc(anonymous(), 'facilitySubmissions', 'fs1'), { facilityName: 'Clinic', submittedBy: 'Public User', status: 'pending' }));
    });

    it('pre-test and post-test (/public/test/course)', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'participantTests', 'pre2'), { courseId: 'publicCourse', participantId: 'p2', testType: 'pre-test', score: 5, total: 10 }));
        await assertSucceeds(setDoc(doc(anonymous(), 'participantTests', 'post2'), { courseId: 'publicCourse', participantId: 'p2', testType: 'post-test', score: 9, total: 10 }));
    });

    it('daily evaluation (/public/evaluation)', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'dailyEvalResponses', 'ev2'), { formId: 'publicCourse_2026-12-01', courseId: 'publicCourse', date: '2026-12-01', dayNumber: 2, lectures: { l1: 4 }, general: { g1: 5 } }));
    });

    it('course attendance (/attendance/course)', async () => {
        await assertSucceeds(updateDoc(doc(anonymous(), 'participants', 'p2'), { attendance: arrayUnion('2026-12-01') }));
        await assertSucceeds(updateDoc(doc(anonymous(), 'participants', 'p2'), { attendance: arrayRemove('2026-12-01') }));
    });

    it('names for certificates (/public/course/names)', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'participants', 'p2'), { nameEn: 'Amna Ali', nameAr: 'آمنة علي', lastUpdatedAt: serverTimestamp() }, { merge: true }));
    });

    it('online exercises (/public/exercises/course)', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'exerciseAttempts', 'publicCourse__p2__ex2__1'), { courseId: 'publicCourse', participantId: 'p2', exerciseId: 'ex2', attemptNo: 1, percent: 60 }));
    });

    it('public survey (/public/survey)', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'surveyResponses', 'sv2'), { submittedVia: 'public_link', isDeleted: false, surveyId: 'cmm', createdByUid: null, village: 'X' }));
    });

    it('meeting attendance (/public/meeting)', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'unitMeetings', 'm9'), { title: 'Monthly', attendance: {} });
        });
        await assertSucceeds(updateDoc(doc(anonymous(), 'unitMeetings', 'm9'), { attendance: { Sara: ['2026-12-01'] }, lastUpdatedAt: serverTimestamp() }));
    });

    it('locality bulk update (/public/bulk-update) goes in for approval', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'facilitySubmissions', 'bulk1'), { facilityId: 'f1', note: 'Bulk Update (IMNCI)', status: 'pending' }));
    });

    it('library material request', async () => {
        await assertSucceeds(setDoc(doc(anonymous(), 'libraryRequests', 'lr1'), { itemId: 'book1', name: 'Visitor', email: 'v@example.org', lang: 'ar', createdAt: serverTimestamp() }));
    });
});

// The links that ask for a sign-in first: a brand-new Standard User (no role
// permissions at all) can still send them, exactly as before.
describe('sign-in links work for a brand-new account', () => {
    it('mentorship visit (/mentorship/submit) is NOT one of them: normal accounts are refused', async () => {
        await assertFails(setDoc(doc(as('plainUser'), 'skillMentorship', 'sm1'), { createdByUid: 'plainUser', serviceType: 'IMNCI' }));
        await assertFails(setDoc(doc(as('plainUser'), 'imnciVisitReports', 'vr1'), { createdByUid: 'plainUser', mentorEmail: 'plainUser@example.org' }));
    });

    it('supervision form (/public/supervision)', async () => {
        await assertSucceeds(setDoc(doc(as('plainUser'), 'supervisionAssessments', 'sa1'), { submittedVia: 'public_link', status: 'submitted', createdByUid: 'plainUser' }));
    });

    it('facility data entry and new facility (/facilities/data-entry)', async () => {
        await assertSucceeds(setDoc(doc(as('plainUser'), 'facilitySubmissions', 'fs9'), { facilityName: 'Clinic', status: 'pending' }));
    });

    it('facilitator and team applications', async () => {
        await assertSucceeds(setDoc(doc(as('plainUser'), 'facilitatorSubmissions', 'fa9'), { name: 'A', phone: '1', email: 'a@x.org', status: 'pending' }));
        await assertSucceeds(setDoc(doc(as('plainUser'), 'coordinatorSubmissions', 'tm9'), { name: 'A', email: 'a@x.org', status: 'pending' }));
    });

    it('public survey as a signed-in person', async () => {
        await assertSucceeds(setDoc(doc(as('plainUser'), 'surveyResponses', 'sv9'), { submittedVia: 'public_link', isDeleted: false, surveyId: 'cmm', createdByUid: 'plainUser' }));
    });
});

// =============================================================================
// National guidelines: settings, review links, review comments and usage
// (src/components/guidelines/guidelineData.js, guidelineTracking.js).
// =============================================================================
describe('guidelines — settings, review links, comments and usage', () => {
    const KEY = 'a1b2c3d4e5f60718293a4b5c';
    const asUser = (uid) => testEnv.authenticatedContext(uid, { email: `${uid}@example.org` }).firestore();
    const comment = (extra = {}) => ({
        guidelineId: 'ssn', key: KEY, kind: 'suggestion', topic: '1.3', topicTitle: '1.3 Resuscitation', place: 'protocol · 1.3',
        quote: 'dry the baby', text: 'Add timing', suggestion: 'Dry within 30 seconds', name: 'Dr Reviewer', email: '', uid: '',
        status: 'open', at: serverTimestamp(), ...extra,
    });
    const event = (extra = {}) => ({
        type: 'topic', guidelineId: 'ssn', topic: '1.3', topicTitle: '1.3 Resuscitation', detail: '', seconds: 0, last: false,
        at: serverTimestamp(), deviceId: 'dev-1', signedIn: false, uid: '', email: '', name: '', role: '', state: '', locality: '',
        entry: 'review', platform: 'Android browser', ...extra,
    });
    beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'guidelineReviewLinks', KEY), { guidelineId: 'ssn', label: 'TWG' });
        });
    });

    it('the nightly summary: guideline editors read it; nobody in the app writes it', async () => {
        for (const col of ['guidelineDaily', 'guidelinePeople', 'guidelineSummaryRuns']) {
            await assertSucceeds(getDocs(collection(as('federalManager'), col)));
            await assertFails(getDocs(collection(as('plainUser'), col)));
            await assertFails(getDocs(collection(anonymous(), col)));
            await assertFails(setDoc(doc(as('superUser'), col, 'ssn_2026-12-01'), { guidelineId: 'ssn', day: '2026-12-01', opens: 1 }));
        }
    });

    it('anyone reads settings; only guideline editors change them', async () => {
        await assertSucceeds(getDoc(doc(anonymous(), 'guidelines', 'ssn')));
        await assertSucceeds(setDoc(doc(as('federalManager'), 'guidelines', 'ssn'), { status: 'draft' }));
        await assertFails(setDoc(doc(as('plainUser'), 'guidelines', 'ssn'), { status: 'published' }));
        await assertFails(setDoc(doc(anonymous(), 'guidelines', 'ssn'), { status: 'published' }));
    });

    it('a review link opens by its key, but nobody else lists or makes links', async () => {
        await assertSucceeds(getDoc(doc(anonymous(), 'guidelineReviewLinks', KEY)));
        await assertFails(getDocs(collection(anonymous(), 'guidelineReviewLinks')));
        await assertFails(getDocs(collection(as('plainUser'), 'guidelineReviewLinks')));
        await assertSucceeds(getDocs(collection(as('federalManager'), 'guidelineReviewLinks')));
        await assertFails(setDoc(doc(anonymous(), 'guidelineReviewLinks', 'f'.repeat(24)), { guidelineId: 'ssn' }));
        await assertSucceeds(setDoc(doc(as('superUser'), 'guidelineReviewLinks', 'e'.repeat(24)), { guidelineId: 'ssn' }));
    });

    it('a reviewer with the key comments without an account; without it, nobody can', async () => {
        await assertSucceeds(addDoc(collection(anonymous(), 'guidelineReviews'), comment()));
        await assertFails(addDoc(collection(anonymous(), 'guidelineReviews'), comment({ key: 'f'.repeat(24) })));
        await assertFails(addDoc(collection(anonymous(), 'guidelineReviews'), comment({ guidelineId: 'other' })));
        await assertFails(addDoc(collection(as('plainUser'), 'guidelineReviews'), comment({ key: '' })));
        await assertSucceeds(addDoc(collection(as('federalManager'), 'guidelineReviews'), comment({ key: '' })));
        await assertFails(addDoc(collection(anonymous(), 'guidelineReviews'), comment({ status: 'accepted' })));
        await assertFails(addDoc(collection(anonymous(), 'guidelineReviews'), comment({ uid: 'plainUser' })));
        await assertFails(addDoc(collection(anonymous(), 'guidelineReviews'), comment({ name: '' })));
    });

    it('only editors read comments and set their status', async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'guidelineReviews', 'c1'), { ...comment(), at: Timestamp.now() });
        });
        await assertFails(getDocs(collection(anonymous(), 'guidelineReviews')));
        await assertFails(getDocs(collection(as('plainUser'), 'guidelineReviews')));
        await assertSucceeds(getDocs(collection(as('federalManager'), 'guidelineReviews')));
        await assertSucceeds(updateDoc(doc(as('federalManager'), 'guidelineReviews', 'c1'), { status: 'accepted', reply: 'Done in 1.3', handledBy: null, handledAt: serverTimestamp() }));
        await assertFails(updateDoc(doc(as('federalManager'), 'guidelineReviews', 'c1'), { text: 'changed' }));
        await assertFails(updateDoc(doc(as('plainUser'), 'guidelineReviews', 'c1'), { status: 'done' }));
    });

    it('anyone records usage in the right shape as themselves; only editors read it', async () => {
        await assertSucceeds(addDoc(collection(anonymous(), 'guidelineEvents'), event()));
        await assertSucceeds(addDoc(collection(asUser('plainUser'), 'guidelineEvents'), event({ signedIn: true, uid: 'plainUser', email: 'plainUser@example.org', entry: 'app', type: 'time', seconds: 125, last: true })));
        await assertFails(addDoc(collection(asUser('plainUser'), 'guidelineEvents'), event({ signedIn: true, uid: 'facilitator', entry: 'app' })));
        await assertFails(addDoc(collection(anonymous(), 'guidelineEvents'), event({ type: 'delete' })));
        await assertFails(addDoc(collection(anonymous(), 'guidelineEvents'), event({ seconds: 1.5 })));
        await assertFails(addDoc(collection(anonymous(), 'guidelineEvents'), event({ at: Timestamp.fromMillis(0) })));
        await assertFails(addDoc(collection(anonymous(), 'guidelineEvents'), event({ extra: 'x' })));
        await assertFails(getDocs(collection(as('plainUser'), 'guidelineEvents')));
        await assertSucceeds(getDocs(collection(as('federalManager'), 'guidelineEvents')));
    });
});
