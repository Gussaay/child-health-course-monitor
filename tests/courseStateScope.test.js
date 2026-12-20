import { describe, it, expect } from 'vitest';
import {
    courseStatesOf, courseVisibleToUser, scopeCourseDetailsToUserStates,
} from '../src/utils/courseStateScope.js';

const multi = { id: 'c1', state: 'Khartoum, Gezira', states: ['Khartoum', 'Gezira'], locality: 'Bahri, Medani', localities: ['Bahri', 'Medani'] };
const single = { id: 'c2', state: 'Khartoum', locality: 'Bahri' };

const details = {
    participants: [
        { id: 'p1', state: 'Khartoum' },
        { id: 'p2', state: 'Gezira' },
        { id: 'practice_c1_x', state: '' },
    ],
    participantTests: [{ participantId: 'p1' }, { participantId: 'p2' }],
    allObs: [{ participant_id: 'p1' }, { participant_id: 'p2' }],
    allCases: [{ participant_id: 'p2' }],
    finalReport: { id: 'r' },
};

describe('courseStateScope', () => {
    it('reads states from the array or the joined string', () => {
        expect(courseStatesOf(multi)).toEqual(['Khartoum', 'Gezira']);
        expect(courseStatesOf({ state: 'Khartoum, Gezira' })).toEqual(['Khartoum', 'Gezira']);
    });

    it('shows a multi-state course to each of its states', () => {
        expect(courseVisibleToUser(multi, { manageLocation: 'user_state', userStates: ['Gezira'] })).toBe(true);
        expect(courseVisibleToUser(multi, { manageLocation: 'user_state', userStates: ['Kassala'] })).toBe(false);
        expect(courseVisibleToUser(multi, { manageLocation: 'user_locality', userStates: ['Gezira'], userLocalities: ['Medani'] })).toBe(true);
        expect(courseVisibleToUser(multi, { manageLocation: 'federal', userStates: [] })).toBe(true);
    });

    it("keeps only the user's state participants and their records", () => {
        const out = scopeCourseDetailsToUserStates(details, multi, { manageLocation: 'user_state', userStates: ['Gezira'] });
        expect(out.participants.map(p => p.id)).toEqual(['p2', 'practice_c1_x']);
        expect(out.participantTests).toEqual([{ participantId: 'p2' }]);
        expect(out.allObs).toEqual([{ participant_id: 'p2' }]);
        expect(out.allCases).toEqual([{ participant_id: 'p2' }]);
        expect(out.finalReport).toBe(details.finalReport);
    });

    it('leaves federal users and single-state courses unchanged', () => {
        expect(scopeCourseDetailsToUserStates(details, multi, { manageLocation: 'federal', userStates: ['Gezira'] })).toBe(details);
        expect(scopeCourseDetailsToUserStates(details, single, { manageLocation: 'user_state', userStates: ['Khartoum'] })).toBe(details);
    });
});
