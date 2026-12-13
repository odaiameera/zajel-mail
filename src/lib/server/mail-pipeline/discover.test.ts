import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/server/log', () => ({ logEvent: vi.fn(), errorFields: (e: unknown) => ({ error: String(e) }) }));
vi.mock('$env/dynamic/private', () => ({ env: {} }));

import type { JMAPClient } from '$lib/jmap/client';
import type { MethodCall } from '$lib/jmap/types';
import { DISCOVERY_PAGE, SAME_SECOND_PAGES, discover } from './arrivals';

type Mail = { id: string; receivedAt: string };

/**
 * A mailbox as Stalwart 1.0 answers it: receivedAt to the second, `after`
 * taking the second itself, results by receivedAt then id.
 */
function server(mail: Mail[]) {
	const queries: { after: string; position: number }[] = [];
	const sorted = [...mail].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id));
	const client = {
		request: async (calls: MethodCall[]) => {
			const ids = new Map<string, string[]>();
			return {
				methodResponses: calls.map(([name, args, tag]) => {
					if (name === 'Email/query') {
						const { after } = (args.filter as { conditions: { after?: string }[] }).conditions.find((c) => c.after)!;
						const position = (args.position as number | undefined) ?? 0;
						queries.push({ after: after!, position });
						const page = sorted
							.filter((m) => Date.parse(m.receivedAt) >= Date.parse(after!))
							.slice(position, position + (args.limit as number));
						ids.set(tag.slice(1), page.map((m) => m.id));
						return [name, { ids: page.map((m) => m.id) }, tag];
					}
					const wanted = ids.get(tag.slice(1)) ?? [];
					return [name, { list: sorted.filter((m) => wanted.includes(m.id)) }, tag];
				}),
				sessionState: ''
			};
		}
	} as unknown as JMAPClient;
	return { client, queries };
}

const at = (second: number) => new Date(Date.UTC(2026, 9, 20, 7, 0, second)).toISOString();
const burst = (count: number, second: number, prefix = 'm') =>
	Array.from({ length: count }, (_, i) => ({ id: `${prefix}${String(i).padStart(5, '0')}`, receivedAt: at(second) }));
const inbox = [{ mailbox: 'inbox' as const, id: 'inbox' }];

describe('discover', () => {
	it('reads past a full page that is all in the cursor’s own second, so the cursor moves on', async () => {
		// 150 messages stamped the same second as the cursor, then quiet.
		const { client, queries } = server(burst(150, 0));
		const now = new Date(Date.parse(at(0)) + 5 * 60_000);
		const first = await discover(client, 'a', inbox, at(0), now);
		expect(new Set(first.found.map((f) => f.emailId)).size).toBe(150);
		expect(queries.map((q) => q.position)).toEqual([0, DISCOVERY_PAGE]);
		expect(Date.parse(first.nextCursor)).toBeGreaterThan(Date.parse(at(0)));

		// The next pass no longer reads that burst again.
		const second = await discover(client, 'a', inbox, first.nextCursor, now);
		expect(second.found).toEqual([]);
	});

	it('steps the cursor past a second with more mail than a pass reads, instead of stopping there', async () => {
		const huge = SAME_SECOND_PAGES * DISCOVERY_PAGE + 10;
		const { client } = server([...burst(huge, 0), { id: 'later', receivedAt: at(30) }]);
		const now = new Date(Date.parse(at(0)) + 5 * 60_000);
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const first = await discover(client, 'a', inbox, at(0), now);
		expect(first.found).toHaveLength(SAME_SECOND_PAGES * DISCOVERY_PAGE);
		expect(first.nextCursor).toBe(at(1));
		expect(warn).toHaveBeenCalledOnce();
		warn.mockRestore();
		const second = await discover(client, 'a', inbox, first.nextCursor, now);
		expect(second.found.map((f) => f.emailId)).toEqual(['later']);
	});

	it('still resumes from a full page’s last second when the page spans several', async () => {
		const mail = Array.from({ length: DISCOVERY_PAGE + 20 }, (_, i) => ({ id: `s${String(i).padStart(4, '0')}`, receivedAt: at(i) }));
		const { client, queries } = server(mail);
		const now = new Date(Date.parse(at(0)) + 60 * 60_000);
		const first = await discover(client, 'a', inbox, at(0), now);
		expect(queries).toHaveLength(1);
		expect(first.found).toHaveLength(DISCOVERY_PAGE);
		expect(first.nextCursor).toBe(at(DISCOVERY_PAGE - 2));
	});
});
