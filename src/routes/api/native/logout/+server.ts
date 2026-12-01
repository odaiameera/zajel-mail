import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { actions } from '../../../logout/+page.server';
import { runAction } from '../bridge.server';

/** Sign this device out: the session is deleted on the server and its cookie cleared. */
export const POST: RequestHandler = async (event) => {
	await runAction(event, actions.default);
	return json({ success: true });
};
