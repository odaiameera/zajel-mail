import type { JMAPClient } from '$lib/jmap/client';
import type { MethodCall } from '$lib/jmap/types';
import { getDb } from '$lib/server/db/index';
import { enqueueEmails } from '$lib/server/db/queries/jev-decisions';
import { getJevSettings } from '$lib/server/db/queries/jev-settings';
import { jevMode } from '$lib/server/jev/client';

/**
 * Where the pipeline has read up to, and the new mail it has seen.
 *
 * One cursor per account (`mail_pipeline`) says how far the Inbox (and
 * Junk, while the spam add-on is on) has been read. Each message found
 * after it is recorded once in `mail_arrivals`; that table, not memory, is
 * what keeps a message from being handled twice, across the short look-back
 * each pass makes, a restart, or a pass that failed part-way and is tried
 * again.
 */

/** Messages read per mailbox per pass. */
export const DISCOVERY_PAGE = 100;
/**
 * Pages a pass reads on in one mailbox when a full page all falls within a
 * second of the cursor (a burst, or an import stamped alike).
 */
export const SAME_SECOND_PAGES = 20;
/** How far each pass looks back past its own start; see nextCursor. */
export const LOOKBACK_MS = 60_000;
/**
 * Passes an arrival is tried in before it is given up on: handled then
 * without out-of-office or the rules.
 */
export const MAX_ARRIVAL_ATTEMPTS = 5;
/**
 * At most one attempt is counted in this long, so a short flap of the mail
 * server during a burst of event-stream passes can't use them all up.
 */
export const ATTEMPT_SPACING_MS = 60_000;
/** Arrivals unhandled from earlier passes, taken up per pass. */
const UNHANDLED_PAGE = 200;
/** How long an arrival is remembered. */
export const KEEP_ARRIVALS_MS = 7 * 24 * 60 * 60_000;

export type ArrivalMailbox = 'inbox' | 'junk';

export interface Arrival {
	emailId: string;
	mailbox: ArrivalMailbox;
	receivedAt: string;
	/** Passes that have tried it already. */
	attempts: number;
}

let _stmts: ReturnType<typeof prepareStmts> | null = null;

/** Prepared lazily, as in the query modules (see db/queries/jev-settings.ts). */
function prepareStmts() {
	const db = getDb();
	return {
		getCursor: db.prepare('SELECT cursor FROM mail_pipeline WHERE account_id = ?'),
		setCursor: db.prepare(
			`INSERT INTO mail_pipeline (account_id, cursor, updated_at) VALUES (?, ?, ?)
			 ON CONFLICT (account_id) DO UPDATE SET cursor = excluded.cursor, updated_at = excluded.updated_at`
		),
		// An id seen before with another receivedAt is another message (the
		// server reused the id): it starts over, as new.
		record: db.prepare(
			`INSERT INTO mail_arrivals (account_id, email_id, mailbox, received_at, seen_at)
			 VALUES (?, ?, ?, ?, ?) ON CONFLICT (account_id, email_id) DO UPDATE SET
			   mailbox = excluded.mailbox, received_at = excluded.received_at, seen_at = excluded.seen_at,
			   handled_at = NULL, attempts = 0, last_attempt_at = NULL, rules_json = NULL
			 WHERE mail_arrivals.received_at IS NOT excluded.received_at`
		),
		unhandled: db.prepare(
			`SELECT email_id, mailbox, received_at, attempts FROM mail_arrivals
			 WHERE account_id = ? AND handled_at IS NULL
			 ORDER BY seen_at, received_at, email_id LIMIT ?`
		),
		attempt: db.prepare(
			`UPDATE mail_arrivals SET attempts = attempts + 1, last_attempt_at = ?
			 WHERE account_id = ? AND email_id = ? AND handled_at IS NULL
			   AND (last_attempt_at IS NULL OR last_attempt_at <= ?)`
		),
		handle: db.prepare(
			`UPDATE mail_arrivals SET handled_at = ?, rules_json = ? WHERE account_id = ? AND email_id = ? AND handled_at IS NULL`
		),
		prune: db.prepare('DELETE FROM mail_arrivals WHERE seen_at < ?'),
		matched: db.prepare('SELECT rules_json FROM mail_arrivals WHERE account_id = ? AND email_id = ?'),
		getHoldSince: db.prepare('SELECT hold_since FROM mail_pipeline WHERE account_id = ?'),
		holdOn: db.prepare(
			`INSERT INTO mail_pipeline (account_id, cursor, hold_since, updated_at) VALUES (?, NULL, ?, ?)
			 ON CONFLICT (account_id) DO UPDATE SET hold_since = excluded.hold_since, updated_at = excluded.updated_at
			 WHERE mail_pipeline.hold_since IS NULL`
		),
		holdOff: db.prepare(
			'UPDATE mail_pipeline SET hold_since = NULL, updated_at = ? WHERE account_id = ? AND hold_since IS NOT NULL'
		)
	};
}
function stmts() {
	return (_stmts ??= prepareStmts());
}

