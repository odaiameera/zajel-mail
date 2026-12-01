import type { RequestHandler } from './$types';
import { actions } from '../../../../login/+page.server';
import { jsonFields, runAction } from '../../bridge.server';
import { signInAnswer } from '../answer.server';

/**
 * The second step: an authenticator or recovery code, for the sign-in the
 * `mfa` cookie from the password step names.
 *
 *   200 { signedIn: true }
 *   401, 429 { message, secondStep?, totp?, passkey? }   without `secondStep`, start again from the password
 */
export const POST: RequestHandler = async (event) =>
	signInAnswer(await runAction(event, actions.code, await jsonFields(event.request, ['code'])));
