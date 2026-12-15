// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { writable } from 'svelte/store';
import type { Email } from '$lib/jmap/types';
import type { InboxCategory } from '$lib/types/categories';

const mocks = vi.hoisted(() => ({
	page: {
		data: {
			activeAccountId: 'acct-1',
			mailboxes: [
				{ id: 'A', name: 'Projects', role: null, parentId: null, sortOrder: 0, totalEmails: 1, unreadEmails: 0 },
				{ id: 'TR', name: 'Trash', role: 'trash', parentId: null, sortOrder: 1, totalEmails: 1, unreadEmails: 0 }
			]
		},
		url: new URL('http://localhost/folder/A')
	}
}));

vi.mock('$app/state', () => ({ page: mocks.page }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidateAll: vi.fn() }));
vi.mock('$app/environment', () => ({ browser: true, dev: false, building: false }));

import EmailList from './EmailList.svelte';

function email(id: string, sender: string, mailboxId: string): Email {
	return {
		id,
		blobId: `b-${id}`,
		threadId: `t-${id}`,
		mailboxIds: { [mailboxId]: true },
		keywords: { $seen: true },
		from: [{ name: sender, email: `${sender.toLowerCase()}@example.test` }],
		to: [{ name: null, email: 'me@example.test' }],
		cc: null,
		subject: `Hello from ${sender}`,
		receivedAt: '2026-10-20T10:00:00Z',
		size: 100,
		preview: '',
		hasAttachment: false
	} as Email;
}

const fetchMock = vi.fn(
	async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 })
);
const bulkBodies = () =>
	fetchMock.mock.calls
		.filter(([url]) => String(url) === '/api/email/bulk')
		.map(([, init]) => JSON.parse(String(init?.body)));

/** The list header, where the bulk actions are (rows have their own). */
const bulkBar = () => within(document.querySelector('header') as HTMLElement);

function renderList(props: { emails: Email[]; title: string; mailboxId: string }) {
	return render(EmailList, {
		props: { ...props, total: props.emails.length },
		context: new Map<string, unknown>([
			['labels', []],
			['readingPane', writable(false)]
		])
	});
}

beforeEach(() => {
	vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
	cleanup();
	fetchMock.mockClear();
	vi.unstubAllGlobals();
});

describe('EmailList selection', () => {
	it('is dropped when the list moves to another folder', async () => {
		const projects = email('a1', 'Dana', 'A');
		const trashed = email('t1', 'Omar', 'TR');
		const { rerender } = renderList({ emails: [projects], title: 'Projects', mailboxId: 'A' });

		await fireEvent.click(screen.getByLabelText('Select email from Dana'));
		expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();

		// What SvelteKit does on /folder/A → /folder/TR: same component, new props.
		await rerender({ emails: [trashed], total: 1, title: 'Trash', mailboxId: 'TR' });
		expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();

		// Pressing Trash in Trash destroys what is selected, so it must only
		// ever be what this list shows.
		await fireEvent.click(screen.getByLabelText('Select email from Omar'));
		await fireEvent.click(bulkBar().getByTitle('Trash'));
		expect(bulkBodies()).toEqual([{ ids: ['t1'], action: 'trash', permanent: true }]);
	});

	it('loses rows that leave the list on a refresh, and keeps the rest', async () => {
		const a1 = email('a1', 'Dana', 'A');
		const a2 = email('a2', 'Omar', 'A');
		const { rerender } = renderList({ emails: [a1, a2], title: 'Projects', mailboxId: 'A' });

		await fireEvent.click(screen.getByLabelText('Select email from Dana'));
		await fireEvent.click(screen.getByLabelText('Select email from Omar'));

		// Another device moved a2 away; the list refreshes in place.
		await rerender({ emails: [a1], total: 1, title: 'Projects', mailboxId: 'A' });
		await fireEvent.click(bulkBar().getByTitle('Archive'));
		expect(bulkBodies()).toEqual([{ ids: ['a1'], action: 'archive' }]);
	});
});

