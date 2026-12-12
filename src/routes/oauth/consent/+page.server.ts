import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { rememberReturn } from '$lib/server/auth/sign-in';
import { connectorEnabled, connectorEnabledFor, getAuthorizeRequest, getClient, SCOPE_WRITE } from '$lib/server/connector/oauth';

/**
 * The page an app's request to connect lands on. Signed out, it sends you
 * to sign in and brings you back. It never decides anything itself: the
 * answer is posted to /api/connector/consent.
 */
export const load: PageServerLoad = ({ locals, url, cookies, setHeaders }) => {
	if (!connectorEnabled()) error(404, 'Not found');
	if (!locals.user) {
		rememberReturn(cookies, url);
		redirect(303, '/login');
	}
	// Never kept: Back to it after answering would offer a request that is spent.
	setHeaders({ 'cache-control': 'no-store' });
	if (!connectorEnabledFor(locals.user.id)) error(404, 'Not found');

	const request = getAuthorizeRequest(url.searchParams.get('r') ?? '');
	const client = request ? getClient(request.clientId) : null;
	if (!request || !client) return { request: null, accounts: [], email: locals.user.email };

	const returnsTo = new URL(request.redirectUri);
	return {
		request: {
			id: request.id,
			app: client.name,
			// The app's name is whatever it called itself. Where the answer is
			// sent is the part that can't be made up, so the page shows it.
			returnsTo: returnsTo.hostname === 'localhost' || returnsTo.hostname === '127.0.0.1' || returnsTo.hostname === '[::1]' ? 'an app on this computer' : returnsTo.host,
			canWrite: request.scope.includes(SCOPE_WRITE)
		},
		email: locals.user.email,
		accounts: (locals.accounts ?? []).map((account) => ({ id: account.id, email: account.email, needsReauth: account.needsReauth }))
	};
};
