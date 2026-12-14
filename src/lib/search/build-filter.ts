import { realDay, type Token } from './parse';
import { categoryCondition, isInboxCategory } from '$lib/types/categories';

export interface FilterContext {
	/** role (e.g. 'inbox') → JMAP mailbox id */
	mailboxesByRole: Record<string, string>;
	/** lowercased label name → JMAP mailbox id */
	labelsByName: Record<string, string>;
	/** lowercased user folder name → JMAP mailbox id */
	foldersByName: Record<string, string>;
	/**
	 * The person's time zone (IANA), so `after:` and `before:` mean their
	 * own day. Without it a day runs midnight to midnight UTC, as before.
	 */
	timeZone?: string;
}

export type JmapFilter = Record<string, unknown>;

/**
 * Filter fragment that provably matches nothing. Used when the user
 * types `in:foo` or `label:foo` and we can't resolve it — an unknown
 * mailbox id makes Stalwart 500, so we substitute a self-contradicting
 * keyword filter instead. AND($seen, !$seen) = ∅, always.
 */
const MATCHES_NOTHING: JmapFilter = {
	operator: 'AND',
	conditions: [{ hasKeyword: '$seen' }, { notKeyword: '$seen' }]
};

/**
 * The instant a day starts in `timeZone`: midnight there, as UTC. Found by
 * asking what UTC offset the zone has around that midnight (twice, so a day
 * that starts on a clock change lands right), which keeps this free of any
 * time-zone table of its own.
 */
export function zonedMidnight(date: string, timeZone = 'UTC'): Date {
	const guess = new Date(`${date}T00:00:00Z`);
	const offsetAt = (at: Date) => {
		const parts = new Intl.DateTimeFormat('en-US', {
			timeZone,
			hourCycle: 'h23',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit'
		}).formatToParts(at);
		const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
		const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
		return asUtc - at.getTime();
	};
	let at = new Date(guess.getTime() - offsetAt(guess));
	at = new Date(guess.getTime() - offsetAt(at));
	return at;
}

const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');

function dayStartIso(date: string, timeZone?: string): string {
	return iso(zonedMidnight(date, timeZone));
}

function dayEndIso(date: string, timeZone?: string): string {
	// `before:` is inclusive of the given day — the next day's midnight, so
	// messages received during the given date are included.
	const next = new Date(`${date}T00:00:00Z`);
	next.setUTCDate(next.getUTCDate() + 1);
	return iso(zonedMidnight(next.toISOString().slice(0, 10), timeZone));
}

function tokenToFilter(token: Token, ctx: FilterContext): JmapFilter | null {
	switch (token.kind) {
		case 'text':
			return { text: token.value };

		case 'flag':
			if (token.op === 'is') {
				if (token.value === 'unread') return { notKeyword: '$seen' };
				if (token.value === 'read') return { hasKeyword: '$seen' };
				if (token.value === 'starred') return { hasKeyword: '$flagged' };
			}
			if (token.op === 'has' && token.value === 'attachment') {
				return { hasAttachment: true };
			}
			return null;

		case 'field': {
			const { field, value } = token;
			if (field === 'from' || field === 'to' || field === 'cc' || field === 'subject' || field === 'body') {
				return { [field]: value };
			}
			if ((field === 'before' || field === 'after') && !realDay(value)) return MATCHES_NOTHING;
			if (field === 'before') return { before: dayEndIso(value, ctx.timeZone) };
			if (field === 'after') return { after: dayStartIso(value, ctx.timeZone) };
			if (field === 'in') {
				const lower = value.toLowerCase();
				const id = ctx.mailboxesByRole[lower] ?? ctx.foldersByName[lower];
				return id ? { inMailbox: id } : MATCHES_NOTHING;
			}
			if (field === 'label') {
				const id = ctx.labelsByName[value.toLowerCase()];
				return id ? { inMailbox: id } : MATCHES_NOTHING;
			}
			if (field === 'tab') {
				// Tabs are only in the Inbox: in the Inbox, and in that tab, by
				// the condition the tabs themselves are counted with.
				const inbox = ctx.mailboxesByRole.inbox;
				if (!inbox || !isInboxCategory(value)) return MATCHES_NOTHING;
				return { operator: 'AND', conditions: [{ inMailbox: inbox }, categoryCondition(value)] };
			}
			return null;
		}

		case 'error':
			return null;
	}
}

export function buildJmapFilter(
	tokens: Token[],
	ctx: FilterContext
): JmapFilter | null {
	const conditions: JmapFilter[] = [];
	for (const t of tokens) {
		const f = tokenToFilter(t, ctx);
		if (f) conditions.push(f);
	}
	if (conditions.length === 0) return null;
	if (conditions.length === 1) return conditions[0]!;
	return { operator: 'AND', conditions };
}
