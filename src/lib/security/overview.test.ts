import { describe, expect, it } from 'vitest';
import { checking, known, summary, unknown } from './overview';

const value = (rows: ReturnType<typeof summary>, id: string) => rows.find((r) => r.id === id)!;

describe('the account protection summary', () => {
	it('says Checking while the answers are on their way, never On', () => {
		const rows = summary({ totp: checking(), passkeys: checking(), passkeySupported: true, sessions: checking() });
		expect(rows.map((r) => r.value)).toEqual(['Checking…', 'Checking…', 'Checking…', 'Checking…']);
		expect(rows.every((r) => r.tone === 'neutral')).toBe(true);
	});

	it('says Unknown when the server didn’t answer', () => {
		const rows = summary({ totp: unknown(), passkeys: unknown(), passkeySupported: true, sessions: unknown() });
		expect(rows.map((r) => r.value)).toEqual(['Unknown', 'Unknown', 'Unknown', 'Unknown']);
	});

	it('reports a configured account', () => {
		const rows = summary({ totp: known({ enabled: true, recoveryCodesLeft: 8 }), passkeys: known(2), passkeySupported: true, sessions: known(3) });
		expect(value(rows, 'two-factor')).toMatchObject({ value: 'On (authenticator app)', tone: 'good' });
		expect(value(rows, 'recovery')).toMatchObject({ value: '8 left', tone: 'good' });
		expect(value(rows, 'passkeys')).toMatchObject({ value: '2 set up' });
		expect(value(rows, 'devices')).toMatchObject({ value: '3 devices', href: '#sessions' });
	});

	it('reports an unconfigured account, and recovery codes as unavailable without two-factor', () => {
		const rows = summary({ totp: known({ enabled: false, recoveryCodesLeft: 0 }), passkeys: known(0), passkeySupported: false, sessions: known(1) });
		expect(value(rows, 'two-factor')).toMatchObject({ value: 'Off', tone: 'attention' });
		expect(value(rows, 'recovery').value).toBe('Not available while two-factor is off');
		expect(value(rows, 'passkeys').value).toContain('this browser can’t add one');
		expect(value(rows, 'devices').value).toBe('This device only');
	});

	it('flags running out of recovery codes, and only ever counts them', () => {
		const at = (left: number) => summary({ totp: known({ enabled: true, recoveryCodesLeft: left }), passkeys: known(0), passkeySupported: true, sessions: known(1) });
		expect(value(at(0), 'recovery')).toMatchObject({ value: 'None left: make new ones', tone: 'attention' });
		expect(value(at(2), 'recovery').tone).toBe('attention');
	});
});
