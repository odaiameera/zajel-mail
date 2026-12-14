import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { writePreferences } from '$lib/server/preferences';
import { APPEARANCE_KEYS } from '$lib/appearance';

/**
 * Appearance's own reset: every Appearance choice goes back to its default
 * (they are removed, so a later change of default reaches this profile
 * too). Nothing else is touched: signatures, rules, accounts, the composer
 * and every other setting stay as they are. Column widths are cookies of
 * this browser; the page resets those itself.
 */
export const POST: RequestHandler = async ({ locals, cookies }) => {
	if (!locals.user) error(401, 'Not signed in');
	const patch = Object.fromEntries(APPEARANCE_KEYS.map((key) => [key, undefined]));
	writePreferences(locals.user.id, patch, cookies);
	return json({ success: true, cleared: APPEARANCE_KEYS });
};
