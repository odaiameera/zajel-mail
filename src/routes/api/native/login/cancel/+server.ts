import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { actions } from '../../../../login/+page.server';
import { runAction } from '../../bridge.server';

/** Give up a second step that is waiting, back to the password. */
export const POST: RequestHandler = async (event) => {
	await runAction(event, actions.cancel);
	return json({ success: true });
};
