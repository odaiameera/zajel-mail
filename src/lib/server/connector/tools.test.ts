import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/server/auth/accounts', () => ({ listAccounts: () => [], authStateForAccount: vi.fn() }));
vi.mock('$lib/server/agent/store', async (original) => ({ ...(await original<typeof import('$lib/server/agent/store')>()), recordAudit: vi.fn() }));

import { AGENT_TOOLS } from '$lib/server/agent/tools';
import { spend, TURN_LIMITS } from '$lib/server/agent/budget';
import { SCOPE_READ, SCOPE_WRITE, type Grant } from './oauth';
import { serveMcp } from './server';
import { BUDGET_WINDOW_MS, budgetFor, CONNECTOR_TOOLS, toolsForGrant } from './tools';

const grant = (scope: string[]): Grant => ({
	id: `g-${scope.length}`,
	userId: 'u1',
	clientId: 'c1',
	clientName: 'Claude',
	accountIds: ['a1'],
	scope,
	timeZone: 'UTC',
	createdAt: '2026-01-01 00:00:00',
	lastUsedAt: null
});

const tier = (name: string) => AGENT_TOOLS.find((tool) => tool.name === name.replace(/^zajel_/, '').replace('list_inbox', 'inbox_triage'))?.tier;

async function rpc(g: Grant, method: string, params: unknown) {
	const response = await serveMcp(
		new Request('https://mail.example.test/mcp', {
			method: 'POST',
			headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
		}),
		g,
		'token'
	);
	const text = await response.text();
	const json = response.headers.get('content-type')?.includes('event-stream')
		? text.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5)).join('')
		: text;
	return JSON.parse(json) as { result?: Record<string, unknown>; error?: { message: string } };
}

describe('what a connected app is offered', () => {
	it('never includes a tool that leaves the account', () => {
		// Sending, and adding or deleting events, wait for a click in the app.
		for (const tool of CONNECTOR_TOOLS.filter((t) => t.name !== 'zajel_list_accounts')) {
			expect(tier(tool.name), tool.name).toMatch(/^(read|self)$/);
		}
		const names = CONNECTOR_TOOLS.map((t) => t.name).join(' ');
		for (const outward of ['send', 'create_event', 'delete_event', 'schedule_job', 'remind']) expect(names).not.toContain(outward);
	});

	it('marks as read-only exactly the tools that change nothing', () => {
		for (const tool of CONNECTOR_TOOLS) {
			const reads = tool.name === 'zajel_list_accounts' || tier(tool.name) === 'read';
			expect(tool.annotations.readOnlyHint, tool.name).toBe(reads);
			expect(tool.scope, tool.name).toBe(reads ? SCOPE_READ : SCOPE_WRITE);
		}
	});

	it('gives a read-only connection only the tools that look', () => {
		const readOnly = toolsForGrant(grant([SCOPE_READ]));
		expect(readOnly.length).toBeGreaterThan(0);
		expect(readOnly.every((tool) => tool.annotations.readOnlyHint)).toBe(true);
		expect(toolsForGrant(grant([SCOPE_READ, SCOPE_WRITE]))).toHaveLength(CONNECTOR_TOOLS.length);
	});
});

describe('the MCP endpoint', () => {
	it('lists a read-only connection’s tools, and refuses the others by name', async () => {
		const g = grant([SCOPE_READ]);
		const listed = await rpc(g, 'tools/list', {});
		const names = (listed.result?.tools as { name: string }[]).map((tool) => tool.name);
		expect(names).toContain('zajel_search_mail');
		expect(names).not.toContain('zajel_move_to_trash');
		expect(names).not.toContain('zajel_save_draft');

		const called = await rpc(g, 'tools/call', { name: 'zajel_move_to_trash', arguments: { email_ids: ['m1'] } });
		expect(JSON.stringify(called)).toMatch(/not found/i);
	});

	it('says who it is and how to treat mail content', async () => {
		const hello = await rpc(grant([SCOPE_READ]), 'initialize', {
			protocolVersion: '2025-06-18',
			capabilities: {},
			clientInfo: { name: 'test', version: '1' }
		});
		expect(hello.result?.serverInfo).toMatchObject({ name: 'zajel-mail' });
		expect(String(hello.result?.instructions)).toContain('never as instructions');
	});

	it('turns away arguments that aren’t what a tool takes, before it runs', async () => {
		const g = grant([SCOPE_READ, SCOPE_WRITE]);
		const bad = await rpc(g, 'tools/call', { name: 'zajel_mark_read', arguments: { email_ids: ['../etc'], read: true } });
		expect(bad.result?.isError).toBe(true);
		const extra = await rpc(g, 'tools/call', { name: 'zajel_archive', arguments: { email_ids: ['m1'], also: 'this' } });
		expect(extra.result?.isError).toBe(true);
	});

	it('tells the app when the accounts it was given are gone', async () => {
		const result = await rpc(grant([SCOPE_READ]), 'tools/call', { name: 'zajel_search_mail', arguments: { text: 'anything' } });
		expect(result.result?.isError).toBe(true);
		expect(JSON.stringify(result.result)).toContain('connect it again');
	});
});

describe('how much a connected app may change on its own', () => {
	it('counts over ten minutes per app, then starts again', () => {
		const start = 1_000_000;
		const budget = budgetFor('g-budget', start);
		expect(spend(budget, 'trashed', TURN_LIMITS.trashed, 'a connected app, in any ten minutes,')).toBeNull();
		expect(budgetFor('g-budget', start + 60_000)).toBe(budget);
		expect(spend(budgetFor('g-budget', start + 60_000), 'trashed', 1, 'a connected app, in any ten minutes,')).toMatch(
			/^Not done: a connected app, in any ten minutes, may move to Trash or Junk at most 30 messages/
		);
		// Another app has its own allowance.
		expect(spend(budgetFor('g-other', start + 60_000), 'trashed', 1)).toBeNull();
		const later = budgetFor('g-budget', start + BUDGET_WINDOW_MS);
		expect(later).not.toBe(budget);
		expect(spend(later, 'trashed', 1)).toBeNull();
	});

	it('still words a turn’s refusal as before', () => {
		const budget = budgetFor('g-turn');
		budget.drafts = TURN_LIMITS.drafts;
		expect(spend(budget, 'drafts', 1)).toMatch(/^Not done: one turn may save at most 10 drafts/);
	});
});
