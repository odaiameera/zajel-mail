import { describe, expect, it } from 'vitest';
import { PUSH_GENERIC, pushProblemText } from './push-problem';

describe('pushProblemText', () => {
	it('names Brave’s own setting when Brave’s push service refused', () => {
		const text = pushProblemText({ problem: 'push-service', brave: true });
		expect(text).toContain('Use Google services for push messaging');
		expect(text).toContain('restart Brave');
	});

	it('says what to check for each other cause', () => {
		expect(pushProblemText({ problem: 'push-service' })).toContain('push service refused');
		expect(pushProblemText({ problem: 'push-service' })).not.toContain('Brave');
		expect(pushProblemText({ problem: 'no-worker' })).toContain('Reload the page');
		expect(pushProblemText({ problem: 'permission' })).toContain('blocked for this site');
		expect(pushProblemText({ problem: 'unavailable' })).toContain('doesn’t support push');
		expect(pushProblemText({ problem: 'server' })).toContain('server couldn’t register');
	});

	it('falls back to the plain sentence when the cause isn’t known', () => {
		expect(pushProblemText(null)).toBe(PUSH_GENERIC);
		expect(pushProblemText(undefined)).toBe(PUSH_GENERIC);
	});
});
