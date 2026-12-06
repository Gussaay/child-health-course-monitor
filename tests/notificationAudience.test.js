import { describe, it, expect } from 'vitest';
import {
    buildAudience, userAudienceKeys, receivesSummary, shownOnSite,
} from '../src/utils/notificationAudience.js';
import scope from '../functions/notificationScope.js';

// =============================================================================
// Facility, mentorship and course notifications reach the managers of the
// place concerned only; federal managers get a daily summary.
// =============================================================================

const audienceMatches = (user, audience) => scope.userAudienceKeys(user).some((k) => audience.includes(k));

describe('who an item is for', () => {
    it('names the state and the locality, paired with its state', () => {
        expect(buildAudience('Gezira', 'Al Kamlin')).toEqual(['state:Gezira', 'locality:Gezira|Al Kamlin']);
    });

    it('pairs each locality of a multi-state course with its own state', () => {
        const keys = buildAudience(['Gezira', 'Khartoum'], 'Al Kamlin');
        expect(keys).toContain('state:Khartoum');
        expect(keys).toContain('locality:Gezira|Al Kamlin');
        expect(keys).not.toContain('locality:Khartoum|Al Kamlin');
    });

    it('reads comma lists and ignores blanks', () => {
        expect(buildAudience('Gezira, ', '')).toEqual(['state:Gezira']);
        expect(buildAudience('', '')).toEqual([]);
    });
});

describe('who listens for it', () => {
    const audience = buildAudience('Gezira', 'Al Kamlin');

    it('a states manager hears about their own state only', () => {
        expect(userAudienceKeys(['states_manager'], 'Gezira', '')).toEqual(['state:Gezira']);
        expect(audienceMatches({ roles: ['states_manager'], assignedState: 'Gezira' }, audience)).toBe(true);
        expect(audienceMatches({ roles: ['states_manager'], assignedState: 'Khartoum' }, audience)).toBe(false);
    });

    it('a locality manager hears about their own locality only', () => {
        expect(audienceMatches({ role: 'locality_manager', assignedState: 'Gezira', assignedLocality: 'Al Kamlin' }, audience)).toBe(true);
        expect(audienceMatches({ role: 'locality_manager', assignedState: 'Gezira', assignedLocality: 'Al Hasahisa' }, audience)).toBe(false);
    });

    it('facilitators, plain users and federal managers get no item one by one', () => {
        for (const role of ['facilitator', 'user', 'federal_manager', 'super_user']) {
            expect(userAudienceKeys([role], 'Gezira', 'Al Kamlin')).toEqual([]);
            expect(audienceMatches({ roles: [role], assignedState: 'Gezira', assignedLocality: 'Al Kamlin' }, audience)).toBe(false);
        }
    });

    it('federal managers and super users get the summary', () => {
        expect(receivesSummary(['federal_manager'])).toBe(true);
        expect(receivesSummary(['super_user'])).toBe(true);
        expect(receivesSummary(['states_manager', 'facilitator'])).toBe(false);
    });

    it('the bell and the push use the same keys', () => {
        const user = { roles: ['states_manager', 'locality_manager'], assignedState: 'Gezira', assignedLocality: 'Al Kamlin' };
        expect(scope.userAudienceKeys(user)).toEqual(userAudienceKeys(user.roles, user.assignedState, user.assignedLocality));
    });
});

