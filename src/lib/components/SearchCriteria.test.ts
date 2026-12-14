// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import SearchCriteria from './SearchCriteria.svelte';
import { parseSearch } from '$lib/search/parse';
import { interpret } from '$lib/search/interpret';

afterEach(cleanup);

const now = new Date('2026-12-14T10:30:00Z');
function open(raw: string, extra: { original?: string | null; total?: number } = {}) {
	const reading = interpret(raw, { now, timeZone: 'Europe/Dublin', weekStart: 1 });
	const onChange = vi.fn();
	render(SearchCriteria, {
		props: {
			raw,
			tokens: parseSearch(reading.query),
			inferred: reading.inferred,
			unsupported: reading.unsupported,
			original: extra.original ?? null,
			total: extra.total ?? 3,
			timeZone: 'Europe/Dublin',
			onChange
		}
	});
	return onChange;
}
const chip = (name: string | RegExp) => screen.getByRole('button', { name });

describe('SearchCriteria', () => {
	it('shows each criterion as a chip, and plain words as written', () => {
		open('from:ortega subject:"Q4 invoice" has:attachment budget');
		expect(chip('From: ortega')).toBeTruthy();
		expect(chip('Subject: Q4 invoice')).toBeTruthy();
		expect(chip('Has attachment')).toBeTruthy();
		expect(screen.getByText('budget').dataset.chip).toBe('words');
	});

	it('shows a repeated word twice rather than failing to draw', () => {
		open('step by step');
		expect(screen.getAllByText('step')).toHaveLength(2);
	});

	it('edits a value with Enter, keeping every other criterion, and keeps the original query', async () => {
		const onChange = open('from:ortega subject:invoice budget');
		await fireEvent.keyDown(chip('From: ortega'), { key: 'Enter' });
		const input = screen.getByRole('textbox', { name: 'Edit From: ortega' }) as HTMLInputElement;
		await fireEvent.input(input, { target: { value: 'harbour co' } });
		await fireEvent.keyDown(input, { key: 'Enter' });
		expect(onChange).toHaveBeenCalledWith('from:"harbour co" subject:invoice budget', 'from:ortega subject:invoice budget');
	});

	it('cancels an edit with Escape, changing nothing, and returns focus to the chip', async () => {
		const onChange = open('from:ortega');
		await fireEvent.keyDown(chip('From: ortega'), { key: 'Enter' });
		const input = screen.getByRole('textbox', { name: 'Edit From: ortega' });
		await fireEvent.input(input, { target: { value: 'someone else' } });
		await fireEvent.keyDown(input, { key: 'Escape' });
		expect(onChange).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(document.activeElement).toBe(chip('From: ortega')));
	});

	it('moves between chips with the arrow keys as one Tab stop, and removes one with Delete', async () => {
		const onChange = open('from:ortega is:unread has:attachment');
		const chips = [chip('From: ortega'), chip('Unread'), chip('Has attachment')];
		expect(chips.map((c) => c.tabIndex)).toEqual([0, -1, -1]);
		chips[0].focus();
		await fireEvent.keyDown(chips[0], { key: 'ArrowRight' });
		expect(document.activeElement).toBe(chips[1]);
		await fireEvent.keyDown(chips[1], { key: 'Delete' });
		expect(onChange).toHaveBeenCalledWith('from:ortega has:attachment', 'from:ortega is:unread has:attachment');
	});

	it('brings back the query as first searched', async () => {
		const onChange = open('from:harbour', { original: 'invoice last month' });
		await fireEvent.click(screen.getByRole('button', { name: 'Back to “invoice last month”' }));
		expect(onChange).toHaveBeenCalledWith('invoice last month', 'invoice last month');
	});

	it('marks what plain language was read as, and makes it an exact filter on request', async () => {
		const onChange = open('invoice last month');
		const inferred = document.querySelector('[data-inferred]')!;
		expect(inferred.textContent).toContain('Inferred');
		expect(inferred.textContent).toContain('Received 1–30 November 2026 (Europe/Dublin)');
		await fireEvent.click(screen.getByRole('button', { name: 'Make it an exact filter' }));
		expect(onChange).toHaveBeenCalledWith('invoice after:2026-11-01 before:2026-11-30', 'invoice last month');
	});

	it('says plainly what search can’t do, and still lists what it searched for', () => {
		open('flight confirmations next week');
		expect(document.querySelector('[data-unsupported]')?.textContent).toContain('can’t read dates inside messages');
		expect(screen.getByText('flight')).toBeTruthy();
	});

	it('tells a screen reader when nothing was left to search for, and why', () => {
		open('emails I haven’t replied to', { total: 0 });
		expect(screen.getByRole('status').textContent).toMatch(/^Nothing left to search for\. “emails I haven’t replied to”: Search can’t tell yet/);
	});

	it('tells a screen reader the result count and the criteria behind it', () => {
		open('from:ortega invoice last month', { total: 1 });
		expect(screen.getByRole('status').textContent).toBe(
			'1 message for From: ortega; Received on or after: 2026-11-01; Received on or before: 2026-11-30; words: invoice. “last month” was read as: Received 1–30 November 2026 (Europe/Dublin).'
		);
	});
});
