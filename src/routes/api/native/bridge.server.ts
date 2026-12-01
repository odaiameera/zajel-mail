/**
 * The native app's way into what the web app only has as page loads and form
 * actions: signing in, the app shell, the message lists, the settings data.
 *
 * Nothing is worked out here. An endpoint under /api/native hands its request
 * to the page's own load or action and this turns what comes back into JSON:
 * a load's data as it is, and the two things only a browser understands, a
 * redirect and a `fail()`, into a status the app can read.
 *
 *   to /login            401 (the hook marks it `x-signed-out` when there is no session)
 *   to /setup, /reauth   409 { needs: 'setup' | 'reauth' }
 *   to its own page      the load again at that address (a page past the last one)
 *   fail(status, data)   that status, with the form's error as { message }
 */
import { error, isActionFailure, isRedirect, json, type RequestEvent } from '@sveltejs/kit';
import { load as appLoad } from '../../(app)/+layout.server';

/** A page's or layout's server load, whichever route it belongs to. */
type Load = (event: never) => unknown;
/** One of a page's form actions. */
type Action = (event: never) => unknown;

/** What the app has to do before the mail can be shown. */
export type Needs = 'setup' | 'reauth';

const NEEDS: Record<Needs, string> = {
	setup: 'Finish setting up Zajel Mail in a browser',
	reauth: 'The mail account needs its password again'
};

function needs(location: string): Needs | null {
	const path = location.split(/[?#]/, 1)[0];
	return path === '/setup' ? 'setup' : path === '/reauth' ? 'reauth' : null;
}

/** The answer for a mail account that can't be read yet. */
export function needsAnswer(what: Needs): Response {
	return json({ needs: what, message: NEEDS[what] }, { status: 409 });
}

/** The event a load is given: the endpoint's own, at `url`, with a `parent()`. */
function loadEvent(event: RequestEvent, url: URL, parent: () => Promise<unknown>) {
	return { ...event, url, parent, depends: () => {}, untrack: <T>(fn: () => T): T => fn() };
}

const shells = new WeakMap<RequestEvent, Promise<Record<string, unknown>>>();

/**
 * The (app) layout's data, which every page under it reads through
 * `parent()`. Loaded once per request, as SvelteKit does for a page.
 */
export function appShell(event: RequestEvent): Promise<Record<string, unknown>> {
	let shell = shells.get(event);
	if (!shell) {
		shell = (async () =>
			(await appLoad(loadEvent(event, event.url, async () => ({})) as never)) as Record<string, unknown>)();
		shells.set(event, shell);
	}
	return shell;
}

/**
 * A load's data as JSON. Pages under the (app) layout get it as their parent,
 * and it is loaded first, as on the web: it is what notices a mail account
 * that isn't linked yet or whose password stopped working. `shell: false` is
 * for a page that reads nothing from the mail server.
 */
export async function loadJson(event: RequestEvent, load: Load, opts: { shell?: boolean } = {}): Promise<Response> {
	if (!event.locals.user) error(401, 'Not signed in');
	const underShell = opts.shell !== false;
	const parent = underShell ? () => appShell(event) : async () => ({});

	let url = event.url;
	for (let again = false; ; again = true) {
		try {
			if (underShell) await appShell(event);
			return json((await load(loadEvent(event, url, parent) as never)) ?? {});
		} catch (thrown) {
			if (!isRedirect(thrown)) throw thrown;
			const what = needs(thrown.location);
			if (what) return needsAnswer(what);
			const target = new URL(thrown.location, event.url);
			if (target.pathname === '/login') error(401, 'Not signed in');
			// A page past the last one is sent to the last one. Anywhere else,
			// or a second time, is a redirect this has no answer for.
			if (again || target.pathname !== event.url.pathname) throw thrown;
			url = target;
		}
	}
}

/** What a form action did: sent the browser somewhere, or answered the form. */
export type ActionOutcome =
	| { redirect: string }
	| { redirect?: undefined; status: number; data: Record<string, unknown> };

/**
 * Run a page's form action with `fields` as the posted form. The action gets
 * the endpoint's own cookies, address and headers, so sessions, limits and
 * the device name are exactly the form's.
 */
export async function runAction(
	event: RequestEvent,
	action: Action | undefined,
	fields: Record<string, string> = {}
): Promise<ActionOutcome> {
	if (!action) error(500, 'No such action');
	const headers = new Headers(event.request.headers);
	headers.delete('content-type');
	headers.delete('content-length');
	const request = new Request(event.url, { method: 'POST', headers, body: new URLSearchParams(fields) });
	try {
		const result = await action({ ...event, request } as never);
		if (isActionFailure(result)) {
			return { status: result.status, data: (result.data ?? {}) as Record<string, unknown> };
		}
		return { status: 200, data: (result ?? {}) as Record<string, unknown> };
	} catch (thrown) {
		if (isRedirect(thrown)) return { redirect: thrown.location };
		throw thrown;
	}
}

/** The named string fields of a JSON body; anything else in it is left out. */
export async function jsonFields(request: Request, names: string[]): Promise<Record<string, string>> {
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const fields: Record<string, string> = {};
	for (const name of names) {
		const value = body?.[name];
		if (typeof value === 'string') fields[name] = value;
	}
	return fields;
}

/** What a refused form said, in the form's own words. */
export function failureMessage(data: Record<string, unknown>): string {
	return typeof data.error === 'string' ? data.error : 'That didn’t work';
}

/** A refused form as the API's errors read: its status and `{ message }`. */
export function failureAnswer(outcome: { status: number; data: Record<string, unknown> }): Response {
	return json({ message: failureMessage(outcome.data) }, { status: outcome.status });
}
