import { describe, expect, it, vi } from 'vitest';
import type { JMAPClient } from './client';
import { destroyEmails, EMAIL_GET_BATCH, EMAIL_SET_BATCH, EmailUpdateError, emailMailboxMembership, emailsInMailbox, markEmails } from './email';

type Call = [string, Record<string, unknown>, string];

/** A server that answers each Email/get or Email/set from `answer`, recording what it was asked. */
function fakeServer(answer: (call: Call) => Record<string, unknown>) {
	const calls: Call[] = [];
	const request = vi.fn(async (methodCalls: Call[]) => {
		calls.push(...methodCalls);
		return { methodResponses: methodCalls.map((c) => [c[0], answer(c), c[2]]), sessionState: 's' };
	});
	return { client: { request } as unknown as JMAPClient, calls, request };
}

const ids = (n: number) => Array.from({ length: n }, (_, i) => `m${i}`);

describe('mailbox look-ups for many messages', () => {
	it('ask in pieces the server accepts, and put the answers together', async () => {
		const { client, calls } = fakeServer(([, args]) => {
			const asked = args.ids as string[];
			// Past its limit a real server refuses the whole request.
			if (asked.length > 500) throw new Error('requestTooLarge');
			return { list: asked.map((id) => ({ id, mailboxIds: { [id === 'm7' ? 'TR' : 'IN']: true } })) };
		});
		const membership = await emailMailboxMembership(client, 'a', ids(1201));
		expect(membership.size).toBe(1201);
		expect(calls.map(([, args]) => (args.ids as string[]).length)).toEqual([EMAIL_GET_BATCH, EMAIL_GET_BATCH, EMAIL_GET_BATCH, EMAIL_GET_BATCH, EMAIL_GET_BATCH, EMAIL_GET_BATCH, 1]);
		expect(await emailsInMailbox(client, 'a', ids(10), 'TR')).toEqual(new Set(['m7']));
	});

	it('ask nothing for no messages', async () => {
		const { client, request } = fakeServer(() => ({}));
		expect((await emailMailboxMembership(client, 'a', [])).size).toBe(0);
		expect(request).not.toHaveBeenCalled();
	});
});

describe('marking many messages read', () => {
	it('is one request per batch, not one per message', async () => {
		const { client, calls } = fakeServer(([, args]) => ({ updated: Object.fromEntries(Object.keys(args.update as object).map((id) => [id, null])) }));
		await markEmails(client, 'a', ids(120), true);
		expect(calls).toHaveLength(Math.ceil(120 / EMAIL_SET_BATCH));
		expect((calls[0][1].update as Record<string, unknown>).m0).toEqual({ 'keywords/$seen': true });
	});

	it('names the messages the server refused, after writing the rest', async () => {
		const { client, calls } = fakeServer(([, args]) => {
			const update = args.update as Record<string, unknown>;
			return 'm3' in update ? { notUpdated: { m3: { type: 'notFound' } } } : {};
		});
		const err = await markEmails(client, 'a', ids(60), false).catch((e) => e);
		expect(err).toBeInstanceOf(EmailUpdateError);
		expect((err as EmailUpdateError).failures.map((f) => f.id)).toEqual(['m3']);
		expect(calls).toHaveLength(2);
		expect((calls[0][1].update as Record<string, unknown>).m1).toEqual({ 'keywords/$seen': false });
	});
});

describe('deleting many messages for good', () => {
	it('batches the destroys, counts one already gone as deleted, and names real refusals', async () => {
		const { client, calls } = fakeServer(([, args]) => {
			const destroy = args.destroy as string[];
			return {
				destroyed: destroy.filter((id) => id !== 'm1' && id !== 'm55'),
				notDestroyed: {
					...(destroy.includes('m1') ? { m1: { type: 'notFound' } } : {}),
					...(destroy.includes('m55') ? { m55: { type: 'forbidden', description: 'no' } } : {})
				}
			};
		});
		const err = await destroyEmails(client, 'a', ids(60)).catch((e) => e);
		expect(calls.map(([, args]) => (args.destroy as string[]).length)).toEqual([50, 10]);
		expect((err as EmailUpdateError).failures.map((f) => f.id)).toEqual(['m55']);
	});
});
