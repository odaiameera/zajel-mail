import { describe, expect, it } from 'vitest';
import { approxCost, outcomeText, previewLabel, statusText } from './summary';

const now = Date.parse('2026-12-14T10:00:00Z');
const base = {
	jevEnabled: true,
	inboxTabs: true,
	lastSortedAt: now - 2 * 3600_000,
	month: { sorted: 41, corrected: 3, inputTokens: 52_000, costUsd: 0.052 }
};

describe('sorting summary', () => {
	it('puts status first, in words', () => {
		expect(statusText(base)).toBe('On · Tabs shown');
		expect(statusText({ jevEnabled: false, inboxTabs: false })).toBe('Off');
		expect(statusText({ jevEnabled: false, inboxTabs: true })).toContain('pins and your moves only');
	});

	it('reports the month as counts, never as accuracy', () => {
		const text = outcomeText(base, now);
		expect(text).toBe('This month: 41 sorted, 3 moved by you · about $0.05 · last sorted 2h ago');
		expect(text).not.toMatch(/accura|%/i);
	});

	it('says when there is no usage or no classification yet', () => {
		const none = { ...base, lastSortedAt: null, month: { sorted: 0, corrected: 0, inputTokens: 0, costUsd: 0 } };
		expect(outcomeText(none, now)).toBe('Nothing sorted this month · not sorted yet');
	});

	it('never says "about under": a cost below a cent is a bound already', () => {
		expect(approxCost(0)).toBe('$0');
		expect(approxCost(0.0002)).toBe('under $0.01');
		expect(approxCost(0.0099999)).toBe('under $0.01');
		expect(approxCost(0.01)).toBe('about $0.01'); // the boundary itself is a cent
		expect(approxCost(0.052)).toBe('about $0.05');
		const cheap = { ...base, month: { ...base.month, inputTokens: 5_200, costUsd: 0.0002 } };
		expect(outcomeText(cheap, now)).toBe('This month: 41 sorted, 3 moved by you · under $0.01 · last sorted 2h ago');
		expect(outcomeText(cheap, now)).not.toMatch(/about under/);
	});

	it('names the exact batch size, smaller when the Inbox is', () => {
		expect(previewLabel(200)).toBe('Preview sorting for 200 emails');
		expect(previewLabel(55)).toBe('Preview sorting for 55 emails');
		expect(previewLabel(1)).toBe('Preview sorting for 1 email');
		expect(previewLabel(0)).toBe('Nothing in the Inbox to preview');
	});
});