describe('which site shows it', () => {
    it('regular facility, mentorship and course notifications stay off ch-sudan and EmONC', () => {
        const n = { targetUser: 'scoped', sites: ['main'], actionView: 'childHealthServices' };
        expect(shownOnSite(n, 'main')).toBe(true);
        expect(shownOnSite(n, 'ch')).toBe(false);
        expect(shownOnSite(n, 'emonc')).toBe(false);
    });

    it('an EmONC course is shown on the EmONC site too', () => {
        expect(shownOnSite({ sites: ['main', 'emonc'] }, 'emonc')).toBe(true);
        expect(shownOnSite({ sites: ['main', 'emonc'] }, 'ch')).toBe(false);
    });

    it('older notifications about the regular modules are hidden on the other sites', () => {
        expect(shownOnSite({ targetUser: 'managers_and_super_users', actionView: 'courses' }, 'ch')).toBe(false);
        expect(shownOnSite({ targetUser: 'all', title: 'Hello' }, 'ch')).toBe(true);
    });

    it('a push token without a site counts as the main app', () => {
        expect(scope.tokenSite({})).toBe('main');
        expect(scope.tokenSite({ fcmTokenSite: 'emonc' })).toBe('emonc');
        expect(scope.cleanSites(['bogus'])).toEqual(['main']);
    });
});

describe('the push function accepts only audience keys', () => {
    it('drops anything else', () => {
        expect(scope.cleanAudience(['state:Gezira', 'all', 42, 'locality:Gezira|Al Kamlin'])).toEqual(['state:Gezira', 'locality:Gezira|Al Kamlin']);
        expect(scope.statesOf(['state:Gezira', 'locality:Khartoum|Bahri'])).toEqual(['Gezira', 'Khartoum']);
    });
});

describe('the federal daily summary', () => {
    it('counts the day by kind and state', () => {
        const digest = scope.buildDigest([
            { targetUser: 'scoped', category: 'facility', states: ['Gezira'] },
            { targetUser: 'scoped', category: 'facility', states: ['Gezira'] },
            { targetUser: 'scoped', category: 'mentorship', states: ['Khartoum'] },
            { targetUser: 'all', category: 'facility' },
        ]);
        expect(digest.title).toBe('Daily summary: 3 new or updated items');
        expect(digest.message).toBe('Facilities: 2 (Gezira 2)\nVisit reports: 1 (Khartoum 1)');
    });

    it('sends nothing on a quiet day', () => {
        expect(scope.buildDigest([{ targetUser: 'all' }])).toBeNull();
    });
});

describe('a push is shown by the device even while the app is closed', () => {
    const msg = scope.buildPushMessage({ title: 'T', body: 'B', tokens: ['a'], data: { actionView: 'courses', n: 5 } });

    it('carries a notification part, not data only', () => {
        expect(msg.notification).toEqual({ title: 'T', body: 'B' });
        expect(msg.data).toEqual({ actionView: 'courses' });
    });

    it('is high priority on the app channel, and kept 28 days on every platform', () => {
        expect(msg.android.priority).toBe('high');
        expect(msg.android.notification.channelId).toBe('default');
        expect(msg.android.ttl).toBe(28 * 24 * 3600 * 1000);
        expect(msg.apns.headers['apns-priority']).toBe('10');
        expect(Number(msg.apns.headers['apns-expiration'])).toBeGreaterThan(Date.now() / 1000 + 27 * 24 * 3600);
        expect(msg.webpush.headers).toEqual({ Urgency: 'high', TTL: String(28 * 24 * 3600) });
    });

    it('spots tokens of devices that no longer have the app', () => {
        const response = { responses: [
            { success: true },
            { success: false, error: { code: 'messaging/registration-token-not-registered' } },
            { success: false, error: { code: 'messaging/internal-error' } },
        ] };
        expect(scope.deadTokens(['a', 'b', 'c'], response)).toEqual(['b']);
    });
});

describe('the allow-notifications prompt', () => {
    it('shows only when notifications are not allowed', async () => {
        const { shouldAskForNotifications } = await import('../src/components/NotificationPermissionPrompt.jsx');
        expect(shouldAskForNotifications('denied', false)).toBe(true);
        expect(shouldAskForNotifications('prompt', false)).toBe(true);
        expect(shouldAskForNotifications('granted', false)).toBe(false);
        expect(shouldAskForNotifications('unsupported', false)).toBe(false);
        expect(shouldAskForNotifications('unknown', false)).toBe(false);
        expect(shouldAskForNotifications('denied', true)).toBe(false);
    });
});
