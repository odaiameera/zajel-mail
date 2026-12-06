import { createServer as createHttpServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer as createViteServer, type ViteDevServer } from 'vite';
import { sveltekit } from '@sveltejs/kit/vite';

/**
 * The native endpoints, asked the way the app asks them: through SvelteKit
 * itself, with the hook in front (the origin check, the session, the
 * `x-signed-out` mark) and real cookies, on a scratch database.
 *
 * The unit tests beside this call a handler with a made-up event. They can't
 * see whether a real request event survives being handed to a page's load or
 * action, or what the hook does with the answer; form-actions.test.ts is why
 * that matters.
 *
 * No mail account is linked here, so the mail endpoints answer as they do
 * for a login that hasn't finished setting up.
 */

const root = join(import.meta.dirname, '..', '..', '..', '..');

const savedEnv = { WEBMAIL_SECRET: process.env.WEBMAIL_SECRET, ORIGIN: process.env.ORIGIN };

let vite: ViteDevServer;
let http: Server;
let base = '';

beforeAll(async () => {
	process.env.WEBMAIL_SECRET ??= 'native-endpoints-smoke-test-secret-0123456789abcdef';
	delete process.env.ORIGIN;
	vite = await createViteServer({
		root,
		configFile: false,
		logLevel: 'error',
		mode: 'development',
		plugins: [sveltekit()],
		optimizeDeps: { noDiscovery: true, include: [] },
		ssr: { external: ['better-sqlite3'] },
		server: { middlewareMode: true, hmr: false, watch: null }
	});
	http = createHttpServer(vite.middlewares);
	await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
	base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
}, 120_000);

afterAll(async () => {
	await new Promise((resolve) => http?.close(resolve));
	await vite?.close();
	for (const [key, value] of Object.entries(savedEnv)) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
});

/** `name=value` from a response's Set-Cookie, for the next request. */
function cookieFrom(res: Response, name: string): string | null {
	for (const line of res.headers.getSetCookie()) {
		if (line.startsWith(`${name}=`)) {
			const value = line.slice(name.length + 1).split(';', 1)[0];
			return value ? `${name}=${value}` : null;
		}
	}
	return null;
}

type Answer = { res: Response; body: Record<string, unknown> };

/** A request as the app sends it: JSON, its own cookie, and no Origin. */
async function ask(
	method: 'GET' | 'POST',
	path: string,
	opts: { cookie?: string | null; body?: unknown; origin?: string } = {}
): Promise<Answer> {
	const res = await fetch(base + path, {
		method,
		redirect: 'manual',
		headers: {
			accept: 'application/json',
			'user-agent': 'Zajel/1 (iPhone; iOS 27.0)',
			...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
			...(opts.cookie ? { cookie: opts.cookie } : {}),
			...(opts.origin ? { origin: opts.origin } : {})
		},
		body: method === 'POST' ? JSON.stringify(opts.body ?? {}) : undefined
	});
	const text = await res.text();
	let body: Record<string, unknown> = {};
	try {
		body = JSON.parse(text);
	} catch {
		// Not JSON: the hook's own refusals are plain text.
	}
	return { res, body };
}

const EMAIL = 'native@example.test';
const PASSWORD = 'correct horse battery';

/** Every endpoint that needs a session, and whether it reads the mail server. */
const SIGNED_IN: [path: string, mail: boolean][] = [
	['/api/native/shell', true],
	['/api/native/inbox', true],
	['/api/native/inbox?category=updates&page=2', true],
	['/api/native/folder/abc', true],
	['/api/native/flagged', true],
	['/api/native/search?q=invoice', true],
	['/api/native/email/abc', true],
	['/api/native/email/abc?single=1&load=1', true],
	['/api/native/settings', true],
	['/api/native/settings/inbox-tabs', true],
	['/api/native/settings/out-of-office', false]
];

let session: string | null = null;

