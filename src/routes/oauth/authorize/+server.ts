import { error, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	connectorEnabled,
	createAuthorizeRequest,
	getClient,
	OAuthFailure,
	parseScope,
	redirectWith,
	registeredRedirect,
	resourceAllowed
} from '$lib/server/connector/oauth';

/**
 * Where an app sends the browser to ask for access. Nothing is decided
 * here: the request is checked and kept, and the browser goes on to the
 * consent page, which asks you to sign in first if you aren't.
 *
 * A request naming an app or a return address this server doesn't know is
 * never answered by sending the browser anywhere: that address is the one
 * thing an impostor would want to choose.
 */
export const GET: RequestHandler = ({ url }) => {
	if (!connectorEnabled()) error(404, 'Not found');
	const q = url.searchParams;
	const client = getClient(q.get('client_id') ?? '');
	if (!client) error(400, 'This app isn’t registered with Zajel Mail. Remove the connector in the app and add it again.');
	const asked = q.get('redirect_uri') ?? (client.redirectUris.length === 1 ? client.redirectUris[0] : null);
	const redirectUri = registeredRedirect(client, asked);
	if (!redirectUri) error(400, 'This request would send you somewhere the app didn’t register. Nothing was connected.');

	const state = q.get('state');
	const back = (code: string, description: string): never =>
		redirect(303, redirectWith({ redirectUri, state: state !== null && state.length <= 2000 ? state : null }, url.origin, { error: code, error_description: description }));

	if (q.get('response_type') !== 'code') back('unsupported_response_type', 'response_type must be code');
	const challenge = q.get('code_challenge') ?? '';
	if (!/^[A-Za-z0-9_-]{43}$/.test(challenge) || q.get('code_challenge_method') !== 'S256') {
		back('invalid_request', 'PKCE is required: send code_challenge with code_challenge_method=S256');
	}
	if (state !== null && state.length > 2000) back('invalid_request', 'state is too long');
	if (!resourceAllowed(q.get('resource'), url.origin)) back('invalid_target', 'resource must be this server’s /mcp address');

	let id: string;
	try {
		id = createAuthorizeRequest({ clientId: client.id, redirectUri, state, codeChallenge: challenge, scope: parseScope(q.get('scope')) });
	} catch (err) {
		if (err instanceof OAuthFailure) back(err.code, err.message);
		throw err;
	}
	redirect(303, `/oauth/consent?r=${id}`);
};
