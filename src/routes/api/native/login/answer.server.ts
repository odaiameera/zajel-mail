import { json } from '@sveltejs/kit';
import { failureMessage, type ActionOutcome } from '../bridge.server';

/**
 * A sign-in step's answer. The form's redirect means signed in (the session
 * cookie is on the response). A second step that is waiting says which kinds
 * this login has. A refusal keeps the form's status and words.
 */
export function signInAnswer(outcome: ActionOutcome): Response {
	if (outcome.redirect !== undefined) return json({ signedIn: true });
	const { data, status } = outcome;
	const step = data.secondStep ? { secondStep: true, totp: data.totp === true, passkey: data.passkey === true } : {};
	if (status >= 400) return json({ message: failureMessage(data), ...step }, { status });
	return json({ signedIn: false, ...step });
}
