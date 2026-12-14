// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';

const state = vi.hoisted(() => ({ page: { status: 502, error: { message: 'Upstream timed out' }, url: new URL('http://localhost/inbox') } }));
vi.mock('$app/state', () => state);
const nav = vi.hoisted(() => ({ invalidateAll: vi.fn(async () => {}) }));
vi.mock('$app/navigation', () => nav);

import ErrorPage from './+error.svelte';

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	state.page.status = 502;
});

describe('a page of the app that couldn’t load', () => {
	it('says it couldn’t load, never that the mailbox is empty, and offers Try again and the Inbox', async () => {
		render(ErrorPage);
		const box = screen.getByRole('alert');
		expect(box.dataset.appError).toBe('failed');
		expect(box.textContent).toContain('This couldn’t load');
		expect(box.textContent).not.toMatch(/empty|caught up|no messages/i);
		await fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
		expect(nav.invalidateAll).toHaveBeenCalled();
		expect(screen.getByRole('link', { name: 'Go to Inbox' }).getAttribute('href')).toBe('/inbox');
	});

	it('says offline when the device is offline, apart from a failure', async () => {
		vi.stubGlobal('navigator', { ...navigator, onLine: false });
		render(ErrorPage);
		await new Promise((r) => setTimeout(r, 0));
		expect(screen.getByRole('alert').dataset.appError).toBe('offline');
		expect(screen.getByRole('alert').textContent).toContain('You’re offline');
	});

	it('offers only the Inbox for a page that isn’t there', () => {
		state.page.status = 404;
		render(ErrorPage);
		expect(screen.getByRole('alert').textContent).toContain('This page isn’t here');
		expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
	});
});
