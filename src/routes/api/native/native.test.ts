import { createServer as createHttpServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer as createViteServer, type ViteDevServer } from 'vite';
import { sveltekit } from '@sveltejs/kit/vite';

/**
 * The native app's endpoints, asked the way the app asks: over HTTP, through
 * SvelteKit and hooks.server.ts, with nothing but the cookies it was given.
 *
 * The unit tests beside this file call the handlers directly. That skips the
 * parts these endpoints lean on: the page modules they import, the session
 * and the active account read by the hook, the `x-signed-out` mark, the
 * cross-site check. So this boots the real app in a Vite dev server, as
 * src/routes/form-actions.test.ts does, with a mail server that has four
 * folders and no mail.
 */

const root = join(import.meta.dirname, '..', '..', '..', '..');

const savedEnv = {
	WEBMAIL_SECRET: process.env.WEBMAIL_SECRET,
	ORIGIN: process.env.ORIGIN,
	DATABASE_PATH: process.env.DATABASE_PATH
};

let vite: ViteDevServer;
let http: Server;
let mail: Server;
let base = '';
let mailBase = '';

const MAILBOXES = [
	{ id: 'in', name: 'Inbox', role: 'inbox', parentId: null, sortOrder: 0, totalEmails: 0, unreadEmails: 0 },
	{ id: 'ar', name: 'Archive', role: 'archive', parentId: null, sortOrder: 0, totalEmails: 0, unreadEmails: 0 },
	{ id: 'tr', name: 'Trash', role: 'trash', parentId: null, sortOrder: 0, totalEmails: 0, unreadEmails: 0 },
	{ id: 'pr', name: 'Projects', role: null, parentId: null, sortOrder: 0, totalEmails: 0, unreadEmails: 0 }
];

/** A JMAP server with those folders, where every list is empty and every change is accepted. */
function answer(name: string, args: { create?: Record<string, unknown> }): unknown {
	if (name === 'Mailbox/get') return { list: MAILBOXES, notFound: [], state: 's' };
	if (name.endsWith('/get')) return { list: [], notFound: [], state: 's' };
	if (name.endsWith('/query')) return { ids: [], total: 0, position: 0, queryState: 's' };
	if (name.endsWith('/set')) {
		const created = Object.fromEntries(Object.keys(args.create ?? {}).map((key) => [key, { id: `new-${key}` }]));
		return { created, updated: {}, destroyed: [], newState: 's' };
	}
	return {};
}

