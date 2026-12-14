/**
 * Where notifications can reach someone, and what each one is doing (review
 * §14). Two separate things decide: the account's choice, saved in
 * Settings, and each device's own permission, which only the browser gives.
 * A channel is one of:
 *
 * - On: it will notify.
 * - Off: chosen off (for the account, or on this device).
 * - Blocked: the browser has been told not to allow notifications here.
 *   Only the browser's own settings can undo it.
 * - Paused: on, but held for now (Telegram's pause).
 * - Unavailable: this browser or this server can't do it at all.
 * - Not allowed yet: the account wants it, but this browser hasn't been
 *   asked; turning it on asks (only in answer to a click).
 */
export type ChannelState = 'on' | 'off' | 'blocked' | 'paused' | 'unavailable' | 'ask';

export interface ChannelStatus {
	state: ChannelState;
	/** One line on why, for the row's description. */
	reason: string;
}

export const STATE_LABEL: Record<ChannelState, string> = {
	on: 'On',
	off: 'Off',
	blocked: 'Blocked',
	paused: 'Paused',
	unavailable: 'Unavailable',
	ask: 'Not allowed yet'
};

type Support = 'supported' | 'needs-home-screen' | 'unsupported';
type Permission = 'granted' | 'denied' | 'default';

/** Notifications shown in this browser while Zajel is open in it. */
export function browserChannel(input: { accountOn: boolean; support: Support; permission: Permission }): ChannelStatus {
	if (input.support === 'needs-home-screen') {
		return { state: 'unavailable', reason: 'On iPhone and iPad, add Zajel Mail to your Home Screen first.' };
	}
	if (input.support === 'unsupported') return { state: 'unavailable', reason: 'This browser can’t show notifications.' };
	if (input.permission === 'denied') {
		return { state: 'blocked', reason: 'This browser was told not to allow them. Allow notifications for this site in the browser’s settings.' };
	}
	if (!input.accountOn) return { state: 'off', reason: 'Notifications are off for your account.' };
	if (input.permission !== 'granted') return { state: 'ask', reason: 'Your account wants them; this browser hasn’t allowed them yet.' };
	return { state: 'on', reason: 'Shown while Zajel Mail is open here.' };
}

/** Push to this device, which arrives while Zajel is closed. */
export function pushChannel(input: { accountOn: boolean; pushAvailable: boolean; permission: Permission; subscribed: boolean }): ChannelStatus {
	if (!input.pushAvailable) return { state: 'unavailable', reason: 'This browser can’t receive push.' };
	if (input.permission === 'denied') return { state: 'blocked', reason: 'Blocked in this browser’s settings.' };
	if (!input.accountOn) return { state: 'off', reason: 'Notifications are off for your account.' };
	if (!input.subscribed) return { state: 'off', reason: 'Off on this device; on for the others you turned it on for.' };
	return { state: 'on', reason: 'Arrives even while Zajel Mail is closed.' };
}

/** The Telegram bot, for urgent mail and the assistant's messages. */
export function telegramChannel(input: { configured: boolean; linked: boolean; paused: boolean } | null): ChannelStatus {
	if (!input) return { state: 'unavailable', reason: 'Checking…' };
	if (!input.configured) return { state: 'unavailable', reason: 'Telegram isn’t set up on this server.' };
	if (!input.linked) return { state: 'off', reason: 'Not linked to a Telegram chat.' };
	if (input.paused) return { state: 'paused', reason: 'Linked, and paused: nothing is sent until you resume.' };
	return { state: 'on', reason: 'Linked.' };
}

/** A device's kind, from the label describeDevice gives it, for its icon. */
export function deviceKind(label: string): 'phone' | 'desktop' | 'unknown' {
	if (/iOS|Android/.test(label)) return 'phone';
	if (label === 'Unknown device' || label === 'Browser') return 'unknown';
	return 'desktop';
}
