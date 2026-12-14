/**
 * Plain-language search, read locally and exactly (review §10). Only what
 * search can verifiably do is interpreted: a date range by when mail
 * arrived ("last month", "this year"), and "attachments" (with "PDF" kept
 * as a word to match). Everything else stays as typed. Nothing here calls a
 * provider: the words never leave the server.
 *
 * Each interpretation is reported as inferred, with the actual dates it
 * resolved to in the person's time zone, so the results page can show what
 * was understood and let it be edited into an exact filter. What can't be
 * done is said plainly ("haven't replied to"), and the rest of the search
 * still runs.
 */

export type WeekStart = 0 | 1 | 6;

export interface Inferred {
	/** The words that were read, as typed. */
	phrase: string;
	/** The exact operators they stand for, e.g. `after:2026-11-01 before:2026-11-30`. */
	operators: string;
	/** What was understood, in words: "Received 1–30 November 2026". */
	meaning: string;
}

export interface Unsupported {
	phrase: string;
	why: string;
}

export interface Interpretation {
	/** The query with the interpreted phrases replaced by their operators. */
	query: string;
	inferred: Inferred[];
	unsupported: Unsupported[];
}

/** The zone a `calendar_tz` cookie names, if this runtime knows it; UTC otherwise. */
export function knownZone(raw: string | undefined | null): string {
	if (!raw) return 'UTC';
	try {
		const zone = decodeURIComponent(raw);
		new Intl.DateTimeFormat('en', { timeZone: zone });
		return zone;
	} catch {
		return 'UTC';
	}
}

/** YYYY-MM-DD of `d` in `timeZone`. */
export function dayIn(d: Date, timeZone: string): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

const toDate = (day: string) => new Date(`${day}T12:00:00Z`);
const fmt = (day: string) => toDate(day).toISOString().slice(0, 10);
function addDays(day: string, n: number): string {
	const d = toDate(day);
	d.setUTCDate(d.getUTCDate() + n);
	return fmt(d.toISOString().slice(0, 10));
}
function monthStart(day: string, delta = 0): string {
	const d = toDate(day);
	return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + delta, 1, 12)).toISOString().slice(0, 10);
}
function monthEnd(day: string, delta = 0): string {
	const d = toDate(day);
	return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + delta + 1, 0, 12)).toISOString().slice(0, 10);
}
function weekStartOf(day: string, weekStart: WeekStart): string {
	const dow = toDate(day).getUTCDay();
	return addDays(day, -((dow - weekStart + 7) % 7));
}

