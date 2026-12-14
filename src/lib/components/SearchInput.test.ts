// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/search'), data: {} } }));
const nav = vi.hoisted(() => ({ goto: vi.fn() }));
vi.mock('$app/navigation', () => nav);
const create = vi.hoisted(() => ({ startCreate: vi.fn(async () => {}) }));
vi.mock('$lib/create-actions', () => create);

import SearchInput from './SearchInput.svelte';
import { get } from 'svelte/store';
import { shortcutHelpOpen } from '$lib/shortcuts';

afterEach(() => cleanup());

describe('SearchInput operator words', () => {
	it('turns “tab” followed by a space into a tab: operator, as it does “from”', async () => {
		for (const word of ['from', 'tab']) {
			render(SearchInput, { onSubmit: () => {} });
			const input = screen.getByPlaceholderText('Search mail') as HTMLInputElement;
			await fireEvent.input(input, { target: { value: word } });
			input.setSelectionRange(word.length, word.length);
			await fireEvent.keyDown(input, { key: ' ' });
			expect(input.value).toBe(`${word}:"`);
			cleanup();
		}
	});
});

describe('SearchInput commands (⌘K)', () => {
	const mailboxes = [
		{ id: 'IN', name: 'Inbox', role: 'inbox', parentId: null, unreadEmails: 0, totalEmails: 0 },
		{ id: 'DR', name: 'Drafts', role: 'drafts', parentId: null, unreadEmails: 0, totalEmails: 0 },
		{ id: 'CL', name: 'Clients', role: null, parentId: null, unreadEmails: 0, totalEmails: 0 }
	] as never;
	const commandLabels = () => [...document.querySelectorAll('[data-commands] button')].map((b) => b.textContent?.trim());

	it('lists places and actions while the field is empty, and narrows them as you type', async () => {
		render(SearchInput, { onSubmit: () => {}, mailboxes });
		const input = screen.getByPlaceholderText('Search mail');
		await fireEvent.focus(input);
		expect(commandLabels()).toEqual(['New message', 'Go to Inbox', 'Go to Starred', 'Go to Drafts', 'Go to Calendar', 'Go to Contacts', 'Open Settings', 'Keyboard shortcuts']);
		await fireEvent.input(input, { target: { value: 'draf' } });
		expect(commandLabels()).toEqual(['Go to Drafts']);
		await fireEvent.input(input, { target: { value: 'from:draf' } });
		expect(commandLabels()).toEqual([]);
	});

	it('runs a command: goes to the folder, writes a message, or opens the shortcuts', async () => {
		render(SearchInput, { onSubmit: () => {}, mailboxes });
		const input = screen.getByPlaceholderText('Search mail');
		await fireEvent.focus(input);
		await fireEvent.mouseDown(screen.getByRole('button', { name: 'Go to Drafts' }));
		expect(nav.goto).toHaveBeenCalledWith('/folder/DR');
		await fireEvent.focus(input);
		await fireEvent.mouseDown(screen.getByRole('button', { name: 'New message' }));
		expect(create.startCreate).toHaveBeenCalledWith('message');
		await fireEvent.focus(input);
		await fireEvent.mouseDown(screen.getByRole('button', { name: 'Keyboard shortcuts' }));
		expect(get(shortcutHelpOpen)).toBe(true);
		shortcutHelpOpen.set(false);
	});

	it('leaves / alone while an input method is composing', async () => {
		render(SearchInput, { onSubmit: () => {}, mailboxes });
		const input = screen.getByPlaceholderText('Search mail');
		await fireEvent.keyDown(window, { key: '/', isComposing: true });
		expect(document.activeElement).not.toBe(input);
		await fireEvent.keyDown(window, { key: '/' });
		expect(document.activeElement).toBe(input);
	});
});

describe('SearchInput folder suggestions', () => {
	it('offers folders only, not a label or the Labels container, which in: cannot find', async () => {
		const mailboxes = [
			{ id: 'IN', name: 'Inbox', role: 'inbox', parentId: null, unreadEmails: 0, totalEmails: 0 },
			{ id: 'RC', name: 'Receipts', role: null, parentId: null, unreadEmails: 0, totalEmails: 0 },
			{ id: 'LBLS', name: 'Labels', role: null, parentId: null, unreadEmails: 0, totalEmails: 0 },
			{ id: 'RL', name: 'Recipes', role: null, parentId: 'LBLS', unreadEmails: 0, totalEmails: 0 }
		] as never;
		render(SearchInput, { onSubmit: () => {}, mailboxes });
		const input = screen.getByPlaceholderText('Search mail');
		await fireEvent.focus(input);
		await fireEvent.input(input, { target: { value: 're' } });
		expect(screen.getByText('Search in Receipts')).toBeTruthy();
		expect(screen.queryByText('Search in Recipes')).toBeNull();
		await fireEvent.input(input, { target: { value: 'lab' } });
		expect(screen.queryByText('Search in Labels')).toBeNull();
	});
});
