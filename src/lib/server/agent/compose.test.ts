import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Email } from '$lib/jmap/types';

const mocks = vi.hoisted(() => ({
	getEmailDetail: vi.fn(),
	sendEmail: vi.fn(),
	getMailboxes: vi.fn()
}));

vi.mock('$lib/jmap/auth', () => ({ createClient: () => ({}) }));
vi.mock('$lib/jmap/email', () => ({ getEmailDetail: mocks.getEmailDetail, sendEmail: mocks.sendEmail, saveDraft: vi.fn() }));
vi.mock('$lib/jmap/mailbox', () => ({ getMailboxes: mocks.getMailboxes }));
vi.mock('$lib/server/db/queries/identities', () => ({ listIdentities: () => [] }));
vi.mock('$lib/server/identity-resolve', () => ({ resolveIdentity: () => ({ id: 'I1', name: 'Odai', email: 'odai@example.test' }) }));
vi.mock('$lib/server/scheduled-send', () => ({ scheduleSend: vi.fn() }));
vi.mock('$lib/server/ai/chat', () => ({ runChat: vi.fn() }));

import { sendSavedDraft } from './compose';

const auth = { accountId: 'acct' } as never;

function draft(over: Partial<Email>): Email {
	return {
		id: 'D1',
		keywords: { $draft: true },
		from: [{ name: 'Odai', email: 'odai@example.test' }],
		to: [],
		cc: [],
		bcc: [],
		subject: 'Hi',
		bodyValues: { '1': { value: '<p>Hi <img src="cid:logo@x"></p>' } },
		htmlBody: [{ partId: '1', type: 'text/html' }],
		attachments: [],
		...over
	} as unknown as Email;
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.getMailboxes.mockResolvedValue([
		{ id: 'DR', role: 'drafts', name: 'Drafts' },
		{ id: 'SE', role: 'sent', name: 'Sent' }
	]);
	mocks.sendEmail.mockResolvedValue({ success: true });
});

describe('sendSavedDraft', () => {
	it('sends a picture the body draws inline, under its Content-ID', async () => {
		mocks.getEmailDetail.mockResolvedValue(
			draft({
				to: [{ name: null, email: 'dana@example.test' }],
				attachments: [
					{ blobId: 'B1', name: 'logo.png', type: 'image/png', size: 10, cid: 'logo@x' },
					{ blobId: 'B2', name: 'report.pdf', type: 'application/pdf', size: 20, cid: null }
				] as never
			})
		);
		const result = await sendSavedDraft(auth, 'm1', 'odai@example.test', 'D1', 0);
		expect(result).toMatchObject({ success: true, to: ['dana@example.test'] });
		const compose = mocks.sendEmail.mock.calls[0][2];
		expect(compose.attachments).toEqual([
			{ blobId: 'B1', name: 'logo.png', type: 'image/png', size: 10, cid: 'logo@x' },
			{ blobId: 'B2', name: 'report.pdf', type: 'application/pdf', size: 20, cid: null }
		]);
	});

	it('sends a draft that has only Bcc recipients', async () => {
		mocks.getEmailDetail.mockResolvedValue(draft({ bcc: [{ name: null, email: 'secret@example.test' }] }));
		const result = await sendSavedDraft(auth, 'm1', 'odai@example.test', 'D1', 0);
		expect(result).toMatchObject({ success: true, to: ['secret@example.test'] });
		expect(mocks.sendEmail.mock.calls[0][2]).toMatchObject({ to: [], bcc: [{ email: 'secret@example.test' }] });
	});

	it('refuses a draft with no recipient at all', async () => {
		mocks.getEmailDetail.mockResolvedValue(draft({}));
		expect(await sendSavedDraft(auth, 'm1', 'odai@example.test', 'D1', 0)).toEqual({ success: false, error: 'The draft has no recipient' });
		expect(mocks.sendEmail).not.toHaveBeenCalled();
	});
});
