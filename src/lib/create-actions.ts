import { goto } from '$app/navigation';
import { page } from '$app/state';
import { get } from 'svelte/store';
import { composer, openCompose, setMode } from '$lib/stores/compose';
import { newRequest, type NewKind } from '$lib/stores/create';
import { canLeaveSettings } from '$lib/settings/leave';

export type CreateKind = 'message' | NewKind;

/**
 * Start something new: a message, an event or a contact. One entry for the
 * sidebar's Create button, its menu and the phone's + button, so they all
 * behave the same.
 *
 * A message opens the composer at once. If one is already being written it
 * is brought back up instead of being replaced, so a second click never
 * starts a second message or loses the first. An event or contact is made
 * on its own page: unsaved settings are settled first, so choosing "stay"
 * leaves no request behind.
 */
export async function startCreate(kind: CreateKind): Promise<void> {
	if (kind === 'message') {
		const mode = get(composer).mode;
		if (mode === 'closed') openCompose();
		else if (mode === 'minimized') setMode('popup');
		return;
	}
	if (!(await canLeaveSettings())) return;
	newRequest.set(kind);
	const home = kind === 'event' ? '/calendar' : '/contacts';
	if (!page.url.pathname.startsWith(home)) void goto(home);
}

export const CREATE_ITEMS: { kind: CreateKind; label: string; icon: 'compose' | 'calendar' | 'contacts' }[] = [
	{ kind: 'message', label: 'New message', icon: 'compose' },
	{ kind: 'event', label: 'New calendar event', icon: 'calendar' },
	{ kind: 'contact', label: 'New contact', icon: 'contacts' }
];
