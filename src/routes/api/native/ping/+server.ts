import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { hasAppUser } from '$lib/server/auth/user';

/** The version of the /api/native answers; raised when one changes shape. */
const NATIVE_API = 1;

/**
 * Says "this is a Zajel Mail server" to an app that was only given an
 * address, before anyone is signed in. `ready` is false until the master
 * login exists, which is set up in a browser.
 */
export const GET: RequestHandler = () =>
	json({ app: 'zajel-mail', native: NATIVE_API, ready: hasAppUser() }, { headers: { 'cache-control': 'no-store' } });
