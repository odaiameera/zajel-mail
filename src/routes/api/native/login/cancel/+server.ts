import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { actions } from '../../../../login/+page.server';
import { answerAction } from '../../bridge';

/** Give up a second step that is waiting, through the page's `cancel` action. */
export const POST: RequestHandler = (event) =>
	answerAction(event, actions.cancel, [], () => json({ success: true }));
