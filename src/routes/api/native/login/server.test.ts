import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';

// The same seams the sign-in page's own tests use: these endpoints must go
// through that page's actions, so its checks and its counting apply here too.
const mocks = vi.hoisted(() => ({
	verifyUserPassword: vi.fn(),
	isLockedOut: vi.fn(),
	isIpLockedOut: vi.fn(),
	recordFailure: vi.fn(),
	recordIpFailure: vi.fn(),
	recordSuccess: vi.fn(),
	createAppSession: vi.fn(() => 'session-1'),
	deleteAppSession: vi.fn(),
	hasSecondFactor: vi.fn(),
	takeMfaAttempt: vi.fn(),
	verifySecondFactorCode: vi.fn(),
	deleteMfaChallenge: vi.fn()
}));
vi.mock('$lib/server/auth/user', () => ({ verifyUserPassword: mocks.verifyUserPassword }));
vi.mock('$lib/server/auth/app-session', () => ({
	createAppSession: mocks.createAppSession,
	deleteAppSession: mocks.deleteAppSession
}));
vi.mock('$lib/server/auth/rate-limit', () => ({
	isLockedOut: mocks.isLockedOut,
	isIpLockedOut: mocks.isIpLockedOut,
	recordFailure: mocks.recordFailure,
	recordIpFailure: mocks.recordIpFailure,
	recordSuccess: mocks.recordSuccess
}));
vi.mock('$lib/server/auth/mfa', () => ({
	createMfaChallenge: () => 'challenge-1',
	deleteMfaChallenge: mocks.deleteMfaChallenge,
	hasSecondFactor: mocks.hasSecondFactor,
	pendingMfaUser: () => null,
	takeMfaAttempt: mocks.takeMfaAttempt,
	totpEnabled: () => true,
	verifySecondFactorCode: mocks.verifySecondFactorCode
}));
vi.mock('$lib/server/auth/passkeys', () => ({ listPasskeys: () => [{ id: 'pk' }] }));
vi.mock('../../(app)/+layout.server', () => ({ load: vi.fn() }));

import { POST as password } from './+server';
import { POST as code } from './code/+server';
import { POST as cancel } from './cancel/+server';
import { POST as logout } from '../logout/+server';

const IP = '203.0.113.7';

function cookieJar(initial: Record<string, string> = {}) {
	const jar = new Map(Object.entries(initial));
	return {
		jar,
		get: (name: string) => jar.get(name),
		set: (name: string, value: string) => jar.set(name, value),
		delete: (name: string) => jar.delete(name)
	};
}

async function post(
	handler: (event: never) => Response | Promise<Response>,
	path: string,
	body: Record<string, unknown>,
	cookies = cookieJar()
) {
	const url = new URL(`http://localhost/api/native/${path}`);
	const event = {
		url,
		request: new Request(url, { method: 'POST', headers: { 'user-agent': 'Zajel iOS' }, body: JSON.stringify(body) }),
		cookies,
		locals: {},
		getClientAddress: () => IP
	} as unknown as RequestEvent;
	const res = await handler(event as never);
	return { status: res.status, body: (await res.json()) as Record<string, unknown>, cookies };
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.isLockedOut.mockReturnValue(false);
	mocks.isIpLockedOut.mockReturnValue(false);
	mocks.verifyUserPassword.mockResolvedValue(undefined);
	mocks.hasSecondFactor.mockReturnValue(false);
});

