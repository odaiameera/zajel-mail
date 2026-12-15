// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { get } from 'svelte/store';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/inbox'), data: {} } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/environment', () => ({ browser: true, dev: false, building: false }));
vi.mock('$lib/settings/leave', () => ({ canLeaveSettings: async () => true }));

import AppRail from './AppRail.svelte';
import { closeCompose, composer } from '$lib/stores/compose';

afterEach(() => {
	cleanup();
	closeCompose();
});

// Safari QA-01 and QA-05: New and the assistant are part of the navigation,
// and the assistant's control has one name at every width.
describe('AppRail', () => {
	it('holds New and Ask Zajel with the places to go, nothing floating', () => {
		const onToggleAssistant = vi.fn();
		const { container } = render(AppRail, { assistantOpen: false, onToggleAssistant });
		const bar = container.firstElementChild as HTMLElement;
		// One New for the tablet's rail and one for the phone's tab bar; CSS shows one.
		const news = screen.getAllByRole('button', { name: 'New' });
		expect(news).toHaveLength(2);
		for (const b of news) expect(bar.contains(b)).toBe(true);
		expect(news[0].parentElement?.className).toContain('max-md:hidden');
		expect(news[0].parentElement?.className).toContain('lg:hidden');
		expect(news[1].parentElement?.className).toContain('md:hidden');
		for (const name of ['Mail', 'Calendar', 'Contacts', 'Settings']) expect(screen.getByRole('link', { name })).toBeTruthy();
		expect(document.querySelector('.fixed')).toBeNull();
	});

	it('calls the assistant’s control Ask Zajel, pressed while it is open, never Open Zajel', async () => {
		const onToggleAssistant = vi.fn();
		const view = render(AppRail, { assistantOpen: false, onToggleAssistant });
		const ask = screen.getByRole('button', { name: 'Ask Zajel' });
		expect(ask.getAttribute('aria-pressed')).toBe('false');
		expect(ask.className).not.toContain('max-md:hidden');
		expect(screen.queryByRole('button', { name: /Open Zajel|Close Zajel/ })).toBeNull();
		await fireEvent.click(ask);
		expect(onToggleAssistant).toHaveBeenCalledTimes(1);
		await view.rerender({ assistantOpen: true, onToggleAssistant });
		expect(screen.getByRole('button', { name: 'Ask Zajel' }).getAttribute('aria-pressed')).toBe('true');
	});

	it('starts a message from New', async () => {
		render(AppRail, { assistantOpen: false, onToggleAssistant: () => {} });
		await fireEvent.click(screen.getAllByRole('button', { name: 'New' })[1]);
		expect(screen.getAllByRole('menuitem').map((i) => i.textContent?.trim())).toEqual(['Message', 'Event', 'Contact']);
		await fireEvent.click(screen.getByRole('menuitem', { name: 'Message' }));
		expect(get(composer).mode).not.toBe('closed');
	});
});
