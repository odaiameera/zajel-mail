import type { RequestHandler } from './$types';
import { connectorEnabledFor, grantForAccessToken } from '$lib/server/connector/oauth';
import { bearerToken, notFoundWhenOff } from '$lib/server/connector/http';
import { serveMcp } from '$lib/server/connector/server';

/**
 * The connector: this mailbox as a remote MCP server (Streamable HTTP). Add
 * this address in Claude as a custom connector. Every request carries a
 * token from the sign-in under /oauth; without a good one the answer says
 * where to get it, which is how the app finds the sign-in.
 */

function unauthorized(origin: string, hadToken: boolean): Response {
	const challenge = [
		'Bearer',
		`resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
		...(hadToken ? ['error="invalid_token"', 'error_description="The access token is not valid or has expired"'] : [])
	];
	return Response.json(
		{ error: hadToken ? 'invalid_token' : 'unauthorized', error_description: 'Sign in to Zajel Mail to use this connector' },
		{ status: 401, headers: { 'www-authenticate': `${challenge[0]} ${challenge.slice(1).join(', ')}`, 'cache-control': 'no-store' } }
	);
}

const serve: RequestHandler = async ({ request, url }) => {
	const off = notFoundWhenOff();
	if (off) return off;
	const token = bearerToken(request);
	const grant = token ? grantForAccessToken(token) : null;
	// Switching the connector off in Settings stops every connected app at
	// its next request, without disconnecting them.
	if (!token || !grant || !connectorEnabledFor(grant.userId)) return unauthorized(url.origin, token !== null);
	return serveMcp(request, grant, token);
};

export const GET = serve;
export const POST = serve;
export const DELETE = serve;
