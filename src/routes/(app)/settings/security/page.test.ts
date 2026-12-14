// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/svelte';

vi.mock('@simplewebauthn/browser', () => ({ browserSupportsWebAuthn: () => true, startRegistration: vi.fn() }));
vi.mock('$lib/auth/step-up', () => ({ fetchWithStepUp: vi.fn() }));

import Page from './+page.svelte';

type Reply = { status: number; body?: unknown } | 'hang' | 'network-error';
let replies: Record<string, Reply>;

beforeEach(() => {
	replies = {
		'/api/auth/totp': { status: 200, body: { enabled: true, recoveryCodesLeft: 7 } },
		'/api/auth/passkeys': { status: 200, body: { passkeys: [{ id: 'p1', name: 'Mac', createdAt: '2026-12-01T00:00:00Z', lastUsedAt: null }] } },
		'/api/auth/sessions': { status: 200, body: { sessions: [{ id: 's1', createdAt: '2026-12-01T00:00:00Z', lastSeenAt: '2026-12-14T00:00:00Z', userAgent: null, ip: null, current: true }] } }
	};
	vi.stubGlobal('fetch', vi.fn(async (url: string) => {
		const reply = replies[url];
		if (reply === 'hang') return new Promise(() => {});
		if (reply === 'network-error' || !reply) throw new TypeError('Failed to fetch');
		return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status });
	}));
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const row = (id: string) => document.querySelector(`[data-protection="${id}"] dd`)?.textContent?.trim();
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('Settings → Security: account protection', () => {
	it('says Checking until the server answers, never On', async () => {
		replies['/api/auth/totp'] = 'hang';
		replies['/api/auth/passkeys'] = 'hang';
		replies['/api/auth/sessions'] = 'hang';
		render(Page);
		await settle();
		expect(row('two-factor')).toBe('Checking…');
		expect(row('recovery')).toBe('Checking…');
		expect(row('passkeys')).toBe('Checking…');
	});

	it('reports a configured account from what the server says', async () => {
		render(Page);
		await vi.waitFor(() => expect(row('two-factor')).toBe('On (authenticator app)'));
		expect(row('recovery')).toBe('7 left');
		expect(row('passkeys')).toBe('1 set up');
		expect(row('devices')).toBe('This device only');
	});

	it('reports an unconfigured account', async () => {
		replies['/api/auth/totp'] = { status: 200, body: { enabled: false, recoveryCodesLeft: 0 } };
		replies['/api/auth/passkeys'] = { status: 200, body: { passkeys: [] } };
		render(Page);
		await vi.waitFor(() => expect(row('two-factor')).toBe('Off'));
		expect(row('recovery')).toBe('Not available while two-factor is off');
		expect(row('passkeys')).toBe('None set up');
	});

	it('says Unknown when an answer fails, rather than guessing', async () => {
		replies['/api/auth/totp'] = { status: 500 };
		replies['/api/auth/passkeys'] = 'network-error';
		render(Page);
		await vi.waitFor(() => expect(row('two-factor')).toBe('Unknown'));
		expect(row('recovery')).toBe('Unknown');
		expect(row('passkeys')).toBe('Unknown');
	});

	it('counts recovery codes and never shows one', async () => {
		render(Page);
		await vi.waitFor(() => expect(row('recovery')).toBe('7 left'));
		expect(document.querySelector('[data-protection]')?.closest('section')?.textContent).not.toMatch(/[a-z0-9]{4}-[a-z0-9]{4}/i);
	});

	it('starts again from Checking when it is drawn for another account', async () => {
		const first = render(Page);
		await vi.waitFor(() => expect(row('two-factor')).toBe('On (authenticator app)'));
		first.unmount();
		replies['/api/auth/totp'] = 'hang';
		render(Page);
		await settle();
		expect(row('two-factor')).toBe('Checking…');
	});
});
