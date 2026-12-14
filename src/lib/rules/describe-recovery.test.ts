import { describe, expect, it } from 'vitest';
import type { Mailbox } from '$lib/jmap/types';
import type { Rule } from '$lib/types/rules';
import { destinationOf, effectText, missingConditions, ruleState, shortId } from './describe';

const mb = (id: string, name: string, parentId: string | null = null, role: string | null = null) =>
	({ id, name, parentId, role }) as unknown as Mailbox;
const mailboxes = [
	mb('clients', 'Clients'),
	mb('harbour', 'Harbour & Co', 'clients'),
	mb('contracts', 'Contracts', 'harbour'),
	mb('travel', 'Travel'),
	mb('receipts', 'Receipts'),
	mb('trash', 'Deleted Items', null, 'trash')
];
const rule = (over: Partial<Rule>): Rule => ({
	id: 'r-look-a7k2',
	name: 'Travel receipts',
	enabled: false,
	logic: 'allof',
	conditions: [{ id: 'c1', field: 'from', op: 'contains', value: 'sahil-air.example', negate: false }],
	target: { kind: 'folder', mailboxId: 'travel' },
	markRead: false,
	star: false,
	stop: false,
	position: 0,
	createdAt: 0,
	updatedAt: 0,
	...over
});

describe('telling look-alike rules apart', () => {
	const a = rule({});
	const b = rule({ id: 'r-look-q9m4', target: { kind: 'folder', mailboxId: 'receipts' }, markRead: true });

	it('gives each a different short id and destination', () => {
		expect(shortId(a)).toBe('#a7k2');
		expect(shortId(b)).toBe('#q9m4');
		expect(destinationOf(a, mailboxes, [])).toEqual({ kind: 'Folder', where: 'Travel' });
		expect(destinationOf(b, mailboxes, [])).toEqual({ kind: 'Folder', where: 'Receipts' });
	});

	it('gives a nested folder its whole path, and a system folder the account’s own name', () => {
		expect(destinationOf(rule({ target: { kind: 'folder', mailboxId: 'contracts' } }), mailboxes, []).where).toBe('Clients › Harbour & Co › Contracts');
		expect(destinationOf(rule({ target: { kind: 'trash' } }), mailboxes, [])).toEqual({ kind: 'System folder', where: 'Deleted Items' });
	});
});

describe('why a rule doesn’t run', () => {
	it('keeps a missing destination, a missing condition and a switched-off rule apart', () => {
		const gone = ruleState(rule({ enabled: true, target: { kind: 'folder', mailboxId: 'deleted-long-ago' } }), mailboxes, []);
		expect(gone.kind).toBe('missing-destination');
		const blocked = ruleState(rule({ attention: 'jev_condition' }), mailboxes, []);
		expect(blocked.kind).toBe('blocked');
		expect(ruleState(rule({ enabled: false }), mailboxes, []).kind).toBe('off');
		expect(ruleState(rule({ enabled: true }), mailboxes, []).kind).toBe('on');
	});

	it('shows a condition that no longer exists in its old words, without rebuilding it', () => {
		const r = rule({
			attention: 'jev_condition',
			legacy: { enabled: true, logic: 'allof', conditions: [{ field: 'from', op: 'contains', value: 'x' }, { field: 'jev', value: 'is a booking confirmation', strictness: 'normal' }], actions: [] }
		});
		expect(missingConditions(r)).toEqual(['Jev judged: “is a booking confirmation”']);
		expect(r.conditions.map((c) => c.field)).toEqual(['from']);
	});
});

describe('what saving will do', () => {
	it('says it in plain words', () => {
		expect(effectText(rule({ target: { kind: 'folder', mailboxId: 'receipts' }, markRead: true, stop: true }), mailboxes, [])).toBe(
			'Mail where from contains “sahil-air.example” is moved to Receipts and is marked read. Rules after this one don’t see it.'
		);
		expect(effectText(rule({ target: { kind: 'none' } }), mailboxes, [])).toBe('Mail where from contains “sahil-air.example” is left as it is.');
	});
});
