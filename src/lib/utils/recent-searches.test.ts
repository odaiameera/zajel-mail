import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearRecentSearches, getRecentSearches, rememberSearch } from './recent-searches';

// Storage of its own, so the test doesn't depend on which localStorage the
// runtime provides (Node 26 has a built-in one that differs from jsdom's).
beforeEach(() => {
	const items = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (k: string) => items.get(k) ?? null,
		setItem: (k: string, v: string) => void items.set(k, String(v)),
		removeItem: (k: string) => void items.delete(k),
		clear: () => items.clear(),
		key: (i: number) => [...items.keys()][i] ?? null,
		get length() {
			return items.size;
		}
	});
});
afterEach(() => vi.unstubAllGlobals());

describe('recent searches', () => {
	it('keeps each account’s searches apart', () => {
		rememberSearch('invoice', 'acct-a');
		rememberSearch('flight', 'acct-b');
		expect(getRecentSearches('acct-a')).toEqual(['invoice']);
		expect(getRecentSearches('acct-b')).toEqual(['flight']);
	});

	it('keeps the last eight, newest first, without repeats', () => {
		for (let i = 1; i <= 10; i++) rememberSearch(`q${i}`, 'a');
		rememberSearch('Q10', 'a');
		const list = getRecentSearches('a');
		expect(list).toHaveLength(8);
		expect(list[0]).toBe('Q10');
		expect(list.filter((q) => q.toLowerCase() === 'q10')).toHaveLength(1);
	});

	it('clears one account’s searches, and the old shared list, and nothing else', () => {
		localStorage.setItem('recent-searches', JSON.stringify(['old shared']));
		rememberSearch('mine', 'a');
		rememberSearch('theirs', 'b');
		clearRecentSearches('a');
		expect(getRecentSearches('a')).toEqual([]);
		expect(getRecentSearches()).toEqual([]);
		expect(getRecentSearches('b')).toEqual(['theirs']);
	});
});
