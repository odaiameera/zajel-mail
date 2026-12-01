import type { RequestHandler } from './$types';
import { actions } from '../../../login/+page.server';
import { jsonFields, runAction } from '../bridge.server';
import { signInAnswer } from './answer.server';

/**
 * The password step of signing in, run by the sign-in form's own action, so
 * the checks and the limits on wrong passwords are the form's.
 *
 *   200 { signedIn: true }                         the session cookie is set
 *   200 { signedIn: false, secondStep, totp, passkey }   a code is wanted next
 *   400, 401, 429 { message }
 */
export const POST: RequestHandler = async (event) =>
	signInAnswer(await runAction(event, actions.password, await jsonFields(event.request, ['email', 'password'])));