describe('signing in from the app: the password', () => {
	it('signs in with the session cookie when there is no second step', async () => {
		mocks.verifyUserPassword.mockResolvedValue({ id: 'u1', email: 'me@example.test' });
		const { status, body, cookies } = await post(password, 'login', { email: 'me@example.test', password: 'right' });
		expect(status).toBe(200);
		expect(body).toEqual({ signedIn: true });
		expect(cookies.jar.get('session')).toBe('session-1');
		// The device is named by its own user agent, and counted by its own address.
		expect(mocks.createAppSession).toHaveBeenCalledWith('u1', 'Zajel iOS', IP, false);
	});

	it('asks for the second step, and says which kinds there are', async () => {
		mocks.verifyUserPassword.mockResolvedValue({ id: 'u1', email: 'me@example.test' });
		mocks.hasSecondFactor.mockReturnValue(true);
		const { status, body, cookies } = await post(password, 'login', { email: 'me@example.test', password: 'right' });
		expect(status).toBe(200);
		expect(body).toMatchObject({ secondStep: true, totp: true, passkey: true });
		expect(body.signedIn).toBeUndefined();
		expect(cookies.jar.get('mfa')).toBe('challenge-1');
		expect(cookies.jar.has('session')).toBe(false);
	});

	it('counts a wrong password exactly as the sign-in page does', async () => {
		const { status, body } = await post(password, 'login', { email: 'me@example.test', password: 'nope' });
		expect(status).toBe(401);
		expect(body.error).toBe('Invalid email or password');
		expect(mocks.recordFailure).toHaveBeenCalledWith('me@example.test', IP);
		expect(mocks.recordIpFailure).toHaveBeenCalledWith(IP);
	});

	it('is locked out with the sign-in page, without checking the password', async () => {
		mocks.isIpLockedOut.mockReturnValue(true);
		const { status } = await post(password, 'login', { email: 'me@example.test', password: 'right' });
		expect(status).toBe(429);
		expect(mocks.verifyUserPassword).not.toHaveBeenCalled();
	});

	it('needs both fields, as strings', async () => {
		const { status } = await post(password, 'login', { email: 'me@example.test', password: 12345678 });
		expect(status).toBe(400);
		expect(mocks.verifyUserPassword).not.toHaveBeenCalled();
	});
});

describe('signing in from the app: the code', () => {
	it('signs in, verified, with a right code', async () => {
		mocks.takeMfaAttempt.mockReturnValue('u1');
		mocks.verifySecondFactorCode.mockReturnValue('totp');
		const { body, cookies } = await post(code, 'login/code', { code: '123456' }, cookieJar({ mfa: 'challenge-1' }));
		expect(body).toEqual({ signedIn: true });
		expect(mocks.createAppSession).toHaveBeenCalledWith('u1', 'Zajel iOS', IP, true);
		expect(cookies.jar.get('session')).toBe('session-1');
		expect(cookies.jar.has('mfa')).toBe(false);
	});

	it('counts a wrong code against the login and keeps the second step open', async () => {
		mocks.takeMfaAttempt.mockReturnValue('u1');
		mocks.verifySecondFactorCode.mockReturnValue(null);
		const { status, body } = await post(code, 'login/code', { code: '000000' }, cookieJar({ mfa: 'challenge-1' }));
		expect(status).toBe(401);
		expect(body.secondStep).toBe(true);
		expect(mocks.recordFailure).toHaveBeenCalledWith('second-step:u1', '');
	});

	it('starts over when no second step is waiting', async () => {
		mocks.takeMfaAttempt.mockReturnValue(null);
		const { status, body } = await post(code, 'login/code', { code: '123456' });
		expect(status).toBe(401);
		expect(body.error).toBe('Sign in again');
	});

	it('can be given up', async () => {
		const { status, cookies } = await post(cancel, 'login/cancel', {}, cookieJar({ mfa: 'challenge-1' }));
		expect(status).toBe(200);
		expect(mocks.deleteMfaChallenge).toHaveBeenCalledWith('challenge-1');
		expect(cookies.jar.has('mfa')).toBe(false);
	});
});

describe('signing out from the app', () => {
	it('ends the session on the server and drops the cookie', async () => {
		const { status, body, cookies } = await post(logout, 'logout', {}, cookieJar({ session: 'session-1' }));
		expect(status).toBe(200);
		expect(body).toEqual({ success: true });
		expect(mocks.deleteAppSession).toHaveBeenCalledWith('session-1');
		expect(cookies.jar.has('session')).toBe(false);
	});
});
