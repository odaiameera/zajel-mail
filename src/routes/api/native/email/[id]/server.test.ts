import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';

const mocks = vi.hoisted(() => ({
	shell: vi.fn(),
	page: vi.fn(),
	getEmailDetail: vi.fn(),
	senderInContacts: vi.fn(),
	fetchSession: vi.fn()
}));
vi.mock('../../../../(app)/+layout.server', () => ({ load: mocks.shell }));
vi.mock('../../../../(app)/email/[id]/+page.server', () => ({ load: mocks.page }));
vi.mock('$lib/jmap/auth', () => ({ createClient: () => ({}), fetchSession: mocks.fetchSession }));
vi.mock('$lib/jmap/email', () => ({ getEmailDetail: mocks.getEmailDetail }));
vi.mock('$lib/server/trust-sender', () => ({ senderInContacts: mocks.senderInContacts }));

import { GET } from './+server';

const REMOTE = '<img src="https://cdn.example.com/a.png">';

function detail(id: string, from: string, html = REMOTE) {
	return {
		id,
		mailboxIds: { in: true },
		from: [{ name: null, email: from }],
		subject: 'Hi',
		keywords: {},
		htmlBody: [{ partId: '1', blobId: 'b', type: 'text/html', name: null }],
		textBody: [],
		bodyValues: { '1': { value: html } },
		attachments: []
	};
}

async function open(path: string, id = 'm2') {
	const url = new URL(`http://localhost/api/native/email/${path}`);
	const res = await GET({
		url,
		params: { id },
		locals: { user: { id: 'u1' }, auth: { accountId: 'acc' } },
		cookies: {},
		request: new Request(url)
	} as unknown as RequestEvent as never);
	return { status: res.status, body: (await res.json()) as { email: { id: string }; thread: unknown; reading: Record<string, { remoteAllowed: boolean; blockedRemote: number }> } };
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.shell.mockResolvedValue({ mailboxes: [], autoLoadImages: 'contacts_only' });
	mocks.fetchSession.mockResolvedValue({});
	mocks.senderInContacts.mockImplementation(async (_client: unknown, _session: unknown, address: string) => address === 'dana@example.test');
	const m1 = detail('m1', 'dana@example.test');
	const m2 = detail('m2', 'stranger@example.org');
	const m3 = detail('m3', 'stranger@example.org', '<p>No pictures</p>');
	mocks.page.mockResolvedValue({ email: m2, thread: { threadId: 't', messages: [m1, m2, m3], details: { m1, m2, m3 }, binned: 0 } });
	mocks.getEmailDetail.mockResolvedValue(m2);
});

describe('an open message, for the app', () => {
	it('is the message page’s load, with every message it carries prepared for reading', async () => {
		const { status, body } = await open('m2');
		expect(status).toBe(200);
		expect(body.email.id).toBe('m2');
		expect(body.thread).toMatchObject({ threadId: 't' });
		expect(Object.keys(body.reading).sort()).toEqual(['m1', 'm2', 'm3']);
		expect(mocks.page.mock.calls[0][0]).toMatchObject({ params: { id: 'm2' } });
	});

	it('loads remote images for a contact’s message and not for a stranger’s, under contacts only', async () => {
		const { body } = await open('m2');
		expect(body.reading.m1).toMatchObject({ remoteAllowed: true, blockedRemote: 0 });
		expect(body.reading.m2).toMatchObject({ remoteAllowed: false, blockedRemote: 1 });
		// One look per sender, and none for a message with nothing remote in it.
		expect(mocks.senderInContacts).toHaveBeenCalledTimes(2);
	});

	it('treats an address book that can’t be read as "not a contact"', async () => {
		mocks.fetchSession.mockRejectedValue(new Error('down'));
		const { status, body } = await open('m2');
		expect(status).toBe(200);
		expect(body.reading.m1.remoteAllowed).toBe(false);
	});

	it('loads the asked message’s images when told to, and only that message’s', async () => {
		mocks.shell.mockResolvedValue({ mailboxes: [], autoLoadImages: 'never' });
		const { body } = await open('m2?load=1');
		expect(body.reading.m2.remoteAllowed).toBe(true);
		expect(body.reading.m1.remoteAllowed).toBe(false);
	});

	it('gives one message alone when asked, without loading its conversation', async () => {
		const { body } = await open('m2?single=1');
		expect(body.thread).toBeNull();
		expect(Object.keys(body.reading)).toEqual(['m2']);
		expect(mocks.page).not.toHaveBeenCalled();
		expect(mocks.getEmailDetail).toHaveBeenCalledWith(expect.anything(), 'acc', 'm2');
	});

	it('is a 409 while the mail account needs attention, like every page under the shell', async () => {
		const { redirect } = await import('@sveltejs/kit');
		mocks.shell.mockImplementation(() => redirect(303, '/reauth'));
		const { status } = await open('m2');
		expect(status).toBe(409);
		expect(mocks.page).not.toHaveBeenCalled();
	});
});
