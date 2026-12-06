import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { actions } from '../../../logout/+page.server';
import { answerAction } from '../bridge';

/** Sign this device out, through the sign-out page's action. */
export const POST: RequestHandler = (event) =>
	answerAction(event, actions.default, [], () => json({ success: true }));
