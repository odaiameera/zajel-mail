// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { flushSync } from 'svelte';

vi.mock('$app/state', async () => ({ page: (await import('./assistant-page.testing.svelte')).fakePage }));

import AIAssistantRail from './AIAssistantRail.svelte';
import { fakePage } from './assistant-page.testing.svelte';
import { contextOf, suggestionsFor } from '$lib/assistant/suggestions';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fetchMock = vi.fn();
const props = { open: true, aiEnabled: true, onClose: () => {} };
const chips = () => [...document.querySelectorAll('[data-suggestions] button')].map((b) => b.textContent?.trim());
const agentCalls = () => fetchMock.mock.calls.filter(([url]) => String(url) === '/api/ai/agent');

beforeEach(() => {
	fakePage.url = new URL('http://localhost/inbox');
	fakePage.data = { activeAccountId: 'acct-a' };
	fetchMock.mockReset().mockImplementation(async (input: RequestInfo | URL) => {
		const url = String(input);
		if (url === '/api/ai/conversations') return json({ conversations: [], retentionDays: 7 });
		if (url === '/api/ai/agent') return json({ conversationId: 's1', message: 'Here is your summary.', html: '' });
		return json({});
	});
	vi.stubGlobal('fetch', fetchMock);
	Element.prototype.scrollTo = vi.fn();
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe('suggestionsFor', () => {
	it('picks the context from the route and the open message', () => {
		expect(contextOf('/inbox', false)).toBe('inbox');
		expect(contextOf('/inbox/abc', true)).toBe('conversation');
		expect(contextOf('/calendar', true)).toBe('calendar');
	});

	it('offers only what the assistant can do, with no “needs reply” and no composer suggestions', () => {
		const all = (['inbox', 'conversation', 'calendar'] as const).flatMap((c) => suggestionsFor(c));
		expect(all.map((s) => s.label).join(' ')).not.toMatch(/repl(y|ies) needed|needing repl|tone|shorten/i);
		expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
	});
});

describe('Ask Zajel in context', () => {
	it('opening it sends no mail content: only the list of past conversations is read', async () => {
		render(AIAssistantRail, { ...props, currentEmailId: 'e1' });
		await waitFor(() => expect(fetchMock).toHaveBeenCalled());
		await new Promise((r) => setTimeout(r, 0));
		expect(fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${String(url)}`)).toEqual(['GET /api/ai/conversations']);
	});

	it('suggests for the inbox, the open message and the calendar, saying which', async () => {
		const view = render(AIAssistantRail, props);
		expect(chips()).toEqual(['Summarize today', 'Show important updates']);
		expect(document.querySelector('[data-suggestion-context]')?.textContent).toContain('For your inbox · nothing is sent until you choose');
		await view.rerender({ ...props, currentEmailId: 'e1' });
		expect(chips()).toEqual(['Summarize', 'Extract actions', 'Draft a reply', 'Translate']);
		await view.rerender({ ...props, currentEmailId: null });
		expect(chips()).toEqual(['Summarize today', 'Show important updates']);
		fakePage.url = new URL('http://localhost/calendar');
		flushSync();
		expect(chips()).toEqual(['Prepare for today', 'Find available time', 'Summarize tomorrow']);
	});

	it('sends a suggestion only when it is chosen, with the open message it is about', async () => {
		render(AIAssistantRail, { ...props, currentEmailId: 'e7' });
		expect(agentCalls()).toHaveLength(0);
		await fireEvent.click(screen.getByRole('button', { name: 'Extract actions' }));
		await waitFor(() => expect(agentCalls()).toHaveLength(1));
		const body = JSON.parse(String(agentCalls()[0][1]?.body));
		expect(body).toMatchObject({ action: 'chat', currentEmailId: 'e7' });
	});

	it('starts afresh when the mail account changes, leaving no answer from the last one', async () => {
		render(AIAssistantRail, props);
		await fireEvent.click(screen.getByRole('button', { name: 'Summarize today' }));
		await screen.findByText('Here is your summary.');
		fakePage.data = { activeAccountId: 'acct-b' };
		flushSync();
		expect(screen.queryByText('Here is your summary.')).toBeNull();
		expect(chips()).toEqual(['Summarize today', 'Show important updates']);
	});
});