/** Where the account's pipeline has read up to, or null before its first pass. */
export function getCursor(accountRowId: string): string | null {
	return (stmts().getCursor.get(accountRowId) as { cursor: string | null } | undefined)?.cursor ?? null;
}

/**
 * Where a pass at `now` starts from: the stored place, read as a pass may
 * use it. One that isn't a readable time counts as none (first sight: the
 * pass starts from now). One later than now is taken as where a pass at
 * `now` would leave it, a minute back: kept, it would leave the account's
 * new mail unread until the clock caught up with it.
 */
export function startingCursor(accountRowId: string, now: Date): string | null {
	const stored = getCursor(accountRowId);
	if (stored === null) return null;
	const at = Date.parse(stored);
	if (Number.isNaN(at)) return null;
	return at > now.getTime() ? new Date(now.getTime() - LOOKBACK_MS).toISOString() : stored;
}

export function setCursor(accountRowId: string, iso: string, now = new Date()): void {
	stmts().setCursor.run(accountRowId, iso, now.getTime());
}

export interface Discovered {
	emailId: string;
	mailbox: ArrivalMailbox;
	receivedAt: string;
}

/**
 * Mail received after `cursor` in the watched mailboxes, oldest first, a
 * page each; and where the cursor goes next.
 */
export async function discover(
	client: JMAPClient,
	accountId: string,
	watched: { mailbox: ArrivalMailbox; id: string }[],
	cursor: string,
	now: Date
): Promise<{ found: Discovered[]; nextCursor: string }> {
	const found: Discovered[] = [];
	// A full page may have more behind it: resume from the earliest last-seen.
	const resumeAt: string[] = [];
	// Mailboxes still to read this pass, and from where in their results.
	let pending = watched.map((w, index) => ({ ...w, index, position: 0, pages: 0 }));
	while (pending.length > 0) {
		const response = await client.request(
			pending.flatMap(({ id, position, index }): MethodCall[] => [
				[
					'Email/query',
					{
						accountId,
						filter: { operator: 'AND', conditions: [{ inMailbox: id }, { after: cursor }] },
						sort: [{ property: 'receivedAt', isAscending: true }],
						...(position > 0 ? { position } : {}),
						limit: DISCOVERY_PAGE
					},
					`q${index}`
				],
				[
					'Email/get',
					{
						accountId,
						'#ids': { resultOf: `q${index}`, name: 'Email/query', path: '/ids' },
						properties: ['id', 'receivedAt']
					},
					`g${index}`
				]
			])
		);
		const lists = new Map<number, { id: string; receivedAt: string }[]>();
		for (const [name, result, tag] of response.methodResponses) {
			if (name !== 'Email/get') continue;
			lists.set(Number(tag.slice(1)), (result as { list?: { id: string; receivedAt: string }[] }).list ?? []);
		}
		const more: typeof pending = [];
		for (const box of pending) {
			const list = lists.get(box.index) ?? [];
			for (const e of list) found.push({ emailId: e.id, mailbox: box.mailbox, receivedAt: e.receivedAt });
			if (list.length < DISCOVERY_PAGE) continue;
			const lastSeen = list[list.length - 1].receivedAt;
			if (Date.parse(lastSeen) - 1000 > Date.parse(cursor)) {
				resumeAt.push(lastSeen);
			} else if (box.pages + 1 < SAME_SECOND_PAGES) {
				// The whole page is within a second of the cursor: the next pass,
				// resuming from there, would read this same page again, for ever.
				// Read on past it now instead.
				more.push({ ...box, position: box.position + DISCOVERY_PAGE, pages: box.pages + 1 });
			} else {
				// More mail in one second than a pass reads: go on from the next
				// second, rather than stop reading the mailbox at all.
				console.warn(`[arrivals] over ${SAME_SECOND_PAGES * DISCOVERY_PAGE} messages at ${lastSeen}; the rest of that second is skipped`);
				resumeAt.push(new Date(Date.parse(lastSeen) + 1000).toISOString());
			}
		}
		pending = more;
	}
	return { found, nextCursor: nextCursor(cursor, resumeAt.sort()[0], now) };
}

/**
 * Stalwart stamps receivedAt to the second. Its `after` was strict before
 * 1.0 and takes the second itself (inclusive) since, so neither a cursor at
 * this pass's own instant (strict: mail later in the same second is never
 * matched) nor one that stays put (inclusive: the same mail every time)
 * works. The cursor is set a minute back instead: what the next pass reads
 * again is already recorded and is not handled twice, and the cursor never
 * goes back past where it was.
 *
 * After a full page it steps back a second from the page's last message,
 * for ties, unless that would not move it on: discover reads such a page's
 * second through before it gets here.
 */
export function nextCursor(cursor: string, lastSeen: string | undefined, now: Date): string {
	// Never into the future (see startingCursor): a full page that ends on a
	// message stamped later than now has everything before that message in
	// it, so a minute back from now misses nothing.
	if (lastSeen && Date.parse(lastSeen) <= now.getTime()) {
		return Date.parse(lastSeen) - 1000 > Date.parse(cursor) ? new Date(Date.parse(lastSeen) - 1000).toISOString() : lastSeen;
	}
	return new Date(Math.max(Date.parse(cursor), now.getTime() - LOOKBACK_MS)).toISOString();
}

