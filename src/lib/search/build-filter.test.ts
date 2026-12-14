import { describe, expect, it } from 'vitest';
import { buildJmapFilter, type FilterContext } from './build-filter';
import { parseSearch } from './parse';

const ctx: FilterContext = { mailboxesByRole: { inbox: 'IN', archive: 'AR' }, labelsByName: {}, foldersByName: {} };
const filterFor = (raw: string, context = ctx) => buildJmapFilter(parseSearch(raw), context);
/** What a filter that can match nothing looks like. */
const NOTHING = { operator: 'AND', conditions: [{ hasKeyword: '$seen' }, { notKeyword: '$seen' }] };
const OTHER_TABS = [{ hasKeyword: '$cat_updates' }, { hasKeyword: '$cat_newsletters' }, { hasKeyword: '$cat_promotions' }];

describe('tab: as a mail server filter', () => {
	it('is the Inbox and that tab’s keyword', () => {
		expect(filterFor('tab:updates')).toEqual({ operator: 'AND', conditions: [{ inMailbox: 'IN' }, { hasKeyword: '$cat_updates' }] });
		expect(filterFor('tab:newsletters')).toEqual({ operator: 'AND', conditions: [{ inMailbox: 'IN' }, { hasKeyword: '$cat_newsletters' }] });
		expect(filterFor('tab:promotions')).toEqual({ operator: 'AND', conditions: [{ inMailbox: 'IN' }, { hasKeyword: '$cat_promotions' }] });
	});

	it('is, for Important, the Inbox with none of the other tabs’ keywords', () => {
		expect(filterFor('tab:important')).toEqual({
			operator: 'AND',
			conditions: [{ inMailbox: 'IN' }, { operator: 'NOT', conditions: OTHER_TABS }]
		});
	});

	it('works quoted, as the pill writes it', () => {
		expect(filterFor('tab:"updates"')).toEqual(filterFor('tab:updates'));
	});

	it('leaves an unknown tab out of the filter, as for is:', () => {
		expect(filterFor('tab:social')).toBeNull();
		expect(filterFor('tab:social invoice')).toEqual({ text: 'invoice' });
	});

	it('combines with from: and free text', () => {
		expect(filterFor('tab:updates from:bank statement')).toEqual({
			operator: 'AND',
			conditions: [{ operator: 'AND', conditions: [{ inMailbox: 'IN' }, { hasKeyword: '$cat_updates' }] }, { from: 'bank' }, { text: 'statement' }]
		});
	});

	it('matches nothing on an account with no Inbox', () => {
		expect(filterFor('tab:updates', { ...ctx, mailboxesByRole: { archive: 'AR' } })).toEqual(NOTHING);
	});
});

describe('dates that don’t exist', () => {
	it('never throw while the filter is built', () => {
		const ctx = { mailboxesByRole: {}, foldersByName: {}, labelsByName: {} } as unknown as FilterContext;
		expect(() => buildJmapFilter(parseSearch('before:2026-13-01 hello'), ctx)).not.toThrow();
	});
});

import { zonedMidnight } from './build-filter';

describe('days in the person’s time zone', () => {
	const ctx = { mailboxesByRole: {}, labelsByName: {}, foldersByName: {} };
	const tokens = (q: string) => parseSearch(q);

	it('keeps UTC days when no zone is known, as before', () => {
		expect(buildJmapFilter(tokens('after:2026-12-01'), ctx)).toEqual({ after: '2026-12-01T00:00:00Z' });
		expect(buildJmapFilter(tokens('before:2026-12-01'), ctx)).toEqual({ before: '2026-12-02T00:00:00Z' });
	});

	it('starts and ends a day at the person’s midnight', () => {
		const dubai = { ...ctx, timeZone: 'Asia/Dubai' };
		expect(buildJmapFilter(tokens('after:2026-12-01'), dubai)).toEqual({ after: '2026-11-30T20:00:00Z' });
		expect(buildJmapFilter(tokens('before:2026-12-01'), dubai)).toEqual({ before: '2026-12-01T20:00:00Z' });
	});

	it('gets both Europe/Dublin clock changes right', () => {
		// Winter time (GMT) until 29 March 2026, summer time (IST, +1) until 25 October.
		expect(zonedMidnight('2026-03-29', 'Europe/Dublin').toISOString()).toBe('2026-03-29T00:00:00.000Z');
		expect(zonedMidnight('2026-03-30', 'Europe/Dublin').toISOString()).toBe('2026-03-29T23:00:00.000Z');
		expect(zonedMidnight('2026-10-25', 'Europe/Dublin').toISOString()).toBe('2026-10-24T23:00:00.000Z');
		expect(zonedMidnight('2026-10-26', 'Europe/Dublin').toISOString()).toBe('2026-10-26T00:00:00.000Z');
		// A day that spans the spring change is 23 hours long, and the search covers exactly it.
		const dublin = { ...ctx, timeZone: 'Europe/Dublin' };
		expect(buildJmapFilter(tokens('after:2026-03-29 before:2026-03-29'), dublin)).toEqual({
			operator: 'AND',
			conditions: [{ after: '2026-03-29T00:00:00Z' }, { before: '2026-03-29T23:00:00Z' }]
		});
	});
});
