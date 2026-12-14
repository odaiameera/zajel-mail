import { afterEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { toasts } from '$lib/stores/toast';
import { doneText, offerUndo, reverse, undoOrigin } from './mail-undo';

const mailboxes = [
	{ id: 'IN', name: 'Inbox', role: 'inbox', parentId: null },
	{ id: 'AR', name: 'Archive', role: 'archive', parentId: null },
	{ id: 'TR', name: 'Deleted Items', role: 'trash', parentId: null },
	{ id: 'CL', name: 'Clients', role: null, parentId: null },
	{ id: 'LBLS', name: 'Labels', role: null, parentId: null },
	{ id: 'WORK', name: 'Work', role: null, parentId: 'LBLS' }
];
const inInbox = [{ IN: true }];

afterEach(() => toasts.set([]));

describe('undoOrigin', () => {
	it('offers Undo for archive, Trash and a move out of a folder the messages are in', () => {
		expect(undoOrigin({ action: 'archive', sourceMailboxId: 'IN', mailboxes, filedIn: inInbox })).toBe('IN');
		expect(undoOrigin({ action: 'trash', sourceMailboxId: 'CL', mailboxes, filedIn: [{ CL: true, WORK: true }] })).toBe('CL');
		expect(undoOrigin({ action: 'moveTo', targetMailboxId: 'CL', sourceMailboxId: 'IN', mailboxes, filedIn: inInbox })).toBe('IN');
	});

	it('offers no Undo where it would mislead', () => {
		// Deleting for good keeps its confirmation, with no Undo.
		expect(undoOrigin({ action: 'trash', permanent: true, sourceMailboxId: 'TR', mailboxes, filedIn: [{ TR: true }] })).toBeNull();
		// From a label list, Search or Starred: the folder isn't known.
		expect(undoOrigin({ action: 'archive', sourceMailboxId: 'WORK', mailboxes, filedIn: [{ IN: true, WORK: true }] })).toBeNull();
		expect(undoOrigin({ action: 'archive', sourceMailboxId: null, mailboxes, filedIn: inInbox })).toBeNull();
		// A message not actually in the list's folder.
		expect(undoOrigin({ action: 'archive', sourceMailboxId: 'IN', mailboxes, filedIn: [{ CL: true }] })).toBeNull();
		// Adding a label moves nothing.
		expect(undoOrigin({ action: 'moveTo', targetMailboxId: 'WORK', sourceMailboxId: 'IN', mailboxes, filedIn: inInbox })).toBeNull();
		// Archiving what is already in Archive, and actions that aren't moves.
		expect(undoOrigin({ action: 'archive', sourceMailboxId: 'AR', mailboxes, filedIn: [{ AR: true }] })).toBeNull();
		expect(undoOrigin({ action: 'markRead', sourceMailboxId: 'IN', mailboxes, filedIn: inInbox })).toBeNull();
	});
});

describe('reverse', () => {
	it('restores from Trash one by one to the original folder, and reports the ones that failed', async () => {
		const fetchImpl = vi.fn(async (url: string, _init?: RequestInit) => new Response('{}', { status: url.includes('e2') ? 500 : 200 }));
		const failed = await reverse({ ids: ['e1', 'e2'], action: 'trash', origin: 'CL' }, fetchImpl as unknown as typeof fetch);
		expect(failed).toEqual(['e2']);
		expect(fetchImpl.mock.calls.map(([url, init]) => [url, JSON.parse(String(init?.body))])).toEqual([
			['/api/email/e1', { action: 'restore', mailboxId: 'CL' }],
			['/api/email/e2', { action: 'restore', mailboxId: 'CL' }]
		]);
	});

	it('moves archived or moved mail back in one request', async () => {
		const fetchImpl = vi.fn(async () => Response.json({ success: true, failed: [] }));
		expect(await reverse({ ids: ['e1', 'e2'], action: 'archive', origin: 'IN' }, fetchImpl as unknown as typeof fetch)).toEqual([]);
		expect(JSON.parse(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ ids: ['e1', 'e2'], action: 'moveTo', targetMailboxId: 'IN' });
	});

	it('counts every message as not undone when the request fails', async () => {
		const fetchImpl = vi.fn(async () => {
			throw new TypeError('offline');
		});
		expect(await reverse({ ids: ['e1'], action: 'moveTo', origin: 'IN' }, fetchImpl as unknown as typeof fetch)).toEqual(['e1']);
	});
});

describe('offerUndo', () => {
	it('undoes once however often Undo is pressed, and says where the mail is', async () => {
		const fetchImpl = vi.fn(async () => Response.json({ success: true, failed: [] }));
		const refresh = vi.fn(async () => {});
		offerUndo({ ids: ['e1'], action: 'archive', origin: 'IN' }, { message: 'Archived', originName: 'Inbox', refresh, fetchImpl: fetchImpl as unknown as typeof fetch });
		const toast = get(toasts)[0];
		expect(toast).toMatchObject({ message: 'Archived', duration: 8000, action: { label: 'Undo' } });
		toast.action!.onClick();
		toast.action!.onClick();
		await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
		expect(fetchImpl).toHaveBeenCalledTimes(1);
		expect(get(toasts).at(-1)?.message).toBe('Back in Inbox');
	});

	it('keeps quick successive actions apart', async () => {
		const fetchImpl = vi.fn(async () => Response.json({ success: true, failed: [] }));
		const refresh = async () => {};
		offerUndo({ ids: ['e1'], action: 'archive', origin: 'IN' }, { message: 'Archived', originName: 'Inbox', refresh, fetchImpl: fetchImpl as unknown as typeof fetch });
		offerUndo({ ids: ['e2'], action: 'moveTo', origin: 'CL' }, { message: 'Moved to Receipts', originName: 'Clients', refresh, fetchImpl: fetchImpl as unknown as typeof fetch });
		get(toasts)[1].action!.onClick();
		await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
		expect(JSON.parse(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toMatchObject({ ids: ['e2'], targetMailboxId: 'CL' });
	});

	it('says plainly when the reversal failed', async () => {
		const fetchImpl = vi.fn(async () => new Response('{}', { status: 500 }));
		const refresh = vi.fn(async () => {});
		offerUndo({ ids: ['e1', 'e2'], action: 'archive', origin: 'IN' }, { message: '2 messages archived', originName: 'Inbox', refresh, fetchImpl: fetchImpl as unknown as typeof fetch });
		get(toasts)[0].action!.onClick();
		await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
		expect(get(toasts).at(-1)?.message).toBe('Couldn’t undo for 2 messages. They are still where you moved them.');
	});
});

describe('doneText', () => {
	it('says what was done', () => {
		expect(doneText({ ids: ['a'], action: 'archive' })).toBe('Archived');
		expect(doneText({ ids: ['a', 'b', 'c'], action: 'trash' })).toBe('3 messages moved to Trash');
		expect(doneText({ ids: ['a'], action: 'moveTo' }, 'Receipts')).toBe('Moved to Receipts');
	});
});
