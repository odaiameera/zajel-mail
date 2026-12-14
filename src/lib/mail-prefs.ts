/**
 * The Settings values the mail views read: the list's density, how long an
 * open message waits before it is marked read, and the order the lists come
 * in. Stored as strings like every preference, so they are parsed here,
 * once, for the settings page and the views alike.
 */

/**
 * Message list density. Standard is what a profile with no stored choice
 * gets; a stored Comfortable or Compact is the person's own choice and is
 * kept. (Before Standard existed the default was Comfortable, so a profile
 * that never chose sees Standard now.)
 */
export const DENSITIES = ['comfortable', 'standard', 'compact'] as const;
export type Density = (typeof DENSITIES)[number];
export const DEFAULT_DENSITY: Density = 'standard';

export function isDensity(raw: unknown): raw is Density {
	return typeof raw === 'string' && (DENSITIES as readonly string[]).includes(raw);
}

export function parseDensity(raw: string | undefined | null): Density {
	return isDensity(raw) ? raw : DEFAULT_DENSITY;
}

export const DEFAULT_MARK_READ_DELAY = 1000;
export const MAX_MARK_READ_DELAY = 10_000;
/**
 * "Never automatically": an open message stays unread until it is marked
 * read by hand. Stored as the word `never`, its own value, and handed to the
 * views as -1, which no real delay can be.
 */
export const MARK_READ_NEVER = -1;
export const MARK_READ_NEVER_STORED = 'never';

/**
 * Milliseconds, clamped to 0..10 s; `never` is MARK_READ_NEVER; anything
 * unreadable is the default.
 */
export function parseMarkReadDelay(raw: string | undefined | null): number {
	if (raw === undefined || raw === null || raw === '') return DEFAULT_MARK_READ_DELAY;
	if (raw === MARK_READ_NEVER_STORED) return MARK_READ_NEVER;
	const n = parseInt(raw, 10);
	if (!Number.isFinite(n)) return DEFAULT_MARK_READ_DELAY;
	return Math.max(0, Math.min(MAX_MARK_READ_DELAY, n));
}

export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 50;

/** Rows per page; anything not on the list is the default. */
export function parsePageSize(raw: unknown): number {
	const n = typeof raw === 'number' ? raw : parseInt(String(raw ?? ''), 10);
	return (PAGE_SIZES as readonly number[]).includes(n) ? n : DEFAULT_PAGE_SIZE;
}

export const MAIL_SORTS = ['date_desc', 'date_asc', 'subject', 'from'] as const;
export type MailSort = (typeof MAIL_SORTS)[number];

export function isMailSort(v: unknown): v is MailSort {
	return (MAIL_SORTS as readonly unknown[]).includes(v);
}

export function parseMailSort(raw: string | undefined | null): MailSort {
	return isMailSort(raw) ? raw : 'date_desc';
}

export interface JmapComparator {
	property: string;
	isAscending: boolean;
}

/**
 * The `Email/query` sort for a list order. Subject and sender ties fall back
 * to newest first, so a thread of replies stays in reading order.
 */
export function jmapSort(sort: MailSort): JmapComparator[] {
	const newest = { property: 'receivedAt', isAscending: false };
	switch (sort) {
		case 'date_asc':
			return [{ property: 'receivedAt', isAscending: true }];
		case 'subject':
			return [{ property: 'subject', isAscending: true }, newest];
		case 'from':
			return [{ property: 'from', isAscending: true }, newest];
		default:
			return [newest];
	}
}
