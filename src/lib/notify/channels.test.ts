import { describe, expect, it } from 'vitest';
import { browserChannel, deviceKind, pushChannel, telegramChannel } from './channels';

describe('browserChannel', () => {
	it('says Blocked when the browser refused, whatever the account wants', () => {
		expect(browserChannel({ accountOn: true, support: 'supported', permission: 'denied' }).state).toBe('blocked');
		expect(browserChannel({ accountOn: false, support: 'supported', permission: 'denied' }).state).toBe('blocked');
	});

	it('tells the account’s choice apart from the device’s permission', () => {
		expect(browserChannel({ accountOn: false, support: 'supported', permission: 'granted' }).state).toBe('off');
		expect(browserChannel({ accountOn: true, support: 'supported', permission: 'default' }).state).toBe('ask');
		expect(browserChannel({ accountOn: true, support: 'supported', permission: 'granted' }).state).toBe('on');
	});

	it('says Unavailable where it can’t be done, with the iPhone way round it', () => {
		expect(browserChannel({ accountOn: true, support: 'unsupported', permission: 'default' }).state).toBe('unavailable');
		const ios = browserChannel({ accountOn: true, support: 'needs-home-screen', permission: 'default' });
		expect(ios.state).toBe('unavailable');
		expect(ios.reason).toContain('Home Screen');
	});
});

describe('pushChannel', () => {
	it('covers each state', () => {
		const base = { accountOn: true, pushAvailable: true, permission: 'granted' as const, subscribed: true };
		expect(pushChannel(base).state).toBe('on');
		expect(pushChannel({ ...base, subscribed: false }).state).toBe('off');
		expect(pushChannel({ ...base, accountOn: false }).state).toBe('off');
		expect(pushChannel({ ...base, permission: 'denied' }).state).toBe('blocked');
		expect(pushChannel({ ...base, pushAvailable: false }).state).toBe('unavailable');
	});
});

describe('telegramChannel', () => {
	it('says Paused for a paused chat, Off unlinked, Unavailable unconfigured', () => {
		expect(telegramChannel({ configured: true, linked: true, paused: true }).state).toBe('paused');
		expect(telegramChannel({ configured: true, linked: true, paused: false }).state).toBe('on');
		expect(telegramChannel({ configured: true, linked: false, paused: false }).state).toBe('off');
		expect(telegramChannel({ configured: false, linked: false, paused: false }).state).toBe('unavailable');
	});
});

describe('deviceKind', () => {
	it('tells phones, computers and unknown devices apart', () => {
		expect(deviceKind('Safari on iOS')).toBe('phone');
		expect(deviceKind('Chrome on Android')).toBe('phone');
		expect(deviceKind('Firefox on Windows')).toBe('desktop');
		expect(deviceKind('Unknown device')).toBe('unknown');
	});
});
