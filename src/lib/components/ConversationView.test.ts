// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import type { Email } from '$lib/jmap/types';
import { LABELS_CONTEXT } from '$lib/types/labels';

const mocks = vi.hoisted(() => ({
	page: {
		data: { mailboxes: [{ id: 'inbox', name: 'Inbox', role: 'inbox', parentId: null }], userEmail: 'me@example.test', autoLoadImages: 'never' },
		url: new URL('http://localhost/inbox')
	}
}));
vi.mock('$app/state', () => ({ page: mocks.page }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidateAll: vi.fn() }));
vi.mock('$app/environment', () => ({ browser: true, dev: false, building: false }));

import ConversationView from './ConversationView.svelte';

function message(i: number, unread = false): Email {
	return {
		id: `m${i}`,
		blobId: `b${i}`,
		threadId: 't1',
		mailboxIds: { inbox: true },
		keywords: unread ? {} : { $seen: true },
		from: [{ name: `Person ${i}`, email: `p${i}@example.test` }],
		to: [{ name: null, email: 'me@example.test' }],
		cc: null,
		subject: 'A long thread',
		receivedAt: new Date(Date.UTC(2026, 9, 1 + i)).toISOString(),
		size: 100,
		preview: `Message number ${i}`,
		hasAttachment: false,
		attachments: [],
		textBody: [{ partId: '1', type: 'text/plain' }],
		htmlBody: [{ partId: '1', type: 'text/plain' }],
		bodyValues: { '1': { value: `Body ${i}` } }
	} as unknown as Email;
}

beforeEach(() => vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 }))));
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe('ConversationView', () => {
	it('opens a long thread with an unread message in the middle, folding the runs either side of it', () => {
		const messages = Array.from({ length: 10 }, (_, i) => message(i + 1, i + 1 === 5));
		const details = Object.fromEntries([messages[4], messages[9]].map((m) => [m.id, m]));
		render(ConversationView, {
			props: { thread: { threadId: 't1', messages, details, binned: 0 } },
			context: new Map<unknown, unknown>([[LABELS_CONTEXT, { labels: [] }]])
		});
		// Two folded runs: they used to share one key, which throws in Svelte 5.
		expect(screen.getAllByRole('button', { name: /earlier messages/ })).toHaveLength(2);
		expect(screen.getAllByTitle('Email content').length).toBeGreaterThanOrEqual(1);
	});
});
