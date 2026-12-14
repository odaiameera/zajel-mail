import { writable } from 'svelte/store';

/**
 * The reading pane while it is open and shows no message: where the
 * composer can write in Integrated mode. Set by the list (EmailList) while
 * that empty pane is on screen, null otherwise.
 */
export const readerSlot = writable<HTMLElement | null>(null);

/** Registers an element as the empty reading pane for as long as it is mounted. */
export function asReaderSlot(node: HTMLElement) {
	readerSlot.set(node);
	return {
		destroy() {
			readerSlot.update((current) => (current === node ? null : current));
		}
	};
}

/** The slot is laid out and big enough to write in. */
export function slotUsable(node: HTMLElement | null): node is HTMLElement {
	if (!node || !node.isConnected) return false;
	const r = node.getBoundingClientRect();
	return r.width >= 360 && r.height >= 320;
}
