/**
 * Recent search queries, kept on this device for each mail account apart
 * (review §10), so one account's searches never show in another's panel.
 * Surfaced in the search panel on empty focus so a cold search isn't a
 * blank stare.
 *
 * Retention: the last 8 per account, on this device only, until cleared
 * with Clear in the panel (or the browser's own storage is cleared).
 * Nothing is sent anywhere.
 */
const BASE_KEY = 'recent-searches';
const MAX = 8;

/** The storage key for an account; the unscoped key is the one used before searches were kept per account. */
function key(accountId?: string | null): string {
	return accountId ? `${BASE_KEY}:${accountId}` : BASE_KEY;
}

export function getRecentSearches(accountId?: string | null): string[] {
	if (typeof localStorage === 'undefined') return [];
	try {
		const raw = localStorage.getItem(key(accountId));
		if (!raw) return [];
		const list = JSON.parse(raw);
		return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
	} catch {
		return [];
	}
}

export function rememberSearch(query: string, accountId?: string | null): void {
	if (typeof localStorage === 'undefined') return;
	const q = query.trim();
	if (!q) return;
	const existing = getRecentSearches(accountId).filter((x) => x.toLowerCase() !== q.toLowerCase());
	try {
		localStorage.setItem(key(accountId), JSON.stringify([q, ...existing].slice(0, MAX)));
	} catch {
		// quota / private mode — non-fatal
	}
}

export function clearRecentSearches(accountId?: string | null): void {
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.removeItem(key(accountId));
		// The list from before searches were kept per account goes too: it
		// can't be told which account its searches belonged to.
		localStorage.removeItem(BASE_KEY);
	} catch {
		// non-fatal
	}
}