describe('native endpoints through SvelteKit', () => {
	it('ping answers before anything is set up, and says so', async () => {
		const { res, body } = await ask('GET', '/api/native/ping');
		expect(res.status).toBe(200);
		expect(body).toEqual({ app: 'zajel-mail', native: 1, ready: false });
	});

	it('ping says ready once the master login exists', async () => {
		const created = await fetch(`${base}/setup?/create`, {
			method: 'POST',
			redirect: 'manual',
			headers: { origin: base, accept: 'text/html', 'content-type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({ email: EMAIL, password: PASSWORD, confirm: PASSWORD })
		});
		expect(created.status).toBe(303);
		await created.body?.cancel();

		const { body } = await ask('GET', '/api/native/ping');
		expect(body.ready).toBe(true);
	}, 60_000);

	it.each(SIGNED_IN)('%s is 401 and marked signed out without a session', async (path) => {
		const { res, body } = await ask('GET', path);
		expect(res.status).toBe(401);
		expect(res.headers.get('x-signed-out')).toBe('1');
		expect(body.message).toBe('Not signed in');
	});

	it('refuses a wrong password with the form’s words, as JSON', async () => {
		const { res, body } = await ask('POST', '/api/native/login', { body: { email: EMAIL, password: 'wrong password' } });
		expect(res.status).toBe(401);
		expect(body).toEqual({ message: 'Invalid email or password' });
		expect(cookieFrom(res, 'session')).toBeNull();

		const empty = await ask('POST', '/api/native/login', { body: {} });
		expect(empty.res.status).toBe(400);
	});

	it('refuses a second step nobody started', async () => {
		const { res, body } = await ask('POST', '/api/native/login/code', { body: { code: '123456' } });
		expect(res.status).toBe(401);
		expect(body).toEqual({ message: 'Sign in again' });
		expect((await ask('POST', '/api/native/login/cancel')).res.status).toBe(200);
	});

	it('refuses a write another site sent, before the endpoint sees it', async () => {
		const { res } = await ask('POST', '/api/native/login', {
			body: { email: EMAIL, password: PASSWORD },
			origin: 'https://elsewhere.example'
		});
		expect(res.status).toBe(403);
		expect(cookieFrom(res, 'session')).toBeNull();
	});

	it('signs in with the right password and sets the session cookie', async () => {
		const { res, body } = await ask('POST', '/api/native/login', { body: { email: EMAIL, password: PASSWORD } });
		expect(res.status).toBe(200);
		expect(body).toEqual({ signedIn: true });
		session = cookieFrom(res, 'session');
		expect(session).toBeTruthy();
		const line = res.headers.getSetCookie().find((c) => c.startsWith('session='));
		expect(line).toMatch(/HttpOnly/i);
		expect(line).toMatch(/Secure/i);
	});

	it('lists the device under the name the app gave', async () => {
		const { res, body } = await ask('GET', '/api/auth/sessions', { cookie: session });
		expect(res.status).toBe(200);
		const current = (body.sessions as { current: boolean; userAgent: string }[]).find((s) => s.current);
		expect(current?.userAgent).toBe('Zajel/1 (iPhone; iOS 27.0)');
	});

	it.each(SIGNED_IN.filter(([, mail]) => mail))(
		'%s says setup is needed while no mail account is linked',
		async (path) => {
			const { res, body } = await ask('GET', path, { cookie: session });
			expect(res.status).toBe(409);
			expect(body.needs).toBe('setup');
			// Signed in all the same: this is not the session ending.
			expect(res.headers.get('x-signed-out')).toBeNull();
		}
	);

	it('answers what reads no mail without a linked account', async () => {
		const { res, body } = await ask('GET', '/api/native/settings/out-of-office', { cookie: session });
		expect(res.status).toBe(200);
		expect(body.autoReply).toMatchObject({ enabled: false });
		expect(body.sent).toEqual([]);
		expect(body.multipleAccounts).toBe(false);
	});

	it('reauth with no account to re-enter says setup is needed', async () => {
		const { res, body } = await ask('POST', '/api/native/reauth', { cookie: session, body: { password: 'x' } });
		expect(res.status).toBe(409);
		expect(body.needs).toBe('setup');
		expect((await ask('POST', '/api/native/reauth', { body: { password: 'x' } })).res.status).toBe(401);
	});

	it('signs out: the session is gone on the server, not just the cookie', async () => {
		const out = await ask('POST', '/api/native/logout', { cookie: session });
		expect(out.res.status).toBe(200);
		expect(out.body).toEqual({ success: true });

		const after = await ask('GET', '/api/native/settings/out-of-office', { cookie: session });
		expect(after.res.status).toBe(401);
		expect(after.res.headers.get('x-signed-out')).toBe('1');
		// Signing out twice is not an error.
		expect((await ask('POST', '/api/native/logout')).res.status).toBe(200);
	});
});
