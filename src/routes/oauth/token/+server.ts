import type { RequestHandler } from './$types';
import { exchangeCode, OAuthFailure, refreshTokens } from '$lib/server/connector/oauth';
import { jsonNoStore, notFoundWhenOff, oauthError, postedFields } from '$lib/server/connector/http';

/**
 * Where an app trades your approval for tokens, and later a refresh token
 * for the next pair. Called by the app's own server, not a browser: it is
 * let past the cross-site checks in hooks.server.ts by name, and goes by
 * the code or token in the request alone.
 */
export const POST: RequestHandler = async ({ request }) => {
	const off = notFoundWhenOff();
	if (off) return off;
	const body = await postedFields(request);
	try {
		const clientId = body.client_id ?? '';
		if (!clientId) throw new OAuthFailure('invalid_client', 'client_id is required', 401);
		if (body.grant_type === 'authorization_code') {
			if (!body.code || !body.code_verifier) throw new OAuthFailure('invalid_request', 'code and code_verifier are required');
			return jsonNoStore(exchangeCode({ code: body.code, clientId, redirectUri: body.redirect_uri ?? null, codeVerifier: body.code_verifier }));
		}
		if (body.grant_type === 'refresh_token') {
			if (!body.refresh_token) throw new OAuthFailure('invalid_request', 'refresh_token is required');
			return jsonNoStore(refreshTokens({ refreshToken: body.refresh_token, clientId }));
		}
		throw new OAuthFailure('unsupported_grant_type', 'grant_type must be authorization_code or refresh_token');
	} catch (err) {
		if (err instanceof OAuthFailure) return oauthError(err);
		throw err;
	}
};