function spoken(from: string, to: string, timeZone: string): string {
	const f = (day: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(toDate(day));
	const zone = timeZone === 'UTC' ? 'UTC' : timeZone;
	if (from === to) return `Received on ${f(from, { day: 'numeric', month: 'long', year: 'numeric' })} (${zone})`;
	const sameYear = from.slice(0, 4) === to.slice(0, 4);
	const sameMonth = sameYear && from.slice(5, 7) === to.slice(5, 7);
	const range = sameMonth
		? `${f(from, { day: 'numeric' })}–${f(to, { day: 'numeric', month: 'long', year: 'numeric' })}`
		: sameYear
			? `${f(from, { day: 'numeric', month: 'long' })} – ${f(to, { day: 'numeric', month: 'long', year: 'numeric' })}`
			: `${f(from, { day: 'numeric', month: 'long', year: 'numeric' })} – ${f(to, { day: 'numeric', month: 'long', year: 'numeric' })}`;
	return `Received ${range} (${zone})`;
}

type Range = { from: string; to: string } | 'future';

function dateRange(phrase: string, today: string, weekStart: WeekStart): Range | null {
	switch (phrase) {
		case 'today':
			return { from: today, to: today };
		case 'yesterday':
			return { from: addDays(today, -1), to: addDays(today, -1) };
		case 'this week':
			return { from: weekStartOf(today, weekStart), to: today };
		case 'last week': {
			const start = addDays(weekStartOf(today, weekStart), -7);
			return { from: start, to: addDays(start, 6) };
		}
		case 'this month':
			return { from: monthStart(today), to: today };
		case 'last month':
			return { from: monthStart(today, -1), to: monthEnd(today, -1) };
		case 'this year':
			return { from: `${today.slice(0, 4)}-01-01`, to: today };
		case 'last year': {
			const y = Number(today.slice(0, 4)) - 1;
			return { from: `${y}-01-01`, to: `${y}-12-31` };
		}
		case 'tomorrow':
		case 'next week':
		case 'next month':
		case 'next year':
			return 'future';
		default:
			return null;
	}
}

const DATE_PHRASE = /\b(today|yesterday|tomorrow|(?:this|last|next) (?:week|month|year))\b/i;
const NEEDS_REPLY = /\b(?:(?:emails?|messages?|mail)\s+)?(?:i\s+)?(?:haven['’]?t|have not|didn['’]?t|did not|never)\s+repl(?:y|ied)(?:\s+to)?\b|\bneeds?\s+(?:a\s+)?repl(?:y|ies)\b|\bunanswered\b|\bwaiting for (?:my|a) repl(?:y|ies)\b/i;
const ATTACHMENTS = /\b(?:(pdfs?|images?|photos?|spreadsheets?|docs?|word|zip)\s+)?(?:attachments?|attached files?|files? attached)\b/i;

const FILLER_WORDS = new Set(['email', 'emails', 'message', 'messages', 'mail', 'from', 'in', 'with', 'that', 'i', 'the']);

/** Read the plain-language parts of a query; operators and quoted text are left alone. */
export function interpret(raw: string, opts: { now: Date; timeZone: string; weekStart?: WeekStart }): Interpretation {
	const inferred: Inferred[] = [];
	const unsupported: Unsupported[] = [];
	const today = dayIn(opts.now, opts.timeZone);
	const weekStart = opts.weekStart ?? 1;

	// Only the words outside operators and quotes are read.
	const protectedSpans: string[] = [];
	let text = raw.replace(/"[^"]*"|\b[a-z]+:"[^"]*"|\b[a-z]+:\S+/gi, (m) => {
		protectedSpans.push(m);
		return `\uE000${protectedSpans.length - 1}\uE000`;
	});

	const reply = text.match(NEEDS_REPLY);
	if (reply) {
		unsupported.push({
			phrase: reply[0],
			why: 'Search can’t tell yet which messages are waiting for your reply. The rest of your search still runs.'
		});
		text = text.replace(reply[0], ' ');
	}

	const date = text.match(DATE_PHRASE);
	if (date) {
		const phrase = date[0];
		const range = dateRange(phrase.toLowerCase(), today, weekStart);
		if (range === 'future') {
			unsupported.push({
				phrase,
				why: 'That’s about what a message says (a trip, a meeting), not when it arrived, and search can’t read dates inside messages. Showing matches from any date.'
			});
			text = text.replace(phrase, ' ');
		} else if (range) {
			const operators = `after:${range.from} before:${range.to}`;
			inferred.push({ phrase, operators, meaning: spoken(range.from, range.to, opts.timeZone) });
			text = text.replace(phrase, ` ${operators} `);
		}
	}

	const att = text.match(ATTACHMENTS);
	if (att) {
		const kind = att[1]?.toLowerCase().replace(/s$/, '');
		const operators = kind ? `has:attachment ${kind}` : 'has:attachment';
		inferred.push({
			phrase: att[0],
			operators,
			meaning: kind
				? `Has an attachment, and mentions “${kind}” (search can’t filter by file type; the word is matched instead)`
				: 'Has an attachment'
		});
		text = text.replace(att[0], ` ${operators} `);
	}

	// Filler words around a phrase that was read ("emails from last week"
	// is the date, not a search for the words "emails" and "from"). Only
	// then, and only whole words: otherwise they are part of what was typed
	// ("Royal Mail", "sign in"), "email" alone is a real search, and an
	// operator such as from:ana is never a filler word.
	if (inferred.length > 0 || unsupported.length > 0) {
		text = text
			.split(/\s+/)
			.filter((w) => !FILLER_WORDS.has(w.toLowerCase()))
			.join(' ');
	}
	const query = text
		.replace(/\uE000(\d+)\uE000/g, (_, i) => protectedSpans[Number(i)])
		.replace(/\s+/g, ' ')
		.trim();
	return { query, inferred, unsupported };
}