/** Record what was found; returns how many were new. */
export function recordArrivals(accountRowId: string, found: Discovered[], now = new Date()): number {
	const s = stmts();
	let added = 0;
	getDb().transaction(() => {
		for (const f of found) added += s.record.run(accountRowId, f.emailId, f.mailbox, f.receivedAt, now.getTime()).changes;
	})();
	return added;
}

/** Arrivals not yet handled, oldest first. */
export function listUnhandled(accountRowId: string, limit = UNHANDLED_PAGE): Arrival[] {
	return (
		stmts().unhandled.all(accountRowId, limit) as { email_id: string; mailbox: ArrivalMailbox; received_at: string; attempts: number }[]
	).map((r) => ({ emailId: r.email_id, mailbox: r.mailbox, receivedAt: r.received_at, attempts: r.attempts }));
}

/**
 * A pass is trying these: counted before the rest of its work, so a pass
 * that dies part-way still counts. Mail the pass reads is counted once it
 * has been tried, so what a failing server left unread isn't charged. At
 * most once a minute per arrival.
 */
export function countAttempt(accountRowId: string, emailIds: string[], now = new Date()): void {
	const s = stmts();
	getDb().transaction(() => {
		for (const id of emailIds) s.attempt.run(now.getTime(), accountRowId, id, now.getTime() - ATTEMPT_SPACING_MS);
	})();
}

/**
 * Whether Jev's queue still takes a message received at a given time, by
 * the account's settings as they are now, which may have changed while the
 * pass ran. A pass that decided with Jev on (`jevOn`) queues only while
 * Jev is still on, and only mail received since it was last switched on. A
 * pass that decided with Jev off queues for the pins only while Jev is
 * still off: once it is on, mail from before is never sent to it.
 */
function stillQueued(accountRowId: string, jevOn: boolean): (receivedAt: string) => boolean {
	const settings = getJevSettings(accountRowId);
	const jevNow = settings.jevEnabled && jevMode() !== 'off';
	if (!jevOn) return () => !jevNow;
	const since = settings.jevSince ? Date.parse(settings.jevSince) : null;
	return (receivedAt) => jevNow && since !== null && Date.parse(receivedAt) >= since;
}

/**
 * Mark arrivals handled, with the rules that matched each, and queue the
 * ones Jev is to see, in one transaction: an arrival is never handled
 * without being queued, nor (if this fails) queued and then handled again.
 * The account's Jev settings are read again inside it (see stillQueued).
 */
export function markHandled(
	accountRowId: string,
	handled: { emailId: string; rules?: string[] }[],
	queueForJev: { emailId: string; receivedAt: string }[] = [],
	now = new Date(),
	jevOn = true
): void {
	const s = stmts();
	getDb().transaction(() => {
		if (queueForJev.length) {
			const wanted = stillQueued(accountRowId, jevOn);
			const ids = queueForJev.filter((q) => wanted(q.receivedAt)).map((q) => q.emailId);
			if (ids.length) enqueueEmails(accountRowId, ids, now.getTime());
		}
		for (const h of handled) {
			s.handle.run(now.getTime(), h.rules?.length ? JSON.stringify(h.rules) : null, accountRowId, h.emailId);
		}
	})();
}

/**
 * The ids of the rules that matched a message when it arrived, as the pass
 * recorded them. Empty once the arrival is pruned (after a week), and for
 * mail the pass never saw.
 */
export function matchedRuleIds(accountRowId: string, emailId: string): string[] {
	const row = stmts().matched.get(accountRowId, emailId) as { rules_json: string | null } | undefined;
	if (!row?.rules_json) return [];
	try {
		const ids: unknown = JSON.parse(row.rules_json);
		return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
	} catch {
		return [];
	}
}

/**
 * Keep `hold_since` in step with whether the Inbox holds new mail: set to
 * now when the hold is found on without one, emptied when it is off. Mail
 * received before it is never held. Returns it (ms), or null.
 */
export function keepHoldInStep(accountRowId: string, holdOn: boolean, now = new Date()): number | null {
	const s = stmts();
	if (holdOn) s.holdOn.run(accountRowId, now.getTime(), now.getTime());
	else s.holdOff.run(now.getTime(), accountRowId);
	return holdOn ? getHoldSince(accountRowId) : null;
}

/** When the Inbox's hold was last switched on for the account (ms), or null. */
export function getHoldSince(accountRowId: string): number | null {
	return (stmts().getHoldSince.get(accountRowId) as { hold_since: number | null } | undefined)?.hold_since ?? null;
}

/** The daily pass: forget arrivals seen more than a week ago. */
export function pruneArrivals(now = new Date()): number {
	return stmts().prune.run(now.getTime() - KEEP_ARRIVALS_MS).changes;
}
