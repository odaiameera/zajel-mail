import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { hasAppUser } from '$lib/server/auth/user';

/**
 * Tells the native app that the address it was given is a Zajel Mail server
 * it can talk to, before anyone has signed in. Says nothing else about the
 * server: no version, no account.
 */
export const GET: RequestHandler = ({ locals }) => {
	return json(
		{
			app: 'zajel-mail',
			/** The version of the endpoints under /api/native. */
			native: 1,
			/** False until the first-run setup has made the master login. */
			setup: hasAppUser(),
			/** Whether the session sent with this request is still good. */
			signedIn: !!locals.user
		},
		{ headers: { 'cache-control': 'no-store' } }
	);
};
