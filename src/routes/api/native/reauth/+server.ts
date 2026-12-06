import { isRedirect, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { actions, load } from '../../../reauth/+page.server';
import { answerAction, doneUnlessSentAway, runLoad } from '../bridge';

/**
 * The mail account that needs its password again, and the other accounts to
 * switch to instead. `{ required: false }` when the active account works.
 */
export const GET: RequestHandler = async (event) => {
	try {
		return json({ required: true, ...(await runLoad(load, event)) });
	} catch (thrown) {
		if (!isRedirect(thrown)) throw thrown;
		if (thrown.location === '/inbox') return json({ required: false });
		return doneUnlessSentAway(thrown.location);
	}
};

/** Re-enter the active mail account's password, through the page's action. */
export const POST: RequestHandler = (event) =>
	answerAction(event, actions.default, ['password'], doneUnlessSentAway);
