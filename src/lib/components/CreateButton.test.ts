// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { get } from 'svelte/store';

const mocks = vi.hoisted(() => ({
	page: { url: new URL('http://localhost/inbox') },
	goto: vi.fn(),
	canLeave: vi.fn(async () => true)
}));
vi.mock('$app/state', () => ({ page: mocks.page }));
vi.mock('$app/navigation', () => ({ goto: mocks.goto }));
vi.mock('$lib/settings/leave', () => ({ canLeaveSettings: mocks.canLeave }));

import CreateButton from './CreateButton.svelte';
import { closeCompose, composer, setMode } from '$lib/stores/compose';
import { newRequest } from '$lib/stores/create';

beforeEach(() => {
	closeCompose();
	newRequest.set(null);
	mocks.goto.mockClear();
});
afterEach(cleanup);

describe('CreateButton', () => {
	it('opens one composer in one click', async () => {
		render(CreateButton, { primary: 'message' });
		await fireEvent.click(screen.getByRole('button', { name: /New message/ }));
		expect(get(composer).mode).toBe('popup');
	});

	it('brings back the message being written instead of starting another', async () => {
		render(CreateButton, { primary: 'message' });
		await fireEvent.click(screen.getByRole('button', { name: /New message/ }));
		const session = get(composer).session;
		setMode('minimized');
		await fireEvent.click(screen.getByRole('button', { name: /New message/ }));
		expect(get(composer).mode).toBe('popup');
		expect(get(composer).session).toBe(session);
	});

	it('offers message, event and contact from its chevron, on its own', async () => {
		render(CreateButton, { primary: 'message' });
		await fireEvent.click(screen.getByRole('button', { name: 'More things to create' }));
		expect(get(composer).mode).toBe('closed');
		expect(screen.getAllByRole('menuitem').map((i) => i.textContent?.trim())).toEqual([
			'New message',
			'New calendar event',
			'New contact'
		]);
		await fireEvent.click(screen.getByRole('menuitem', { name: 'New calendar event' }));
		await Promise.resolve();
		await Promise.resolve();
		expect(get(newRequest)).toBe('event');
		expect(mocks.goto).toHaveBeenCalledWith('/calendar');
		expect(screen.queryByRole('menu')).toBeNull();
	});

	it('starts the app’s own kind of item from its main part', async () => {
		render(CreateButton, { primary: 'contact' });
		await fireEvent.click(screen.getByRole('button', { name: /New contact/ }));
		await Promise.resolve();
		await Promise.resolve();
		expect(get(newRequest)).toBe('contact');
	});

	it('closes its menu on Escape and returns focus to the chevron', async () => {
		render(CreateButton, { primary: 'message' });
		const chevron = screen.getByRole('button', { name: 'More things to create' });
		await fireEvent.click(chevron);
		await fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
		expect(screen.queryByRole('menu')).toBeNull();
		expect(document.activeElement).toBe(chevron);
	});
});