function startMailServer(): Promise<Server> {
	const server = createHttpServer((req, res) => {
		const chunks: Buffer[] = [];
		req.on('data', (chunk) => chunks.push(chunk));
		req.on('end', () => {
			res.setHeader('content-type', 'application/json');
			if (!req.headers.authorization) {
				res.statusCode = 401;
				res.end('{}');
			} else if (req.method === 'GET' && req.url === '/jmap/session') {
				res.end(JSON.stringify({ primaryAccounts: { 'urn:ietf:params:jmap:mail': 'a1' }, accounts: {}, capabilities: {}, state: 's' }));
			} else if (req.method === 'POST') {
				const { methodCalls } = JSON.parse(Buffer.concat(chunks).toString() || '{"methodCalls":[]}') as {
					methodCalls: [string, { create?: Record<string, unknown> }, string][];
				};
				res.end(JSON.stringify({ methodResponses: methodCalls.map(([name, args, tag]) => [name, answer(name, args), tag]), sessionState: 's' }));
			} else {
				res.statusCode = 404;
				res.end('{}');
			}
		});
	});
	return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

beforeAll(async () => {
	process.env.WEBMAIL_SECRET ??= 'native-endpoints-test-secret-0123456789abcdef';
	delete process.env.ORIGIN;
	// Its own database: the first-run setup below must be the first.
	process.env.DATABASE_PATH = join(mkdtempSync(join(tmpdir(), 'zajel-native-')), 'test.db');
	mail = await startMailServer();
	mailBase = `http://127.0.0.1:${(mail.address() as AddressInfo).port}`;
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
	await new Promise((resolve) => mail?.close(resolve));
	for (const [key, value] of Object.entries(savedEnv)) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
});

/** The cookies the app holds: it keeps what `Set-Cookie` gives it and sends that back. */
const cookies = new Map<string, string>();

function keep(res: Response) {
	for (const line of res.headers.getSetCookie()) {
		const [, name, value] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
		if (!name) continue;
		if (value === '' || /max-age=0/i.test(line)) cookies.delete(name);
		else cookies.set(name, value);
	}
}

/** A request as the app makes it: no Origin, JSON both ways. */
async function call(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) {
	const res = await fetch(base + path, {
		method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
		redirect: 'manual',
		headers: {
			accept: 'application/json',
			...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
			...(cookies.size ? { cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; ') } : {}),
			...init.headers
		},
		body: init.body === undefined ? undefined : JSON.stringify(init.body)
	});
	keep(res);
	const text = await res.text();
	let body: Record<string, unknown> = {};
	try {
		body = JSON.parse(text) as Record<string, unknown>;
	} catch {
		// Not JSON: the tests that care check the status.
	}
	return { status: res.status, body, headers: res.headers };
}

/** A form post, for the first-run setup, which is the web's job. */
async function form(path: string, fields: Record<string, string>) {
	const res = await fetch(base + path, {
		method: 'POST',
		redirect: 'manual',
		headers: {
			origin: base,
			accept: 'text/html',
			'content-type': 'application/x-www-form-urlencoded',
			...(cookies.size ? { cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; ') } : {})
		},
		body: new URLSearchParams(fields)
	});
	keep(res);
	await res.body?.cancel();
	return res;
}

const EMAIL = 'me@example.test';
const PASSWORD = 'correct horse battery';

describe('the native app’s endpoints, through SvelteKit', () => {
	it('answers a ping before anything is set up, and says so', async () => {
		const { status, body, headers } = await call('/api/native/ping');
		expect(status).toBe(200);
		expect(body).toEqual({ app: 'zajel-mail', native: 1, setup: false, signedIn: false });
		expect(headers.get('cache-control')).toBe('no-store');
	}, 60_000);

	it('signs in with the password the web login takes, and only that one', async () => {
		expect((await form('/setup?/create', { email: EMAIL, password: PASSWORD, confirm: PASSWORD })).status).toBe(303);
		cookies.clear();

		const wrong = await call('/api/native/login', { body: { email: EMAIL, password: 'not this one' } });
		expect(wrong.status).toBe(401);
		expect(wrong.body.error).toBe('Invalid email or password');
		expect(cookies.has('session')).toBe(false);

		const right = await call('/api/native/login', { body: { email: EMAIL, password: PASSWORD } });
		expect(right.status).toBe(200);
		expect(right.body).toEqual({ signedIn: true });
		expect(right.headers.getSetCookie().find((c) => c.startsWith('session='))).toMatch(/HttpOnly; Secure; SameSite=Strict/);

		expect((await call('/api/native/ping')).body).toMatchObject({ setup: true, signedIn: true });
	}, 60_000);

	it('says a mail account has to be linked first, for the shell and every page under it', async () => {
		for (const path of ['shell', 'inbox', 'flagged', 'search?q=x', 'folder/pr', 'settings', 'settings/inbox-tabs', 'settings/out-of-office', 'reauth']) {
			const { status, body } = await call(`/api/native/${path}`);
			expect(status, path).toBe(409);
			expect(body.needs, path).toBe('setup');
		}
	}, 60_000);

	it('gives the shell and the lists once an account is linked', async () => {
		const linked = await form('/setup?/link', { email: EMAIL, password: 'mail password', serverUrl: mailBase });
		expect(linked.status).toBe(303);

		const shell = await call('/api/native/shell');
		expect(shell.status).toBe(200);
		expect(shell.body).toMatchObject({ userEmail: EMAIL, accountId: 'a1', conversations: true });
		expect((shell.body.mailboxes as { id: string }[]).map((m) => m.id)).toContain('in');
		expect(shell.body.accounts).toMatchObject([{ email: EMAIL, needsReauth: false }]);

		const inbox = await call('/api/native/inbox?shell=1');
		expect(inbox.status).toBe(200);
		expect(inbox.body).toMatchObject({ emails: [], total: 0, mailboxId: 'in', page: 1, totalPages: 1 });
		expect((inbox.body.shell as { userEmail: string }).userEmail).toBe(EMAIL);

		const folder = await call('/api/native/folder/pr');
		expect(folder.body).toMatchObject({ emails: [], mailboxId: 'pr', mailboxName: 'Projects', scheduled: [] });
		expect(folder.body.shell).toBeUndefined();

		expect((await call('/api/native/flagged')).body).toMatchObject({ emails: [], total: 0, reminders: [] });
		expect((await call('/api/native/search?q=from%3Asam')).body).toMatchObject({ raw: 'from:sam', emails: [], total: 0 });
		// Past the end: the last page there is.
		expect((await call('/api/native/inbox?page=7')).body).toMatchObject({ page: 1, totalPages: 1 });
	}, 60_000);

	it('gives the settings pages their data', async () => {
		const settings = await call('/api/native/settings');
		expect(settings.status).toBe(200);
		expect(settings.body).toMatchObject({ theme: 'dark', undoSendSeconds: expect.any(Number), conversations: true });

		const tabs = await call('/api/native/settings/inbox-tabs');
		expect(tabs.body.jevAccounts).toMatchObject([{ email: EMAIL, isActive: true, inboxTabs: false, pins: [] }]);

		const away = await call('/api/native/settings/out-of-office');
		expect(away.body).toMatchObject({ autoReply: { enabled: false }, sent: [], multipleAccounts: false });

		expect((await call('/api/native/reauth')).body).toEqual({ required: false });
	}, 60_000);

	it('refuses a write that names another site, like the rest of the API', async () => {
		const res = await call('/api/native/logout', { method: 'POST', headers: { origin: 'https://elsewhere.example' } });
		expect(res.status).toBe(403);
		expect((await call('/api/native/ping')).body.signedIn).toBe(true);
	}, 60_000);

	it('signs out, after which every answer is a 401 marked as signed out', async () => {
		const out = await call('/api/native/logout', { method: 'POST' });
		expect(out.status).toBe(200);
		expect(out.body).toEqual({ success: true });
		expect(cookies.has('session')).toBe(false);

		for (const path of ['shell', 'inbox', 'settings', 'settings/out-of-office', 'reauth']) {
			const { status, body, headers } = await call(`/api/native/${path}`);
			expect(status, path).toBe(401);
			expect(body.message, path).toBe('Not signed in');
			expect(headers.get('x-signed-out'), path).toBe('1');
		}
		expect((await call('/api/native/reauth', { body: { password: 'x' } })).status).toBe(401);
	}, 60_000);
});
