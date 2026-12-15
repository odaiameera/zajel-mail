/**
 * Why a device couldn't be subscribed for push, and what to say about it.
 *
 * The page used to say one thing for every cause ("Push couldn't be turned
 * on for this device"), which left nothing to act on. The causes differ in
 * who can fix them: the browser's own setting, a reload, the connection, or
 * the server.
 */
export type PushProblem =
	/** No service worker or push support in this browser at all. */
	| 'unavailable'
	/** Notifications aren't allowed for this site. */
	| 'permission'
	/** The service worker isn't running yet: a private window, or the page has only just loaded. */
	| 'no-worker'
	/** The browser's push service refused the subscription. */
	| 'push-service'
	/** Zajel's server didn't hand out its key, or didn't take the subscription. */
	| 'server';

export interface PushFailure {
	problem: PushProblem;
	/**
	 * Brave. It ships with its push service switched off ("Use Google
	 * services for push messaging"), so subscribing fails there even with
	 * notifications allowed for the site, until that setting is turned on.
	 */
	brave?: boolean;
}

export const PUSH_GENERIC = 'Push couldn’t be turned on for this device.';

/** One or two sentences: what happened, then what to do. */
export function pushProblemText(failure: PushFailure | null | undefined): string {
	switch (failure?.problem) {
		case 'push-service':
			return failure.brave
				? 'Brave blocked push for this device. In Brave’s settings, under Privacy and security, turn on “Use Google services for push messaging”, restart Brave, then turn this on again. Notifications still show while Zajel is open.'
				: 'The browser’s push service refused this device. Check the connection, and that this isn’t a private window, then try again.';
		case 'no-worker':
			return 'Zajel’s background worker isn’t running in this browser yet (it never runs in a private window). Reload the page, then try again.';
		case 'permission':
			return 'Notifications are blocked for this site in the browser’s settings. Allow them there, then try again.';
		case 'unavailable':
			return 'This browser doesn’t support push. Notifications still show while Zajel is open.';
		case 'server':
			return 'Zajel’s server couldn’t register this device. Try again in a moment.';
		default:
			return PUSH_GENERIC;
	}
}
