import { writable } from 'svelte/store';

/**
 * The keyboard shortcuts the app has (review §22), for the help that ? opens.
 * Only what is actually wired is listed; each group says where it works.
 */
export interface Shortcut {
	keys: string[];
	what: string;
}
export interface ShortcutGroup {
	where: string;
	items: Shortcut[];
}

export function shortcutGroups(mod: string): ShortcutGroup[] {
	return [
		{
			where: 'Everywhere',
			items: [
				{ keys: ['/'], what: 'Search mail' },
				{ keys: [`${mod}K`], what: 'Search mail, or go to a folder or command' },
				{ keys: ['?'], what: 'Show these shortcuts' },
				{ keys: ['Esc'], what: 'Close the open menu or dialog' }
			]
		},
		{
			where: 'Composer',
			items: [{ keys: [`${mod}↵`], what: 'Send' }]
		},
		{
			where: 'Calendar',
			items: [
				{ keys: ['T'], what: 'Today' },
				{ keys: ['D'], what: 'Day view' },
				{ keys: ['3'], what: 'Three days' },
				{ keys: ['F'], what: 'Work week' },
				{ keys: ['W'], what: 'Week view' },
				{ keys: ['M'], what: 'Month view' },
				{ keys: ['C'], what: 'New event' },
				{ keys: ['←', '→'], what: 'Previous or next period' }
			]
		},
		{
			where: 'Menus and lists of options',
			items: [
				{ keys: ['↑', '↓'], what: 'Move between items' },
				{ keys: ['Home', 'End'], what: 'First or last item' },
				{ keys: ['↵'], what: 'Choose' }
			]
		},
		{
			where: 'Pane dividers',
			items: [{ keys: ['←', '→'], what: 'Resize (↑ ↓ when the reading pane is below)' }]
		}
	];
}

/** Groups with only the shortcuts matching the search, by what they do or their keys. */
export function filterShortcuts(groups: ShortcutGroup[], query: string): ShortcutGroup[] {
	const q = query.trim().toLowerCase();
	if (!q) return groups;
	return groups
		.map((g) => ({
			...g,
			items: g.items.filter((s) => s.what.toLowerCase().includes(q) || g.where.toLowerCase().includes(q) || s.keys.some((k) => k.toLowerCase() === q))
		}))
		.filter((g) => g.items.length > 0);
}

/**
 * Whether a key press belongs to typing, so a single-key shortcut must leave
 * it alone: in a field, an editor, or while an input method (Arabic,
 * Japanese and others) is composing a character.
 */
export function isTyping(e: KeyboardEvent): boolean {
	if (e.isComposing || e.keyCode === 229) return true;
	const t = e.target as HTMLElement | null;
	if (!t || typeof t.tagName !== 'string') return false;
	return (
		t.tagName === 'INPUT' ||
		t.tagName === 'TEXTAREA' ||
		t.tagName === 'SELECT' ||
		t.isContentEditable ||
		t.closest?.('[contenteditable="true"], [role="textbox"]') !== null
	);
}

/** Whether the shortcut help is open. */
export const shortcutHelpOpen = writable(false);
