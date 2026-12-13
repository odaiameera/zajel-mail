import { describe, expect, it, vi } from 'vitest';
import { getMailboxes } from './mailbox';
import type { JMAPClient } from './client';

const box = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
	id,
	name,
	role: null,
	parentId: null,
	sortOrder: 0,
	totalEmails: 0,
	unreadEmails: 0,
	...extra
});

function server(list: ReturnType<typeof box>[], updated: (ids: string[]) => Record<string, null> | null = (ids) => Object.fromEntries(ids.map((id) => [id, null]))) {
	const request = vi.fn(async (calls: [string, Record<string, unknown>, string][]) => {
		const [name, args] = calls[0];
		if (name === 'Mailbox/get') return { methodResponses: [['Mailbox/get', { list: structuredClone(list) }, '0']], sessionState: 's' };
		const ids = Object.keys(args.update as object);
		return { methodResponses: [['Mailbox/set', { updated: updated(ids) }, 'r']], sessionState: 's' };
	});
	return { client: { request } as unknown as JMAPClient, request };
}

describe('getMailboxes', () => {
	it('gives the app’s folders under their old names their Zajel names', async () => {
		const { client, request } = server([box('IN', 'Inbox', { role: 'inbox' }), box('SCH', 'Scheduled'), box('RML', 'Remind Me Later')]);
		const list = await getMailboxes(client, 'acct');
		expect(request.mock.calls[1][0]).toEqual([
			['Mailbox/set', { accountId: 'acct', update: { RML: { name: 'Zajel Remind Me Later' }, SCH: { name: 'Zajel Scheduled' } } }, 'r']
		]);
		expect(list.map((m) => m.name).sort()).toEqual(['Inbox', 'Zajel Remind Me Later', 'Zajel Scheduled']);
	});

	it('leaves a nested folder, one with a role, and one whose Zajel name is taken', async () => {
		const { client, request } = server([
			box('PRJ', 'Projects'),
			box('PSCH', 'Scheduled', { parentId: 'PRJ' }),
			box('SR', 'Scheduled', { role: 'scheduled' }),
			box('RML', 'Remind Me Later'),
			box('ZRML', 'Zajel Remind Me Later')
		]);
		const list = await getMailboxes(client, 'acct');
		expect(request).toHaveBeenCalledTimes(1);
		expect(list.find((m) => m.id === 'RML')?.name).toBe('Remind Me Later');
	});

	it('keeps the old name when the server refuses the rename', async () => {
		const { client } = server([box('SCH', 'Scheduled')], () => null);
		const list = await getMailboxes(client, 'acct');
		expect(list[0].name).toBe('Scheduled');
	});
});
