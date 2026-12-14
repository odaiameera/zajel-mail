import { describe, expect, it } from 'vitest';
import { interpret } from './interpret';

// A controlled clock: Monday 14 December 2026, mid-morning in Dublin.
const now = new Date('2026-12-14T10:30:00Z');
const read = (q: string, tz = 'Europe/Dublin') => interpret(q, { now, timeZone: tz, weekStart: 1 });

describe('interpret', () => {
	it('reads "invoice last month" as November, by when mail arrived, in the person’s zone', () => {
		const r = read('invoice last month');
		expect(r.query).toBe('invoice after:2026-11-01 before:2026-11-30');
		expect(r.inferred).toEqual([
			{ phrase: 'last month', operators: 'after:2026-11-01 before:2026-11-30', meaning: 'Received 1–30 November 2026 (Europe/Dublin)' }
		]);
		expect(r.unsupported).toEqual([]);
	});

	it('reads "PDF attachments this year", keeping PDF as a word because file type isn’t a field', () => {
		const r = read('PDF attachments this year');
		expect(r.query).toBe('has:attachment pdf after:2026-01-01 before:2026-12-14');
		expect(r.inferred.map((i) => i.phrase)).toEqual(['this year', 'PDF attachments']);
		expect(r.inferred[1].meaning).toContain('can’t filter by file type');
	});

	it('says why "next week" isn’t applied to flight confirmations, and still searches for them', () => {
		const r = read('flight confirmations next week');
		expect(r.query).toBe('flight confirmations');
		expect(r.inferred).toEqual([]);
		expect(r.unsupported[0].phrase).toBe('next week');
		expect(r.unsupported[0].why).toContain('can’t read dates inside messages');
	});

	it('is honest about "emails I haven’t replied to"', () => {
		const r = read('emails I haven’t replied to');
		expect(r.query).toBe('');
		expect(r.unsupported[0].why).toContain('waiting for your reply');
		const mixed = read('invoices I haven\'t replied to');
		expect(mixed.query).toBe('invoices');
	});

	it('leaves operators and quoted text exactly as typed', () => {
		expect(read('from:"last month newsletter" "this year" subject:receipt').query).toBe('from:"last month newsletter" "this year" subject:receipt');
		expect(read('from:"last month newsletter"').inferred).toEqual([]);
	});

	it('keeps mixed-language words and Arabic-Indic numerals untouched', () => {
		const r = read('تأكيد الحجز — Flight 204 last week');
		expect(r.query).toBe('تأكيد الحجز — Flight 204 after:2026-12-07 before:2026-12-13');
		expect(read('خصم ٢٠٪').query).toBe('خصم ٢٠٪');
	});

	it('uses the person’s own day at the edge of midnight', () => {
		// 23:30 on 31 October in UTC is already 1 November in Asia/Dubai.
		const late = new Date('2026-10-31T23:30:00Z');
		expect(interpret('today', { now: late, timeZone: 'UTC' }).query).toBe('after:2026-10-31 before:2026-10-31');
		expect(interpret('today', { now: late, timeZone: 'Asia/Dubai' }).query).toBe('after:2026-11-01 before:2026-11-01');
	});

	it('drops filler words only after a phrase was read, never from a plain search', () => {
		expect(read('emails from last week').query).toBe('after:2026-12-07 before:2026-12-13');
		expect(read('email').query).toBe('email');
		expect(read('Royal Mail').query).toBe('Royal Mail');
		expect(read('sign in').query).toBe('sign in');
		expect(read('is:unread mail').query).toBe('is:unread mail');
		expect(read('mail from:ana last week').query).toBe('from:ana after:2026-12-07 before:2026-12-13');
	});

	it('follows the week start the person chose', () => {
		expect(interpret('this week', { now, timeZone: 'Europe/Dublin', weekStart: 6 }).query).toBe('after:2026-12-12 before:2026-12-14');
		expect(interpret('this week', { now, timeZone: 'Europe/Dublin', weekStart: 1 }).query).toBe('after:2026-12-14 before:2026-12-14');
	});
});