describe('EmailList Trash', () => {
	const rowPatches = (id: string) =>
		fetchMock.mock.calls
			.filter(([url, init]) => String(url) === `/api/email/${id}` && init?.method === 'PATCH')
			.map(([, init]) => JSON.parse(String(init?.body)));

	it.each([
		['Starred', ''],
		['Search results', ''],
		['Work', 'WORK']
	])('never deletes for good from %s, even a message already in Trash', async (title, mailboxId) => {
		renderList({ emails: [email('t1', 'Omar', 'TR')], title, mailboxId });
		await fireEvent.click(screen.getByTitle('Delete'));
		await waitFor(() => expect(rowPatches('t1')).toHaveLength(1));
		expect(rowPatches('t1')[0]).toEqual({ action: 'trash' });

		await fireEvent.click(screen.getByLabelText('Select email from Omar'));
		await fireEvent.click(bulkBar().getByTitle('Trash'));
		expect(bulkBodies()).toEqual([{ ids: ['t1'], action: 'trash' }]);
	});

	it('deletes for good from a row in the Trash list, and opens its message knowing so', async () => {
		renderList({ emails: [email('t1', 'Omar', 'TR')], title: 'Trash', mailboxId: 'TR' });
		await fireEvent.click(screen.getByTitle('Delete'));
		await waitFor(() => expect(rowPatches('t1')).toHaveLength(1));
		expect(rowPatches('t1')[0]).toEqual({ action: 'trash', permanent: true });
		expect(screen.getByText('Hello from Omar').closest('a')!.getAttribute('href')).toBe('/email/t1?from=trash');
	});
});

describe('EmailList bulk notices', () => {
	/** What the bulk endpoint answers; everything else answers `{}`. */
	function bulkAnswers(body: unknown) {
		fetchMock.mockImplementation(async (input: RequestInfo | URL) =>
			String(input) === '/api/email/bulk'
				? new Response(JSON.stringify(body), { status: 200 })
				: new Response('{}', { status: 200 })
		);
	}
	afterEach(() => fetchMock.mockImplementation(async () => new Response('{}', { status: 200 })));

	it('says how many messages couldn’t be moved, and refreshes', async () => {
		const { toasts } = await import('$lib/stores/toast');
		const { get } = await import('svelte/store');
		const { invalidateAll } = await import('$app/navigation');
		vi.mocked(invalidateAll).mockClear();
		toasts.set([]);
		bulkAnswers({ success: true, failed: ['a2', 'a3', 'a4'] });
		renderList({ emails: ['a1', 'a2', 'a3', 'a4'].map((id) => email(id, `S${id}`, 'A')), title: 'Projects', mailboxId: 'A' });
		await fireEvent.click(screen.getByLabelText('Select email from Sa1'));
		await fireEvent.click(bulkBar().getByTitle('Archive'));
		await waitFor(() => expect(get(toasts).map((t) => t.message)).toEqual(['3 messages couldn’t be archived']));
		expect(invalidateAll).toHaveBeenCalled();
	});

	it('says nothing when every message was written', async () => {
		const { toasts } = await import('$lib/stores/toast');
		const { get } = await import('svelte/store');
		toasts.set([]);
		bulkAnswers({ success: true, failed: [] });
		renderList({ emails: [email('a1', 'Dana', 'A')], title: 'Projects', mailboxId: 'A' });
		await fireEvent.click(screen.getByLabelText('Select email from Dana'));
		await fireEvent.click(bulkBar().getByTitle('Spam'));
		await waitFor(() => expect(bulkBodies()).toHaveLength(1));
		await new Promise((r) => setTimeout(r, 10));
		expect(get(toasts)).toEqual([]);
	});
});

