// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';

vi.mock('$app/state', () => ({ page: { data: { mailboxes: [{ id: 'IN', name: 'Inbox', role: 'inbox', parentId: null }] }, url: new URL('http://localhost/inbox') } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidateAll: vi.fn(async () => {}) }));

import EmailRowActions from './EmailRowActions.svelte';

const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }));
beforeEach(() => vi.stubGlobal('fetch', fetchMock));
afterEach(() => {
	cleanup();
	fetchMock.mockClear();
	vi.unstubAllGlobals();
});

function open(compact: boolean, props: Record<string, unknown> = {}) {
	return render(EmailRowActions, {
		props: { emailId: 'm1', isUnread: true, sourceMailboxId: 'IN', mailboxIds: { IN: true }, ...props },
		context: new Map<string, unknown>([
			['listMailboxId', () => 'IN'],
			['compactRowActions', () => compact]
		])
	});
}
const buttons = () => screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
const patches = () =>
	fetchMock.mock.calls.filter(([url, init]) => String(url) === '/api/email/m1' && init?.method === 'PATCH').map(([, init]) => JSON.parse(String(init?.body)));

// Safari QA-05: six buttons took half of the sender's line on a narrow list.
describe('EmailRowActions on a narrow list', () => {
	it('keeps every action on the row when the list is wide', () => {
		open(false);
		expect(buttons()).toEqual(['Archive', 'Star', 'Remind me later', 'Mark as read', 'Delete', 'More actions']);
	});

	it('keeps Archive, Delete and More on the row, and the rest in More', async () => {
		open(true);
		expect(buttons()).toEqual(['Archive', 'Delete', 'More actions']);
		await fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
		expect(screen.getAllByRole('menuitem').map((i) => i.textContent?.trim())).toEqual(['Star', 'Remind me later', 'Mark as read', 'Move to…']);
	});

	it('does from More what the row buttons do', async () => {
		open(true);
		await fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
		await fireEvent.click(screen.getByRole('menuitem', { name: 'Mark as read' }));
		await waitFor(() => expect(patches()).toEqual([{ action: 'markRead' }]));

		await fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
		await fireEvent.click(screen.getByRole('menuitem', { name: 'Star' }));
		await waitFor(() => expect(patches()).toEqual([{ action: 'markRead' }, { action: 'flag' }]));
	});

	it('opens Remind me later from More, and says what a starred, snoozed row can do', async () => {
		const view = open(true);
		await fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
		await fireEvent.click(screen.getByRole('menuitem', { name: 'Remind me later' }));
		await waitFor(() => expect(document.querySelector('[data-rml-picker]')).toBeTruthy());
		view.unmount();

		open(true, { isFlagged: true, hasReminder: true, isUnread: false });
		await fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
		expect(screen.getAllByRole('menuitem').map((i) => i.textContent?.trim())).toEqual(['Unstar', 'Unsnooze', 'Mark as unread', 'Move to…']);
	});
});
