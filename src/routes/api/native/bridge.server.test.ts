import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fail, isHttpError, redirect, type RequestEvent } from '@sveltejs/kit';

const shell = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../../(app)/+layout.server', () => ({ load: shell.load }));

import { appShell, jsonFields, loadJson, runAction } from './bridge.server';

const user = { id: 'u1', email: 'me@example.test' };

function event(path = '/api/native/inbox', locals: Record<string, unknown> = { user }): RequestEvent {
	const url = new URL(`http://localhost${path}`);
	return {
		locals,
		url,
		params: {},
		cookies: { get: () => undefined, set: vi.fn(), delete: vi.fn() },
		request: new Request(url, { method: 'POST', headers: { 'user-agent': 'Zajel iOS', 'content-type': 'application/json' } }),
		getClientAddress: () => '203.0.113.7'
	} as unknown as RequestEvent;
}

type Loaded = { url: URL; parent: () => Promise<Record<string, unknown>> };

/** The status an endpoint answers with, thrown or returned. */
async function status(run: () => Promise<Response>): Promise<number> {
	try {
		return (await run()).status;
	} catch (thrown) {
		if (isHttpError(thrown)) return thrown.status;
		throw thrown;
	}
}

beforeEach(() => {
	shell.load.mockReset().mockResolvedValue({ mailboxes: [{ id: 'inbox', role: 'inbox' }] });
});

describe('a load as JSON', () => {
	it('answers with the load’s own data, given the app layout’s as its parent', async () => {
		const load = vi.fn(async ({ parent }: Loaded) => ({ total: 3, first: (await parent()).mailboxes }));
		const res = await loadJson(event(), load);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ total: 3, first: [{ id: 'inbox', role: 'inbox' }] });
	});

	it('loads the app layout once for a request, however often it is asked for', async () => {
		const e = event();
		await loadJson(e, async ({ parent }: Loaded) => ({ ...(await parent()), ...(await parent()) }));
		await appShell(e);
		expect(shell.load).toHaveBeenCalledTimes(1);
	});

	it('is 401 without a session, before anything is loaded', async () => {
		const load = vi.fn();
		expect(await status(() => loadJson(event('/api/native/inbox', {}), load))).toBe(401);
		expect(load).not.toHaveBeenCalled();
		expect(shell.load).not.toHaveBeenCalled();
	});

	it.each([
		['/setup', 'setup'],
		['/reauth', 'reauth']
	])('says what is needed when the app layout sends the browser to %s', async (location, needs) => {
		shell.load.mockImplementation(() => redirect(303, location));
		const load = vi.fn();
		const res = await loadJson(event(), load);
		expect(res.status).toBe(409);
		expect((await res.json()).needs).toBe(needs);
		// The page's own load never ran on a mail account that can't be read.
		expect(load).not.toHaveBeenCalled();
	});

	it('is 401 when a load sends the browser to sign in', async () => {
		expect(await status(() => loadJson(event(), () => redirect(303, '/login')))).toBe(401);
	});

	it('loads the last page for a page past it, as the browser would after the redirect', async () => {
		const load = vi.fn(async ({ url }: Loaded) => {
			if (url.searchParams.get('page') === '9') redirect(303, '/api/native/inbox?page=2');
			return { page: Number(url.searchParams.get('page')) };
		});
		const res = await loadJson(event('/api/native/inbox?page=9'), load);
		expect(await res.json()).toEqual({ page: 2 });
		expect(load).toHaveBeenCalledTimes(2);
	});

	it('does not follow a load round in a circle, or to another page', async () => {
		const circle = () => redirect(303, '/api/native/inbox?page=2');
		await expect(loadJson(event(), circle)).rejects.toMatchObject({ status: 303 });
		await expect(loadJson(event(), () => redirect(303, '/calendar'))).rejects.toMatchObject({ location: '/calendar' });
	});

	it('leaves the app layout out for a page that reads nothing from the mail server', async () => {
		const res = await loadJson(event(), () => ({ enabled: false }), { shell: false });
		expect(await res.json()).toEqual({ enabled: false });
		expect(shell.load).not.toHaveBeenCalled();
	});
});

describe('a form action from JSON', () => {
	it('posts the fields as the form would, with the request’s own headers', async () => {
		let seen: { fields: Record<string, string>; agent: string | null; ip: string } | undefined;
		const action = async (e: RequestEvent) => {
			const form = await e.request.formData();
			seen = {
				fields: Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)])),
				agent: e.request.headers.get('user-agent'),
				ip: e.getClientAddress()
			};
			return { ok: true };
		};
		const outcome = await runAction(event(), action as never, { email: 'me@example.test', password: 'p&=ß w' });
		expect(seen).toEqual({
			fields: { email: 'me@example.test', password: 'p&=ß w' },
			agent: 'Zajel iOS',
			ip: '203.0.113.7'
		});
		expect(outcome).toEqual({ status: 200, data: { ok: true } });
	});

	it('keeps a refused form’s status and data', async () => {
		const outcome = await runAction(event(), (() => fail(429, { error: 'Too many attempts' })) as never);
		expect(outcome).toEqual({ status: 429, data: { error: 'Too many attempts' } });
	});

	it('reports where the form sent the browser', async () => {
		expect(await runAction(event(), (() => redirect(303, '/inbox')) as never)).toEqual({ redirect: '/inbox' });
	});

	it('takes only the named fields from the body, and only strings', async () => {
		const request = new Request('http://localhost/', {
			method: 'POST',
			body: JSON.stringify({ email: 'me@example.test', password: ['x'], extra: 'no' })
		});
		expect(await jsonFields(request, ['email', 'password'])).toEqual({ email: 'me@example.test' });
		const broken = new Request('http://localhost/', { method: 'POST', body: '{' });
		expect(await jsonFields(broken, ['email'])).toEqual({});
	});
});
