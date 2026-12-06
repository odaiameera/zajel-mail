import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { actions } from '../../../../login/+page.server';
import { answerAction } from '../../bridge';

/** The second step: an authenticator or recovery code, through the page's `code` action. */
export const POST: RequestHandler = (event) =>
	answerAction(event, actions.code, ['code'], () => json({ signedIn: true }));
