import { describe, expect, it, vi } from 'vitest';
import type { Email } from '$lib/jmap/types';
import { imagePolicy, readingOf, readingUnder } from './reading.server';

function message(over: Partial<Email> & { html?: string } = {}): Email {
	const { html = '<p>Hello</p>', ...rest } = over;
	return {
		id: 'm1',
		blobId: 'b',
		threadId: 't',
		mailboxIds: { in: true },
		from: [{ name: 'Dana', email: 'Dana@Example.test' }],
		to: [{ name: null, email: 'me@example.test' }],
		cc: null,
		subject: 'Hello',
		receivedAt: '2026-12-01T10:00:00Z',
		size: 1,
		preview: '',
		keywords: {},
		hasAttachment: false,
		htmlBody: [{ partId: '1', blobId: 'b1', type: 'text/html', name: null }],
		textBody: [],
		bodyValues: { '1': { value: html, isEncodingProblem: false, isTruncated: false } },
		attachments: [],
		...rest
	};
}

const REMOTE = '<p>Hi</p><img src="https://cdn.example.com/a.png"><img src="cid:logo@x">';
const LOGO = { partId: '2', blobId: 'blob-logo', type: 'image/png', name: 'logo.png', size: 10, cid: 'logo@x', disposition: 'inline' };

describe('a message prepared for reading', () => {
	it('sends remote images through the proxy when they are allowed, and the message’s own parts always', () => {
		const reading = readingOf(message({ html: REMOTE, attachments: [LOGO] }), true);
		expect(reading.html).toContain('/api/image-proxy?url=https%3A%2F%2Fcdn.example.com%2Fa.png');
		expect(reading.html).toContain('/api/email/m1/attachment/blob-logo');
		expect(reading).toMatchObject({ remoteAllowed: true, blockedRemote: 0, inlineBlobIds: ['blob-logo'] });
	});

	it('blocks remote images when they are not, and counts them', () => {
		const reading = readingOf(message({ html: REMOTE, attachments: [LOGO] }), false);
		expect(reading.html).not.toContain('cdn.example.com');
		expect(reading.html).not.toContain('/api/image-proxy');
		expect(reading.html).toContain('/api/email/m1/attachment/blob-logo');
		expect(reading).toMatchObject({ remoteAllowed: false, blockedRemote: 1 });
	});

	it('takes out what loads or navigates outside an image rule’s reach, as the reading view does', () => {
		const reading = readingOf(
			message({ html: '<link rel="dns-prefetch" href="//t.example.com"><meta http-equiv="refresh" content="0;url=https://x.example"><p>Hi</p>' }),
			true
		);
		expect(reading.html).toBe('<p>Hi</p>');
	});

	it('shows a text-only message as text', () => {
		const reading = readingOf(
			message({
				htmlBody: [{ partId: '1', blobId: 'b1', type: 'text/plain', name: null }],
				textBody: [{ partId: '1', blobId: 'b1', type: 'text/plain', name: null }],
				html: 'a < b'
			}),
			false
		);
		expect(reading.html).toContain('<pre');
		expect(reading.html).toContain('a &lt; b');
	});

	it('finds a sign-in code, but not in a draft', () => {
		const code = { subject: 'Your verification code', html: '<p>Your verification code is 482913. It expires in 10 minutes.</p>' };
		expect(readingOf(message(code), false).code).toEqual({ code: '482913', display: '482913' });
		expect(readingOf(message({ ...code, keywords: { $draft: true } }), false).code).toBeNull();
		expect(readingOf(message(), false).code).toBeNull();
	});

	it('says what unsubscribing offers', () => {
		const list = message({
			'header:list-unsubscribe': ' <https://news.example.com/u/1>, <mailto:leave@news.example.com>',
			'header:list-unsubscribe-post:asText': 'List-Unsubscribe=One-Click'
		});
		expect(readingOf(list, false).unsubscribe).toEqual({ mode: 'one-click', url: 'https://news.example.com/u/1' });
		expect(readingOf(message(), false).unsubscribe).toEqual({ mode: 'none' });
	});
});

describe('the image setting', () => {
	const withRemote = message({ html: REMOTE });

	it('reads anything it doesn’t know as contacts only', () => {
		expect(imagePolicy('always')).toBe('always');
		expect(imagePolicy('never')).toBe('never');
		expect(imagePolicy(undefined)).toBe('contacts_only');
		expect(imagePolicy('sometimes')).toBe('contacts_only');
	});

	it('loads them always, or never, without looking in the address book', async () => {
		const isContact = vi.fn(async () => true);
		expect((await readingUnder(withRemote, 'always', false, isContact)).remoteAllowed).toBe(true);
		expect((await readingUnder(withRemote, 'never', false, isContact)).remoteAllowed).toBe(false);
		expect(isContact).not.toHaveBeenCalled();
	});

	it('loads them for a contact only, asked about by lowercased address', async () => {
		const isContact = vi.fn(async (address: string) => address === 'dana@example.test');
		expect((await readingUnder(withRemote, 'contacts_only', false, isContact)).remoteAllowed).toBe(true);
		expect(isContact).toHaveBeenCalledWith('dana@example.test');
		const stranger = message({ html: REMOTE, from: [{ name: null, email: 'who@example.org' }] });
		expect((await readingUnder(stranger, 'contacts_only', false, isContact)).blockedRemote).toBe(1);
		expect((await readingUnder(message({ html: REMOTE, from: null }), 'contacts_only', false, isContact)).remoteAllowed).toBe(false);
	});

	it('loads them when asked to for this message, whatever the setting', async () => {
		const reading = await readingUnder(withRemote, 'never', true, async () => false);
		expect(reading).toMatchObject({ remoteAllowed: true, blockedRemote: 0 });
	});

	it('leaves the address book alone when the message has no remote images', async () => {
		const isContact = vi.fn(async () => true);
		const reading = await readingUnder(message(), 'contacts_only', false, isContact);
		expect(reading.blockedRemote).toBe(0);
		expect(isContact).not.toHaveBeenCalled();
	});
});
