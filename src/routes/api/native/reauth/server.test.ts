import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';

const mocks = vi.hoisted(() => ({ getAccount: vi.fn(), reauthAccount: vi.fn() }));
vi.mock('$lib/jmap/client', () => ({ JMAPAuthError: class JMAPAuthError extends Error {} }));
vi.mock('$lib/server/auth/accounts', () => ({
	describeLinkError: () => 'Can’t reach the mail server',
	getAccount: mocks.getAccount,
	reauthAccount: mocks.reauthAccount
}));
vi.mock('../../../(app)/+layout.server', () => ({ load: vi.fn() }));

import { JMAPAuthError } from '$lib/jmap/client';
import { POST } from './+server';

const account = { id: 'acct-1', user_id: 'u1', email: 'me@example.test', server_url: 'https://mx.example.test' };

async function reauth(body: unknown) {
	const url = new URL('http://localhost/api/native/reauth');
	const res = await POST({
		request: new Request(url, { method: 'POST', body: JSON.stringify(body) }),
		url,
		locals: { user: { id: 'u1' }, activeAccountId: 'acct-1' },
		cookies: {}
	} as unknown as RequestEvent as never);
	return { status: res.status, body: await res.json() };
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.getAccount.mockReturnValue(account);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('POST /api/native/reauth', () => {
	it('stores a password the mail server takes', async () => {
		expect(await reauth({ password: 'right' })).toEqual({ status: 200, body: { success: true } });
		expect(mocks.reauthAccount).toHaveBeenCalledWith(account, 'right');
	});

	it('says so when the mail server refuses it', async () => {
		mocks.reauthAccount.mockRejectedValue(new JMAPAuthError('no'));
		expect(await reauth({ password: 'wrong' })).toEqual({
			status: 401,
			body: { message: 'The mail server rejected that password' }
		});
	});

	it('says why when the mail server can’t be asked', async () => {
		mocks.reauthAccount.mockRejectedValue(new Error('ECONNREFUSED'));
		expect(await reauth({ password: 'right' })).toEqual({
			status: 500,
			body: { message: 'Can’t reach the mail server' }
		});
	});

	it('is 400 without a password, and asks the mail server nothing', async () => {
		expect((await reauth({})).status).toBe(400);
		expect(mocks.reauthAccount).not.toHaveBeenCalled();
	});

	it('never touches an account that belongs to another login', async () => {
		mocks.getAccount.mockReturnValue({ ...account, user_id: 'someone-else' });
		const { status, body } = await reauth({ password: 'right' });
		expect(status).toBe(409);
		expect(body.needs).toBe('setup');
		expect(mocks.reauthAccount).not.toHaveBeenCalled();
	});
});