describe('EmailList switching Inbox tabs', () => {
	const unread = { important: 0, updates: 0, newsletters: 0, promotions: 0 };
	const inbox = (active: InboxCategory, emails: Email[], page = 1) => ({
		emails,
		total: 60,
		title: 'Inbox',
		mailboxId: 'A',
		page,
		pageSize: 25,
		totalPages: 3,
		inboxTabs: { active, unread }
	});

	function renderInbox(props: ReturnType<typeof inbox>) {
		return render(EmailList, {
			props,
			context: new Map<string, unknown>([
				['labels', []],
				['readingPane', writable(false)]
			])
		});
	}

	// The scroller under the tabs, and the column inside it that moves.
	const scroller = () =>
		document.querySelector('nav[aria-label="Inbox tabs"]')!.nextElementSibling as HTMLElement;
	const listBody = () => scroller().firstElementChild as HTMLElement;

	let animate: ReturnType<typeof vi.fn>;
	/** The keyframes the list's content was animated with, in order. */
	const listMotion = () =>
		animate.mock.calls
			.filter((_, i) => animate.mock.contexts[i] === listBody())
			.map(([keyframes]) => keyframes as Keyframe[]);
	const slides = () => listMotion().flatMap((k) => (k[0].transform ? [k[0].transform] : []));

	beforeEach(() => {
		animate = vi.fn(() => ({ cancel: vi.fn() }));
		// jsdom has no Web Animations API.
		(HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
	});

	afterEach(() => {
		delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
	});

	it('slides the new tab in from the side of the tab you moved to', async () => {
		const { rerender } = renderInbox(inbox('important', [email('i1', 'Dana', 'A')]));
		expect(listMotion()).toEqual([]);

		await rerender(inbox('promotions', [email('p1', 'Shop', 'A')]));
		expect(slides()).toEqual(['translateX(24px)']);
		expect(listMotion().some((k) => k[0].opacity === 0 && k[1].opacity === 1)).toBe(true);

		await rerender(inbox('updates', [email('u1', 'Bank', 'A')]));
		expect(slides()).toEqual(['translateX(24px)', 'translateX(-24px)']);
	});

	it('keeps still for a refresh and a page turn', async () => {
		const { rerender } = renderInbox(inbox('updates', [email('u1', 'Bank', 'A')]));
		// The realtime layer re-runs the load: same tab, new objects.
		await rerender(inbox('updates', [email('u1', 'Bank', 'A'), email('u2', 'Card', 'A')]));
		await rerender(inbox('updates', [email('u3', 'Shop', 'A')], 2));
		expect(listMotion()).toEqual([]);
	});

	it('starts the new tab at its top', async () => {
		const { rerender } = renderInbox(inbox('important', [email('i1', 'Dana', 'A')]));
		scroller().scrollTop = 400;
		await rerender(inbox('important', [email('i1', 'Dana', 'A')], 2));
		expect(scroller().scrollTop).toBe(400);
		await rerender(inbox('newsletters', [email('n1', 'Digest', 'A')]));
		expect(scroller().scrollTop).toBe(0);
	});

	it('only fades when less motion is asked for', async () => {
		vi.stubGlobal(
			'matchMedia',
			vi.fn((query: string) => ({ matches: query.includes('reduce'), media: query }))
		);
		const { rerender } = renderInbox(inbox('important', [email('i1', 'Dana', 'A')]));
		await rerender(inbox('promotions', [email('p1', 'Shop', 'A')]));
		expect(slides()).toEqual([]);
		expect(listMotion()).toEqual([[{ opacity: 0 }, { opacity: 1 }]]);
	});
});

describe('EmailList reading pane', () => {
	const data = mocks.page.data as Record<string, unknown>;
	const saved = { ...data };
	let server: Record<string, boolean> = {};

	function message(keywords: Record<string, boolean>): Email {
		return {
			...email('m1', 'Shop', 'I'),
			subject: 'Your order shipped',
			keywords: { $seen: true, ...keywords },
			attachments: [],
			htmlBody: [{ partId: '1', type: 'text/html' }],
			bodyValues: { '1': { value: '<p>Hi</p>' } }
		} as unknown as Email;
	}

	const tabs = (active: string) => ({ active, unread: { important: 0, updates: 0, newsletters: 0, promotions: 0 } }) as never;
	const detailFetches = () => fetchMock.mock.calls.filter(([u]) => String(u) === '/api/email/m1/detail').length;

	async function openInPane(keywords: Record<string, boolean>, active: string) {
		server = keywords;
		const view = render(EmailList, {
			props: { emails: [message(keywords)], total: 1, title: 'Inbox', mailboxId: 'I', inboxTabs: tabs(active) },
			context: new Map<string, unknown>([
				['labels', []],
				['readingPane', writable(true)]
			])
		});
		await fireEvent.click(screen.getByText('Your order shipped').closest('a') as HTMLElement, { button: 0, detail: 1 });
		await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Your order shipped' })).toBeTruthy());
		return view;
	}

	beforeEach(() => {
		Object.assign(data, {
			autoLoadImages: 'never',
			markReadDelay: 0,
			userEmail: 'me@example.test',
			inboxTabsOn: true,
			mailboxes: [{ id: 'I', name: 'Inbox', role: 'inbox', parentId: null, sortOrder: 0, totalEmails: 1, unreadEmails: 0 }]
		});
		mocks.page.url = new URL('http://localhost/inbox');
		fetchMock.mockImplementation(async (input: RequestInfo | URL) =>
			String(input) === '/api/email/m1/detail'
				? new Response(JSON.stringify(message(server)), { status: 200 })
				: new Response('{}', { status: 200 })
		);
	});
	afterEach(() => {
		for (const key of Object.keys(data)) delete data[key];
		Object.assign(data, saved);
		mocks.page.url = new URL('http://localhost/folder/A');
		fetchMock.mockImplementation(async () => new Response('{}', { status: 200 }));
	});

	it('shows the tab Jev gives the open message once the list refreshes', async () => {
		const { rerender } = await openInPane({}, 'important');
		expect(screen.queryByTitle(/^In the .* tab$/)).toBeNull();

		// Jev writes $cat_updates; the push refreshes the Important list, which
		// no longer has the message.
		server = { $cat_updates: true };
		await rerender({ emails: [], total: 0, title: 'Inbox', mailboxId: 'I', inboxTabs: tabs('important') });
		await waitFor(() => expect(screen.getByTitle('In the Updates tab')).toBeTruthy());
		expect(screen.getByRole('heading', { level: 1, name: 'Your order shipped' })).toBeTruthy();
	});

	it('follows the open message to another tab, from its row while the list still has it', async () => {
		const { rerender } = await openInPane({ $cat_updates: true }, 'updates');
		await waitFor(() => expect(screen.getByTitle('In the Updates tab')).toBeTruthy());
		const before = detailFetches();

		// Still in the list: its row says where it is, and nothing is fetched.
		await rerender({ emails: [message({ $cat_promotions: true })], total: 1, title: 'Inbox', mailboxId: 'I', inboxTabs: tabs('updates') });
		await waitFor(() => expect(screen.getByTitle('In the Promotions tab')).toBeTruthy());
		expect(screen.queryByTitle('In the Updates tab')).toBeNull();
		expect(detailFetches()).toBe(before);

		// Moved to Important: it leaves the list, and is read again.
		server = {};
		await rerender({ emails: [], total: 0, title: 'Inbox', mailboxId: 'I', inboxTabs: tabs('updates') });
		await waitFor(() => expect(screen.queryByTitle(/^In the .* tab$/)).toBeNull());
		expect(detailFetches()).toBe(before + 1);
	});

	it('closes when the account changes, so its buttons can’t act on the new account’s message with the same id', async () => {
		const { rerender } = await openInPane({}, 'important');
		const before = detailFetches();
		data.activeAccountId = 'acct-2';
		// The new account's Inbox, where another message happens to be m1 too.
		const theirs = { ...message({}), subject: 'Someone else’s m1' } as Email;
		await rerender({ emails: [theirs], total: 1, title: 'Inbox', mailboxId: 'I', inboxTabs: tabs('important') });
		await waitFor(() => expect(screen.queryByRole('heading', { level: 1, name: 'Your order shipped' })).toBeNull());
		expect(screen.queryByRole('button', { name: /trash/i })).toBeNull();
		// Nor is the old message read again, under the new account.
		expect(detailFetches()).toBe(before);
		data.activeAccountId = 'acct-1';
	});
});

describe('EmailList divider beside the reading pane', () => {
	const props = () => ({ emails: [email('m1', 'Dana', 'A')], total: 1, title: 'Inbox', mailboxId: 'A' });
	const open = () =>
		render(EmailList, {
			props: props(),
			context: new Map<string, unknown>([
				['labels', []],
				['readingPane', writable(true)]
			])
		});
	const listColumn = () =>
		(screen.getByRole('separator', { name: 'Resize the message list' }).previousElementSibling as HTMLElement).style.width;

	afterEach(async () => {
		(await import('$lib/stores/paneWidths')).listWidth.set(420);
	});

	it('keeps the width you set when another folder opens a new list', async () => {
		open();
		expect(listColumn()).toBe('420px');
		await fireEvent.keyDown(screen.getByRole('separator', { name: 'Resize the message list' }), { key: 'ArrowRight', shiftKey: true });
		expect(listColumn()).toBe('484px');

		// Each folder is its own page: the list is replaced, not reused.
		cleanup();
		open();
		expect(listColumn()).toBe('484px');
		expect(document.cookie).toContain('pane_list_width=484');
	});

	it('goes back to the default on a double-click', async () => {
		open();
		const divider = screen.getByRole('separator', { name: 'Resize the message list' });
		await fireEvent.keyDown(divider, { key: 'End' });
		expect(listColumn()).toBe('900px');
		await fireEvent.dblClick(divider);
		expect(listColumn()).toBe('420px');
	});
});

describe('EmailList dates', () => {
	it('has no date headings, and each row carries its own date', () => {
		const today = new Date();
		today.setHours(9, 30, 0, 0);
		const yesterday = new Date(today);
		yesterday.setDate(today.getDate() - 1);
		const lastYear = new Date(today.getFullYear() - 1, 2, 14, 9);
		render(EmailList, {
			props: {
				emails: [
					{ ...email('a', 'Dana', 'A'), receivedAt: today.toISOString() },
					{ ...email('b', 'Elaine', 'A'), receivedAt: yesterday.toISOString() },
					{ ...email('c', 'Old', 'A'), receivedAt: lastYear.toISOString() }
				],
				total: 3,
				title: 'Inbox',
				mailboxId: 'A'
			},
			context: new Map<string, unknown>([
				['labels', []],
				['readingPane', writable(false)]
			])
		});
		// The old collapsible headings were buttons naming the day.
		expect(screen.queryByRole('button', { name: /^(today|yesterday)/i })).toBeNull();
		const times = [...document.querySelectorAll('time')].map((t) => t.textContent?.trim());
		expect(times).toEqual([
			today.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
			'Yesterday',
			lastYear.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
		]);
	});
});

describe('EmailList Undo after a bulk move', () => {
	it('offers Undo after archiving from a folder, and puts the messages back there', async () => {
		const { toasts } = await import('$lib/stores/toast');
		const { get } = await import('svelte/store');
		toasts.set([]);
		fetchMock.mockImplementation(async (input: RequestInfo | URL) =>
			String(input) === '/api/email/bulk' ? new Response(JSON.stringify({ success: true, failed: [] }), { status: 200 }) : new Response('{}', { status: 200 })
		);
		renderList({ emails: [email('a1', 'Dana', 'A'), email('a2', 'Omar', 'A')], title: 'Projects', mailboxId: 'A' });
		await fireEvent.click(screen.getByLabelText('Select email from Dana'));
		await fireEvent.click(screen.getByLabelText('Select email from Omar'));
		await fireEvent.click(bulkBar().getByTitle('Archive'));
		await waitFor(() => expect(get(toasts).map((t) => t.message)).toEqual(['2 messages archived']));
		get(toasts)[0].action!.onClick();
		await waitFor(() => expect(bulkBodies()).toHaveLength(2));
		expect(bulkBodies()[1]).toEqual({ ids: ['a1', 'a2'], action: 'moveTo', targetMailboxId: 'A' });
		fetchMock.mockImplementation(async () => new Response('{}', { status: 200 }));
	});

	it('offers no Undo when deleting for good from Trash', async () => {
		const { toasts } = await import('$lib/stores/toast');
		const { get } = await import('svelte/store');
		toasts.set([]);
		const confirmSpy = vi.fn(() => true);
		vi.stubGlobal('confirm', confirmSpy);
		renderList({ emails: [email('t1', 'Omar', 'TR')], title: 'Trash', mailboxId: 'TR' });
		await fireEvent.click(screen.getByLabelText('Select email from Omar'));
		await fireEvent.click(bulkBar().getByTitle('Trash'));
		await waitFor(() => expect(bulkBodies()).toHaveLength(1));
		await new Promise((r) => setTimeout(r, 10));
		expect(get(toasts).some((t) => t.action?.label === 'Undo')).toBe(false);
	});
});

describe('EmailList Undo from a conversation row', () => {
	// A conversation in Projects: Dana's message there, and your reply in Sent.
	const conversation = {
		threadId: 't-a1',
		ids: ['s1', 'a1'],
		idsHere: ['a1'],
		unreadIds: [],
		flaggedIds: [],
		latestId: 'a1',
		participants: [],
		hasAttachment: false,
		hasDraft: false,
		mailboxIds: { A: true, SN: true }
	};
	const rowOf = (subject: string) => within(screen.getByText(subject).closest('a') as HTMLElement);

	beforeEach(async () => {
		(await import('$lib/stores/toast')).toasts.set([]);
		(mocks.page.data as Record<string, unknown>).threads = { 't-a1': conversation };
	});
	afterEach(() => {
		delete (mocks.page.data as Record<string, unknown>).threads;
	});

	it('offers no Undo for Trash, which also took your reply out of Sent', async () => {
		const { toasts } = await import('$lib/stores/toast');
		const { get } = await import('svelte/store');
		renderList({ emails: [email('a1', 'Dana', 'A')], title: 'Projects', mailboxId: 'A' });
		await fireEvent.click(rowOf('Hello from Dana').getByTitle('Delete'));
		await waitFor(() => expect(bulkBodies()).toEqual([{ ids: ['s1', 'a1'], action: 'trash' }]));
		await new Promise((r) => setTimeout(r, 10));
		expect(get(toasts).some((t) => t.action?.label === 'Undo')).toBe(false);
	});

	it('offers Undo for Archive, which moved only the message that was in this folder', async () => {
		const { toasts } = await import('$lib/stores/toast');
		const { get } = await import('svelte/store');
		renderList({ emails: [email('a1', 'Dana', 'A')], title: 'Projects', mailboxId: 'A' });
		await fireEvent.click(rowOf('Hello from Dana').getByTitle('Archive'));
		await waitFor(() => expect(get(toasts).map((t) => t.message)).toEqual(['Archived']));
		get(toasts)[0].action!.onClick();
		await waitFor(() => expect(bulkBodies()).toEqual([{ ids: ['a1'], action: 'moveTo', targetMailboxId: 'A' }]));
	});
});

describe('EmailList empty states', () => {
	afterEach(() => {
		mocks.page.url = new URL('http://localhost/folder/A');
	});

	it('says a quick filter hides messages and offers to clear it, rather than calling the folder empty', async () => {
		const { goto } = await import('$app/navigation');
		mocks.page.url = new URL('http://localhost/folder/A?filter=unread');
		renderList({ emails: [], title: 'Projects', mailboxId: 'A' });
		expect(document.querySelector('[data-empty-title]')?.textContent).toBe('No unread messages here');
		await fireEvent.click(screen.getByRole('button', { name: 'Show all messages' }));
		expect(goto).toHaveBeenCalledWith('/folder/A', { keepFocus: true, noScroll: true });
	});

	it('uses the account’s own name for its deleted-items folder', () => {
		renderList({ emails: [], title: 'Trash', mailboxId: 'TR' });
		expect(document.querySelector('[data-empty-title]')?.textContent).toBe('Trash is empty');
	});

	it('says Star messages to find them here for Starred', () => {
		renderList({ emails: [], title: 'Starred', mailboxId: '' });
		expect(document.querySelector('[data-empty-title]')?.textContent).toBe('Star messages to find them here');
	});
});

// Safari QA-02: what each row says to a screen reader.
describe('EmailList row names', () => {
	const row = (name: string | RegExp) => screen.getByRole('link', { name });

	it('says Unread once on each unread row and on no other, with who, what and when', () => {
		const unread = { ...email('a1', 'Dana', 'A'), keywords: {}, preview: 'https://trk.shop.example/c/eJxVjDsOwjAQRK9ibY0 See what is new.' } as Email;
		const read = { ...email('a2', 'Omar', 'A'), hasAttachment: true, keywords: { $seen: true, $flagged: true } } as Email;
		renderList({ emails: [unread, read], title: 'Projects', mailboxId: 'A' });

		const names = screen.getAllByRole('link').map((a) => a.getAttribute('aria-label') ?? '');
		expect(names).toHaveLength(2);
		expect(names[0]).toMatch(/^Unread, Dana, Hello from Dana, /);
		expect(names[0].match(/unread/gi)).toHaveLength(1);
		expect(names[1]).toMatch(/^Omar, Hello from Omar, .*, has attachment, starred$/);
		// Nothing from the body or the row's buttons is in the name.
		for (const name of names) expect(name).not.toMatch(/https?:|Archive|Mark as|Select email|See what is new/);
		expect(row(/^Unread, Dana/)).toBeTruthy();
		expect(screen.queryByRole('link', { name: /^Unread, Omar/ })).toBeNull();
	});

	it('gives the tidied preview as the row’s description, apart from its name', () => {
		const unread = { ...email('a1', 'Dana', 'A'), keywords: {}, preview: 'https://trk.shop.example/c/eJxVjDsOwjAQRK9ibY0 See what is new.' } as Email;
		renderList({ emails: [unread, email('a2', 'Omar', 'A')], title: 'Projects', mailboxId: 'A' });
		const link = row(/^Unread, Dana/);
		const described = document.getElementById(link.getAttribute('aria-describedby') ?? '');
		expect(described?.textContent?.trim()).toBe('See what is new.');
		// No preview, nothing to describe the row with.
		expect(row(/^Omar/).hasAttribute('aria-describedby')).toBe(false);
	});

	it('hides the dot from the accessibility tree, so unread is said once', () => {
		const unread = { ...email('a1', 'Dana', 'A'), keywords: {} } as Email;
		renderList({ emails: [unread], title: 'Projects', mailboxId: 'A' });
		expect(document.querySelector('.bg-unread')?.getAttribute('aria-hidden')).toBe('true');
	});

	it('keeps the whole sender on the name for a pointer', () => {
		renderList({ emails: [email('a1', 'Dana', 'A')], title: 'Projects', mailboxId: 'A' });
		expect(screen.getByText('Dana').getAttribute('title')).toBe('Dana <dana@example.test>');
	});

	it('leaves a row unread when only focus moves to it', async () => {
		const unread = { ...email('a1', 'Dana', 'A'), keywords: {} } as Email;
		renderList({ emails: [unread], title: 'Projects', mailboxId: 'A' });
		const link = row(/^Unread, Dana/);
		link.focus();
		await fireEvent.focus(link);
		await new Promise((r) => setTimeout(r, 20));
		// Nothing was written to the message (the list may still warm up sender pictures).
		expect(fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api/email'))).toEqual([]);
		expect(row(/^Unread, Dana/)).toBeTruthy();
	});
});

// Safari QA-04: the empty reading pane's prompt and the editor are one or the other.
describe('EmailList empty reading pane while writing', () => {
	function withPane() {
		return render(EmailList, {
			props: { emails: [email('a1', 'Dana', 'A')], total: 1, title: 'Projects', mailboxId: 'A' },
			context: new Map<string, unknown>([
				['labels', []],
				['readingPane', writable(true)]
			])
		});
	}
	const prompt = () => screen.queryByText('Select a message to read');

	it('shows the prompt until a message is written in the pane, and again after', async () => {
		const { composer, closeCompose, openCompose, setMode } = await import('$lib/stores/compose');
		const { get } = await import('svelte/store');
		withPane();
		expect(prompt()).toBeTruthy();

		openCompose({}, { mode: 'integrated' });
		await waitFor(() => expect(prompt()).toBeNull());
		expect(screen.queryByText(/Search with/)).toBeNull();
		// The list stays: mail navigation is still there beside the editor.
		expect(screen.getByText('Hello from Dana')).toBeTruthy();

		setMode('minimized');
		await waitFor(() => expect(prompt()).toBeTruthy());
		setMode('integrated');
		await waitFor(() => expect(prompt()).toBeNull());
		// Floating and Focus leave the pane free, so it says what it is for.
		setMode('popup');
		await waitFor(() => expect(prompt()).toBeTruthy());

		closeCompose();
		expect(get(composer).mode).toBe('closed');
		await waitFor(() => expect(prompt()).toBeTruthy());
	});
});
