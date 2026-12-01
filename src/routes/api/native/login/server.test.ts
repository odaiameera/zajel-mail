import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';

/**
 * Signing in from the app goes through the sign-in form's own actions. These
 * mock what the actions call, as login/server.test.ts does, and check that
 * every outcome of the form reaches the app as a status it can read, with the
 * limits counted exactly as for the form.
 */
const mocks = vi.hoisted(() => ({
	verifyUserPassword: vi.fn(),
	isLockedOut: vi.fn(),
	isIpLockedOut: vi.fn(),
	recordFailure: vi.fn(),
	recordIpFailure: vi.fn(),
	recordSuccess: vi.fn(),
	createAppSession: vi.fn((..._args: unknown[]) => 'session-1'),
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
vi.mock('$lib/server/auth/passkeys', () => ({ listPasskeys: () => [] }));
// The bridge imports the app layout for the page loads; signing in never runs it.
vi.mock('../../../(app)/+layout.server', () => ({ load: vi.fn() }));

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
	body: unknown,
	cookies = cookieJar()
) {
	const url = new URL(`http://localhost/api/native/${path}`);
	const res = await handler({
		request: new Request(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json', 'user-agent': 'Zajel/1 (iPhone)' },
			body: JSON.stringify(body)
		}),
		url,
		cookies,
		locals: {},
		getClientAddress: () => IP
	} as unknown as RequestEvent as never);
	return { status: res.status, body: (await res.json()) as Record<string, unknown>, cookies };
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.isLockedOut.mockReturnValue(false);
	mocks.isIpLockedOut.mockReturnValue(false);
	mocks.verifyUserPassword.mockResolvedValue(undefined);
	mocks.hasSecondFactor.mockReturnValue(false);
});

describe('POST /api/native/login', () => {
	it('signs in with the right password: the session cookie, named for the device', async () => {
		mocks.verifyUserPassword.mockResolvedValue({ id: 'u1' });
		const { status, body, cookies } = await post(password, 'login', { email: 'me@example.test', password: 'right' });
		expect(status).toBe(200);
		expect(body).toEqual({ signedIn: true });
		expect(cookies.jar.get('session')).toBe('session-1');
		expect(mocks.createAppSession).toHaveBeenCalledWith('u1', 'Zajel/1 (iPhone)', IP, false);
	});

	it('refuses a wrong password as the form does, and counts it', async () => {
		const { status, body, cookies } = await post(password, 'login', { email: 'me@example.test', password: 'nope' });
		expect(status).toBe(401);
		expect(body).toEqual({ message: 'Invalid email or password' });
		expect(cookies.jar.has('session')).toBe(false);
		expect(mocks.recordFailure).toHaveBeenCalledWith('me@example.test', IP);
		expect(mocks.recordIpFailure).toHaveBeenCalledWith(IP);
	});

	it('is 429 while sign-in is locked, without checking the password', async () => {
		mocks.isLockedOut.mockReturnValue(true);
		const { status, body } = await post(password, 'login', { email: 'me@example.test', password: 'right' });
		expect(status).toBe(429);
		expect(body.message).toMatch(/Too many attempts/);
		expect(mocks.verifyUserPassword).not.toHaveBeenCalled();
	});

	it('is 400 for a body with nothing to check', async () => {
		expect((await post(password, 'login', {})).status).toBe(400);
		expect((await post(password, 'login', { email: ['me@example.test'], password: 1 })).status).toBe(400);
		expect(mocks.verifyUserPassword).not.toHaveBeenCalled();
	});

	it('asks for the second step when the login has one, and starts no session yet', async () => {
		mocks.verifyUserPassword.mockResolvedValue({ id: 'u1' });
		mocks.hasSecondFactor.mockReturnValue(true);
		const { status, body, cookies } = await post(password, 'login', { email: 'me@example.test', password: 'right' });
		expect(status).toBe(200);
		expect(body).toEqual({ signedIn: false, secondStep: true, totp: true, passkey: false });
		expect(cookies.jar.get('mfa')).toBe('challenge-1');
		expect(cookies.jar.has('session')).toBe(false);
		expect(mocks.createAppSession).not.toHaveBeenCalled();
	});
});

describe('POST /api/native/login/code', () => {
	it('signs in with a right code, as a verified session', async () => {
		mocks.takeMfaAttempt.mockReturnValue('u1');
		mocks.verifySecondFactorCode.mockReturnValue('totp');
		const { status, body, cookies } = await post(code, 'login/code', { code: '123456' }, cookieJar({ mfa: 'challenge-1' }));
		expect(status).toBe(200);
		expect(body).toEqual({ signedIn: true });
		expect(cookies.jar.get('session')).toBe('session-1');
		expect(cookies.jar.has('mfa')).toBe(false);
		expect(mocks.createAppSession).toHaveBeenCalledWith('u1', 'Zajel/1 (iPhone)', IP, true);
	});

	it('refuses a wrong code, counts it, and says the step is still waiting', async () => {
		mocks.takeMfaAttempt.mockReturnValue('u1');
		mocks.verifySecondFactorCode.mockReturnValue(null);
		const { status, body, cookies } = await post(code, 'login/code', { code: '000000' }, cookieJar({ mfa: 'challenge-1' }));
		expect(status).toBe(401);
		expect(body).toEqual({ message: 'That code didn’t work', secondStep: true, totp: true, passkey: false });
		expect(cookies.jar.get('mfa')).toBe('challenge-1');
		expect(mocks.recordFailure).toHaveBeenCalledWith('second-step:u1', '');
		expect(mocks.recordIpFailure).toHaveBeenCalledWith(IP);
	});

	it('sends the app back to the password when the step ran out', async () => {
		mocks.takeMfaAttempt.mockReturnValue(null);
		const { status, body } = await post(code, 'login/code', { code: '123456' }, cookieJar({ mfa: 'gone' }));
		expect(status).toBe(401);
		expect(body).toEqual({ message: 'Sign in again' });
	});
});

describe('POST /api/native/login/cancel and /api/native/logout', () => {
	it('gives up a waiting second step', async () => {
		const { status, cookies } = await post(cancel, 'login/cancel', {}, cookieJar({ mfa: 'challenge-1' }));
		expect(status).toBe(200);
		expect(mocks.deleteMfaChallenge).toHaveBeenCalledWith('challenge-1');
		expect(cookies.jar.has('mfa')).toBe(false);
	});

	it('deletes the session on the server and clears its cookie', async () => {
		const { status, body, cookies } = await post(logout, 'logout', {}, cookieJar({ session: 'session-1' }));
		expect(status).toBe(200);
		expect(body).toEqual({ success: true });
		expect(mocks.deleteAppSession).toHaveBeenCalledWith('session-1');
		expect(cookies.jar.has('session')).toBe(false);
	});
});
