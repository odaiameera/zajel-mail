// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';

const mocks = vi.hoisted(() => ({ page: { url: new URL('http://localhost/inbox?filter=unread&page=2') }, goto: vi.fn() }));
vi.mock('$app/state', () => ({ page: mocks.page }));
vi.mock('$app/navigation', () => ({ goto: mocks.goto }));

import ListFilterBar from './ListFilterBar.svelte';

afterEach(cleanup);

describe('ListFilterBar', () => {
	it('closes on Escape and puts focus back on the Filter button', async () => {
		render(ListFilterBar);
		const button = screen.getByRole('button', { name: 'Filter messages' });
		await fireEvent.click(button);
		expect(screen.getByRole('menu', { name: 'Filter messages' })).toBeTruthy();
		await fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
		expect(screen.queryByRole('menu')).toBeNull();
		expect(document.activeElement).toBe(button);
	});

	it('marks the current filter and picks another, back on the first page', async () => {
		render(ListFilterBar);
		await fireEvent.click(screen.getByRole('button', { name: 'Filter messages' }));
		expect(screen.getByRole('menuitemradio', { name: /Unread/ }).getAttribute('aria-checked')).toBe('true');
		await fireEvent.click(screen.getByRole('menuitemradio', { name: /Starred/ }));
		expect(mocks.goto).toHaveBeenCalledWith('/inbox?filter=flagged', { keepFocus: true, noScroll: true });
	});

	it('closes on a click elsewhere without covering the page', async () => {
		render(ListFilterBar);
		await fireEvent.click(screen.getByRole('button', { name: 'Filter messages' }));
		expect(document.querySelector('[aria-label="Close filter menu"]')).toBeNull();
		await fireEvent.pointerDown(document.body);
		expect(screen.queryByRole('menu')).toBeNull();
	});
});
