import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fail, redirect, type RequestEvent } from '@sveltejs/kit';

const layout = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../../(app)/+layout.server', () => ({ load: layout.load }));

import { answerAction, answerList, answerLoad, doneUnlessSentAway, shell } from './bridge';

const SHELL = { mailboxes: [{ id: 'inbox', role: 'inbox' }], accounts: [] };

function request(path = '/api/native/inbox', init?: RequestInit): RequestEvent {
	const url = new URL(`http://localhost${path}`);
	return { url, request: new Request(url, init), locals: { user: { id: 'u1' } }, cookies: {} } as unknown as RequestEvent;
}

async function read(res: Response) {
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

beforeEach(() => {
	layout.load.mockReset();
	layout.load.mockResolvedValue(SHELL);
});

describe('a page load, for the app', () => {
	it('answers with what the load returns, the shell as its parent', async () => {
		const event = request();
		const res = await answerLoad(event, (parent) => ({ first: parent.mailboxes[0].id }));
		expect(await read(res)).toEqual({ status: 200, body: { first: 'inbox' } });
	});

	it('adds the shell when asked, so a list and its unread counts arrive together', async () => {
		const res = await answerLoad(request('/api/native/inbox?shell=1'), () => ({ emails: [] }));
		expect((await read(res)).body).toEqual({ emails: [], shell: SHELL });
	});

	it('loads the shell once per request, however many loads ask for their parent', async () => {
		const event = request();
		await Promise.all([shell(event), shell(event)]);
		await answerLoad(event, () => ({}));
		expect(layout.load).toHaveBeenCalledTimes(1);
	});

	it('hands the layout load the request itself, so it reads the same session and cookies', async () => {
		const event = request();
		await shell(event);
		expect(layout.load.mock.calls[0][0]).toMatchObject({ locals: event.locals, cookies: event.cookies });
	});

	it.each([
		['/login', 401, undefined],
		['/setup', 409, 'setup'],
		['/reauth', 409, 'reauth']
	])('turns the layout’s redirect to %s into a %i', async (location, status, needs) => {
		layout.load.mockImplementation(() => redirect(303, location));
		const run = vi.fn();
		const res = await answerLoad(request(), run);
		const { body } = await read(res);
		expect(res.status).toBe(status);
		expect(body.needs).toBe(needs);
		// The layout decides first, as it does for a page: the page's own load never runs.
		expect(run).not.toHaveBeenCalled();
	});

	it('leaves any other failure to SvelteKit', async () => {
		layout.load.mockRejectedValue(new Error('mail server down'));
		await expect(answerLoad(request(), () => ({}))).rejects.toThrow('mail server down');
	});
});

describe('a message list, for the app', () => {
	it('runs the page’s load on the request’s address and route parameters', async () => {
		const load = vi.fn(async ({ url, params, parent }) => ({
			page: Number(url.searchParams.get('page')),
			folder: params.id,
			inbox: (await parent()).mailboxes[0].id
		}));
		const event = { ...request('/api/native/folder/f1?page=2'), params: { id: 'f1' } } as unknown as RequestEvent;
		const res = await answerList(event, load);
		expect((await read(res)).body).toEqual({ page: 2, folder: 'f1', inbox: 'inbox' });
	});

	it('answers with the last page there is when asked for one past it', async () => {
		const load = vi.fn(({ url }: { url: URL }) => {
			const page = Number(url.searchParams.get('page'));
			if (page > 3) {
				const clamped = new URL(url);
				clamped.searchParams.set('page', '3');
				redirect(303, clamped.pathname + clamped.search);
			}
			return { page, totalPages: 3 };
		});
		const res = await answerList(request('/api/native/inbox?page=9&category=updates'), load);
		expect((await read(res)).body).toEqual({ page: 3, totalPages: 3 });
		expect(load.mock.calls[1][0].url.searchParams.get('category')).toBe('updates');
	});

	it('still reads a redirect elsewhere as being sent away', async () => {
		const res = await answerList(request(), () => redirect(303, '/login'));
		expect(res.status).toBe(401);
	});
});

describe('a form action, for the app', () => {
	const done = () => new Response('done');

	it('gives the action the named fields of the JSON body as a form, and nothing else', async () => {
		const action = vi.fn(async ({ request }: { request: Request }) => {
			const form = await request.formData();
			return { fields: [...form.keys()], email: form.get('email'), agent: request.headers.get('user-agent') };
		});
		const event = request('/api/native/login', {
			method: 'POST',
			headers: { 'user-agent': 'Zajel iOS' },
			body: JSON.stringify({ email: 'me@example.test', password: 'secret', admin: 'yes', code: 7 })
		});
		const res = await answerAction(event, action, ['email', 'password', 'code'], done);
		expect((await read(res)).body).toEqual({ fields: ['email', 'password'], email: 'me@example.test', agent: 'Zajel iOS' });
	});

	it('keeps the status and the data of a fail()', async () => {
		const res = await answerAction(request(), () => fail(429, { error: 'Too many attempts' }), [], done);
		expect(await read(res)).toEqual({ status: 429, body: { error: 'Too many attempts' } });
	});

	it('reads a redirect as done', async () => {
		const res = await answerAction(request(), () => redirect(303, '/inbox'), [], done);
		expect(await res.text()).toBe('done');
	});

	it('treats a body that is not JSON as an empty form', async () => {
		const action = vi.fn(async ({ request }: { request: Request }) => ({ count: [...(await request.formData()).keys()].length }));
		const res = await answerAction(request('/api/native/login', { method: 'POST', body: 'email=x' }), action, ['email'], done);
		expect((await read(res)).body).toEqual({ count: 0 });
	});

	it('tells an action’s "done" from being sent to sign in or set up', async () => {
		expect((await read(doneUnlessSentAway('/inbox'))).body).toEqual({ success: true });
		expect(doneUnlessSentAway('/login').status).toBe(401);
		expect((await read(doneUnlessSentAway('/setup'))).body.needs).toBe('setup');
	});
});
