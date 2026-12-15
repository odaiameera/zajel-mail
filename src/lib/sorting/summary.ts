/**
 * What automatic inbox sorting has done for an account, in words (review
 * §15), from what the server records. A count of mail you moved is shown as
 * that, never as accuracy: mail left where Jev put it may simply not have
 * been looked at.
 */
import { relativeTime } from '$lib/devices';

export interface AccountSorting {
	jevEnabled: boolean;
	inboxTabs: boolean;
	lastSortedAt: number | null;
	month: { sorted: number; corrected: number; inputTokens: number; costUsd: number };
}

export function formatCost(usd: number): string {
	if (usd === 0) return '$0';
	return usd < 0.01 ? 'under $0.01' : `$${usd.toFixed(2)}`;
}

/**
 * A cost as it reads in a sentence: "about $0.05", or "under $0.01" for
 * anything above nothing and below a cent, which is already a bound and
 * takes no "about" ("about under $0.01" said it twice). Nothing is "$0".
 */
export function approxCost(usd: number): string {
	return usd >= 0.01 ? `about ${formatCost(usd)}` : formatCost(usd);
}

export function formatTokens(n: number): string {
	if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
	if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
	return String(n);
}

/** "On · Tabs shown" or "Off". */
export function statusText(a: Pick<AccountSorting, 'jevEnabled' | 'inboxTabs'>): string {
	if (!a.jevEnabled) return a.inboxTabs ? 'Off · Tabs shown (pins and your moves only)' : 'Off';
	return a.inboxTabs ? 'On · Tabs shown' : 'On · Tabs hidden, so sorted mail shows in one list';
}

/** This month's outcome, and when Jev last sorted something. */
export function outcomeText(a: AccountSorting, now = Date.now()): string {
	const m = a.month;
	const parts: string[] = [];
	if (m.sorted === 0) parts.push('Nothing sorted this month');
	else parts.push(`This month: ${m.sorted.toLocaleString()} sorted, ${m.corrected.toLocaleString()} moved by you`);
	if (m.inputTokens > 0) parts.push(approxCost(m.costUsd));
	parts.push(a.lastSortedAt ? `last sorted ${relativeTime(new Date(a.lastSortedAt).toISOString(), now)}` : 'not sorted yet');
	return parts.join(' · ');
}

/** The preview button, saying exactly how many emails it would judge. */
export function previewLabel(count: number): string {
	if (count <= 0) return 'Nothing in the Inbox to preview';
	return count === 1 ? 'Preview sorting for 1 email' : `Preview sorting for ${count.toLocaleString()} emails`;
}
