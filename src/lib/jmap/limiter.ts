/**
 * How many requests this server has open to the mail server at once, for
 * each mail account.
 *
 * A JMAP server caps the requests it handles at once per account
 * (`maxConcurrentRequests`; Stalwart's default is 4) and refuses the next one
 * outright rather than queueing it: HTTP 400 with the error type
 * `urn:ietf:params:jmap:error:limit`. Everything this app does for an account
 * goes through this one server process (every browser tab and device, the
 * background workers, the assistant), and a single page could ask for more
 * than four at once: opening a conversation loads up to eight messages side
 * by side, marking ten messages read was ten requests. The one refused became
 * a full-page "500 Internal Error", or a message that would not load.
 *
 * So requests for one account wait their turn here, and one the server still
 * refuses for being over a limit (another mail app on the same account takes
 * slots too) is tried again after a short pause. A refused request was not
 * processed (RFC 8620 §3.6.1), so sending it again cannot do anything twice.
 */

/** Requests at once per account. JMAP_MAX_CONCURRENT overrides; Stalwart's default is 4. */
export function maxConcurrent(): number {
	const fromEnv = Number(typeof process !== 'undefined' ? process.env?.JMAP_MAX_CONCURRENT : undefined);
	return Number.isInteger(fromEnv) && fromEnv > 0 ? fromEnv : 4;
}

interface Gate {
	active: number;
	waiting: (() => void)[];
}

const gates = new Map<string, Gate>();

async function acquire(key: string): Promise<void> {
	let gate = gates.get(key);
	if (!gate) {
		gate = { active: 0, waiting: [] };
		gates.set(key, gate);
	}
	if (gate.active < maxConcurrent()) {
		gate.active++;
		return;
	}
	// The slot is handed over by release(), already counted.
	await new Promise<void>((resolve) => gate.waiting.push(resolve));
}

function release(key: string): void {
	const gate = gates.get(key);
	if (!gate) return;
	const next = gate.waiting.shift();
	if (next) {
		next();
		return;
	}
	gate.active--;
	if (gate.active <= 0) gates.delete(key);
}

/** Run `task` holding one of the account's slots. */
export async function withSlot<T>(key: string, task: () => Promise<T>): Promise<T> {
	await acquire(key);
	try {
		return await task();
	} finally {
		release(key);
	}
}

/** How many tries a request gets when the server says it is over a limit. */
export const LIMIT_TRIES = 5;

/** The pause before try number `attempt` (1 is the first retry): growing, with jitter so callers don't come back together. */
export function retryDelayMs(attempt: number): number {
	return 150 * 2 ** (attempt - 1) + Math.floor(Math.random() * 100);
}

/**
 * Whether the server refused the request for being over one of its limits,
 * without doing it: too many at once (400 with type …:error:limit), too many
 * in a period (429), or busy (503).
 */
export async function refusedOverLimit(response: Response): Promise<boolean> {
	if (response.status === 429 || response.status === 503) return true;
	if (response.status !== 400) return false;
	try {
		const body = (await response.clone().json()) as { type?: unknown };
		return body?.type === 'urn:ietf:params:jmap:error:limit';
	} catch {
		return false;
	}
}

let sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** For tests: pauses that don't wait. */
export function setSleepForTests(fn: (ms: number) => Promise<void>): void {
	sleep = fn;
}

/**
 * fetch() to the mail server for one account: waits for a slot, and tries
 * again (up to LIMIT_TRIES in all) while the server refuses it for being over
 * a limit. The slot is held until the response's headers are in; a caller
 * that streams a large body reads it after.
 */
export async function accountFetch(key: string, url: string, init: () => RequestInit): Promise<Response> {
	for (let attempt = 1; ; attempt++) {
		const response = await withSlot(key, () => fetch(url, init()));
		if (attempt >= LIMIT_TRIES || !(await refusedOverLimit(response))) return response;
		await response.body?.cancel().catch(() => {});
		await sleep(retryDelayMs(attempt));
	}
}

/** The key that groups requests by account: the API it talks to and the credentials it uses. */
export function accountKey(apiUrl: string, authHeader: string): string {
	return `${apiUrl}\n${authHeader}`;
}

/** For tests: how many requests are running and waiting for an account. */
export function gateState(key: string): { active: number; waiting: number } {
	const gate = gates.get(key);
	return { active: gate?.active ?? 0, waiting: gate?.waiting.length ?? 0 };
}
