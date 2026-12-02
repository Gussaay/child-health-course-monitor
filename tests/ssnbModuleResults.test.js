// Small & Sick Newborn pre/post results are looked up and saved per module (warmer, CPAP, KMC, sepsis).
import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/data', () => ({}));
vi.mock('../src/data.js', () => ({}));

const load = () => import('../src/components/CourseTestForm.jsx');
const T = 'Small & Sick Newborn';

describe('SSNB results per module', () => {
    it('stored types: warmer keeps the plain slot, the others get their own', async () => {
        const m = await load();
        expect(m.getStoredTestType('pre-test', 'Portable warmer training')).toBe('pre-test');
        expect(m.getStoredTestType('pre-test', 'CPAP training')).toBe('pre-test-cpap');
        expect(m.getStoredTestType('post-test', 'Sepsis surveillance and management')).toBe('post-test-sepsis');
        expect(m.getBaseTestType('pre-test-cpap')).toBe('pre-test');
    }, 20000);

    it('a result of another module is not found for the CPAP test', async () => {
        const m = await load();
        const tests = [
            { participantId: 'p1', testType: 'pre-test', answers: { sep_q1: 'a' } },          // old sepsis record, plain slot
            { participantId: 'p1', testType: 'pre-test', module: 'Portable warmer training', answers: { q1: 'a' } },
        ];
        expect(m.findParticipantTest(tests, 'p1', 'pre-test', 'CPAP training', T)).toBeNull();
        expect(m.findParticipantTest(tests, 'p1', 'pre-test', 'Sepsis surveillance and management', T)).toBe(tests[0]);
        const cpap = { participantId: 'p1', testType: 'pre-test-cpap', module: 'CPAP training', answers: { cpap_q1: 'b' } };
        expect(m.findParticipantTest([...tests, cpap], 'p1', 'pre-test', 'CPAP training', T)).toBe(cpap);
    }, 20000);
});
