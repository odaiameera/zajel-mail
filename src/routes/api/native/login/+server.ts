import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { actions } from '../../../login/+page.server';
import { answerAction } from '../bridge';

/**
 * The password step of signing in: the sign-in page's own `password` action,
 * with its checks and its limits. `{ signedIn: true }` comes with the session
 * cookie; `{ secondStep: true, totp, passkey }` comes with the cookie that
 * the code step needs.
 */
export const POST: RequestHandler = (event) =>
	answerAction(event, actions.password, ['email', 'password'], () => json({ signedIn: true }));
