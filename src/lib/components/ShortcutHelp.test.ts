// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { get } from 'svelte/store';
import ShortcutHelp from './ShortcutHelp.svelte';
import { filterShortcuts, isTyping, shortcutGroups, shortcutHelpOpen } from '$lib/shortcuts';

afterEach(() => {
	cleanup();
	shortcutHelpOpen.set(false);
	document.body.innerHTML = '';
});

const press = (target: Element | Window | Document, init: KeyboardEventInit) => fireEvent.keyDown(target, { bubbles: true, ...init });

describe('isTyping', () => {
	it('treats fields, editors and input-method composition as typing', () => {
		const input = document.createElement('input');
		const editor = document.createElement('div');
		editor.setAttribute('contenteditable', 'true');
		const inside = document.createElement('span');
		editor.append(inside);
		document.body.append(input, editor);
		const at = (target: EventTarget, init: KeyboardEventInit = {}) => {
			const e = new KeyboardEvent('keydown', { key: '?', ...init });
			Object.defineProperty(e, 'target', { value: target });
			return e;
		};
		expect(isTyping(at(input))).toBe(true);
		expect(isTyping(at(inside))).toBe(true);
		expect(isTyping(at(document.body))).toBe(false);
		// Arabic (or any) input method mid-composition.
		expect(isTyping(at(document.body, { isComposing: true }))).toBe(true);
		expect(isTyping(at(document.body, { keyCode: 229 }))).toBe(true);
	});
});

describe('filterShortcuts', () => {
	it('finds shortcuts by what they do, where they work, or their key', () => {
		const groups = shortcutGroups('⌘');
		expect(filterShortcuts(groups, 'month').flatMap((g) => g.items.map((i) => i.what))).toEqual(['Month view']);
		expect(filterShortcuts(groups, 'calendar').map((g) => g.where)).toEqual(['Calendar']);
		expect(filterShortcuts(groups, '/').flatMap((g) => g.items.map((i) => i.what))).toEqual(['Search mail']);
		expect(filterShortcuts(groups, 'zzz')).toEqual([]);
	});
});

describe('ShortcutHelp', () => {
	it('opens on ?, searchable, and closes on Escape with focus back where it was', async () => {
		const before = document.createElement('button');
		before.textContent = 'Somewhere';
		document.body.append(before);
		before.focus();
		render(ShortcutHelp);
		await press(window, { key: '?' });
		const dialog = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
		expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Search shortcuts' }));
		await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'week' } });
		expect(dialog.textContent).toContain('Work week');
		expect(dialog.textContent).not.toContain('Send');
		await press(window, { key: 'Escape' });
		expect(screen.queryByRole('dialog')).toBeNull();
		await new Promise((r) => setTimeout(r, 0));
		expect(document.activeElement).toBe(before);
	});

	it('stays shut while typing, English or Arabic, and with a modifier', async () => {
		const input = document.createElement('input');
		document.body.append(input);
		render(ShortcutHelp);
		await press(input, { key: '?' });
		await press(document.body, { key: '?', isComposing: true });
		await press(document.body, { key: '?', metaKey: true });
		expect(get(shortcutHelpOpen)).toBe(false);
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('is absent from the page, and so from the accessibility tree, while closed', () => {
		render(ShortcutHelp);
		expect(document.querySelector('[role="dialog"]')).toBeNull();
	});
});
