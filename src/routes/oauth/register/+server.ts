import type { RequestHandler } from './$types';
import { OAuthFailure, registerClient } from '$lib/server/connector/oauth';
import { jsonNoStore, notFoundWhenOff, oauthError } from '$lib/server/connector/http';

/**
 * RFC 7591: an app introduces itself before asking to connect. Open to
 * anyone, as the standard has it, and worth nothing on its own: the app
 * still has to be approved by you, signed in, on the consent page.
 */
export const POST: RequestHandler = async ({ request }) => {
	const off = notFoundWhenOff();
	if (off) return off;
	const metadata: unknown = await request.json().catch(() => null);
	try {
		const client = registerClient(metadata);
		return jsonNoStore(
			{
				client_id: client.id,
				client_id_issued_at: Math.floor(Date.now() / 1000),
				client_name: client.name,
				redirect_uris: client.redirectUris,
				grant_types: ['authorization_code', 'refresh_token'],
				response_types: ['code'],
				// A public client: it proves itself with PKCE, not a secret.
				token_endpoint_auth_method: 'none'
			},
			201
		);
	} catch (err) {
		if (err instanceof OAuthFailure) return oauthError(err);
		throw err;
	}
};
