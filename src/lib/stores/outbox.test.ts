import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';

vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidateAll: vi.fn() }));
vi.mock('$app/state', () => ({ page: { data: { mailboxes: [] } } }));

import { afterScheduling, cancelScheduled } from './outbox';
import { toasts } from './toast';

const messages = () => get(toasts).map((t) => t.message);
const restore = { to: 'a@example.test', cc: '', bcc: '', subject: 'Hi', body: '' };

beforeEach(() => {
	vi.useFakeTimers();
	toasts.set([]);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('the Sending… toast', () => {
	it('times the Undo window from the server’s count, so a clock running ahead still lets it go', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
		// sendAt already past by this device's clock, ten seconds left by the server's.
		const sendAt = new Date(Date.now() - 5_000).toISOString();
		afterScheduling({ emailId: 'e1', sendAt, undo: true, inMs: 10_000 }, restore);
		expect(messages()).toEqual(['Sending…']);
		await vi.advanceTimersByTimeAsync(9_000);
		expect(messages()).toEqual(['Sending…']);
		await vi.advanceTimersByTimeAsync(1_100);
		expect(messages()).not.toContain('Sending…');
	});

	it('goes away even when the message was already due', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
		afterScheduling({ emailId: 'e2', sendAt: new Date(Date.now() - 5_000).toISOString(), undo: true }, restore);
		await vi.advanceTimersByTimeAsync(2_000);
		expect(messages()).not.toContain('Sending…');
	});
});

describe('a send cancelled from Scheduled during its Undo window', () => {
	it('is not announced as sent', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async (_url: string, init?: RequestInit) =>
				init?.method === 'POST' ? Response.json({ success: true }) : new Response('{}', { status: 404 })
			)
		);
		afterScheduling({ emailId: 'e3', sendAt: new Date(Date.now() + 10_000).toISOString(), undo: true, inMs: 10_000 }, restore);
		await vi.advanceTimersByTimeAsync(2_000);
		expect((await cancelScheduled('e3')).success).toBe(true);
		// Past the outcome check (10 s + 1.5 s), before any toast it made would go.
		await vi.advanceTimersByTimeAsync(10_500);
		expect(messages()).not.toContain('Message sent');
	});
});
