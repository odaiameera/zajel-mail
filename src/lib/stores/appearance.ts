import { writable } from 'svelte/store';

/**
 * Sender logos from other servers (Settings → Appearance), for every
 * avatar on the page. Off: avatars show initials and ask for nothing. Set by
 * the app layout from the saved choice.
 */
export const externalLogos = writable(true);
