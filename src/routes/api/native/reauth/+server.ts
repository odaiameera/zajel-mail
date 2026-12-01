import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { actions } from '../../../reauth/+page.server';
import { failureAnswer, jsonFields, needsAnswer, runAction } from '../bridge.server';

/**
 * The active mail account's password again, after the mail server stopped
 * taking the stored one (the answer to `409 { needs: 'reauth' }`). Checked
 * against the mail server by the reconnect page's own action.
 */
export const POST: RequestHandler = async (event) => {
	if (!event.locals.user) error(401, 'Not signed in');
	const outcome = await runAction(event, actions.default, await jsonFields(event.request, ['password']));
	if (outcome.redirect === undefined) return failureAnswer(outcome);
	// Signed in, so the page's other ways out (to sign in, to setup) both
	// mean there is no mail account here to give a password to.
	if (outcome.redirect !== '/inbox') return needsAnswer('setup');
	return json({ success: true });
};
