import { isActionFailure, isRedirect, json, type RequestEvent } from '@sveltejs/kit';
import { load as appLayoutLoad } from '../../(app)/+layout.server';

/**
 * The native app's way to the pages' own loads and form actions.
 *
 * Signing in, the app shell, the message lists and some settings exist only
 * as page loads and form actions, which answer with HTML, redirects and
 * `fail()`. The endpoints beside this file run those same functions and give
 * their results as JSON, so there is one sign-in, one rate limit and one
 * Inbox query, whoever asks.
 *
 * - What a load returns is the response body.
 * - A redirect to /login is a 401 (hooks.server.ts marks it `x-signed-out`).
 * - A redirect to /setup or /reauth is a 409 that names it in `needs`.
 * - `fail(status, data)` is that status with `data` as the body.
 */

type AppLayoutEvent = Parameters<typeof appLayoutLoad>[0];
type Shell = Exclude<Awaited<ReturnType<typeof appLayoutLoad>>, void>;

/** A load or action is handed the request's own event, with these on top. */
function eventFor<E>(event: RequestEvent, extra: Record<string, unknown>): E {
	return {
		...event,
		depends: () => {},
		untrack: <T>(fn: () => T) => fn(),
		parent: async () => ({}),
		...extra
	} as unknown as E;
}

/** Run a page or layout load as SvelteKit would, on this request. */
export function runLoad<E, T>(
	load: (event: E) => T,
	event: RequestEvent,
	extra: Record<string, unknown> = {}
): T {
	return load(eventFor<E>(event, extra));
}

const shells = new WeakMap<RequestEvent, Promise<Shell>>();

/**
 * The (app) layout's data: mailboxes, labels, accounts and preferences.
 * Loaded once per request, and before any page load, as SvelteKit does, so
 * its redirects (no mail account yet, or one that needs its password again)
 * are the ones that count.
 */
export function shell(event: RequestEvent): Promise<Shell> {
	let loading = shells.get(event);
	if (!loading) {
		loading = Promise.resolve(runLoad<AppLayoutEvent, ReturnType<typeof appLayoutLoad>>(appLayoutLoad, event)).then(
			(data) => data as Shell
		);
		shells.set(event, loading);
	}
	return loading;
}

/** Where a load's redirect was sending the browser, as a JSON answer. */
function redirected(location: string): Response {
	const path = location.split(/[?#]/, 1)[0];
	if (path === '/login') return json({ message: 'Not signed in' }, { status: 401 });
	if (path === '/setup') return json({ message: 'Link a mail account first', needs: 'setup' }, { status: 409 });
	if (path === '/reauth') {
		return json({ message: 'This mail account needs its password again', needs: 'reauth' }, { status: 409 });
	}
	return json({ message: 'Not available', location }, { status: 409 });
}

/**
 * Answer with what `run` returns. `run` is given the shell when the page
 * sits under the (app) layout. `?shell=1` adds the shell to the answer, so a
 * list and the unread counts beside it arrive together.
 */
export async function answerLoad<T>(
	event: RequestEvent,
	run: (parent: Shell) => T | Promise<T>
): Promise<Response> {
	try {
		const parent = await shell(event);
		const data = await run(parent);
		const withShell = event.url.searchParams.get('shell') === '1';
		return json(withShell ? { ...data, shell: parent } : data);
	} catch (thrown) {
		if (isRedirect(thrown)) return redirected(thrown.location);
		throw thrown;
	}
}

/**
 * A message list. Past the last page, the load redirects to the last page
 * there is; that page is the answer, and its `page` says which one it is.
 */
export function answerList<E, T>(event: RequestEvent, load: (event: E) => T | Promise<T>): Promise<Response> {
	return answerLoad(event, async (parent) => {
		const extra = { parent: async () => parent };
		try {
			return await runLoad(load, event, extra);
		} catch (thrown) {
			if (!isRedirect(thrown)) throw thrown;
			const target = new URL(thrown.location, event.url);
			if (target.pathname !== event.url.pathname) throw thrown;
			return await runLoad(load, event, { ...extra, url: target });
		}
	});
}

/** The body the app sent, as the form a page's action reads. */
async function formRequest(event: RequestEvent, fields: readonly string[]): Promise<Request> {
	const sent = (await event.request.json().catch(() => null)) as Record<string, unknown> | null;
	const form = new FormData();
	for (const name of fields) {
		const value = sent?.[name];
		if (typeof value === 'string') form.set(name, value);
	}
	const headers = new Headers();
	const agent = event.request.headers.get('user-agent');
	if (agent) headers.set('user-agent', agent);
	return new Request(event.url, { method: 'POST', headers, body: form });
}

/**
 * Run a form action with the named fields of the JSON body. A redirect means
 * it went through and is answered with `done`; `fail()` keeps its status;
 * anything else the action returns is the body.
 */
export async function answerAction<E>(
	event: RequestEvent,
	action: (event: E) => unknown,
	fields: readonly string[],
	done: (location: string) => Response
): Promise<Response> {
	try {
		const request = await formRequest(event, fields);
		const result = await action(eventFor<E>(event, { request }));
		if (isActionFailure(result)) return json(result.data ?? {}, { status: result.status });
		return json(result ?? {});
	} catch (thrown) {
		if (isRedirect(thrown)) return done(thrown.location);
		throw thrown;
	}
}

/** For an action whose redirect can also mean "sign in" or "set up first". */
export function doneUnlessSentAway(location: string): Response {
	const path = location.split(/[?#]/, 1)[0];
	if (path === '/login' || path === '/setup' || path === '/reauth') return redirected(location);
	return json({ success: true });
}
