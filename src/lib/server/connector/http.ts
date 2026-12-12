import { connectorEnabled, OAuthFailure } from './oauth';

/** Helpers shared by the connector's endpoints. */

const NO_STORE = { 'cache-control': 'no-store', pragma: 'no-cache' };

/** A JSON answer that must never be kept: tokens, and errors about them. */
export function jsonNoStore(body: unknown, status = 200): Response {
	return Response.json(body, { status, headers: NO_STORE });
}

/** An OAuth error in the shape its standards give it. */
export function oauthError(failure: OAuthFailure): Response {
	return jsonNoStore({ error: failure.code, error_description: failure.message }, failure.status);
}

/** While the connector is off, its endpoints are not there. */
export function notFoundWhenOff(): Response | null {
	return connectorEnabled() ? null : new Response('Not found', { status: 404 });
}

/**
 * The fields of a request an app posts, as OAuth sends them (a form) or as
 * JSON, for the apps that send that instead. Never throws: a body that is
 * neither is no fields.
 */
export async function postedFields(request: Request): Promise<Record<string, string>> {
	const type = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
	try {
		if (type === 'application/json') {
			const body: unknown = await request.json();
			if (!body || typeof body !== 'object') return {};
			return Object.fromEntries(Object.entries(body).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
		}
		const fields: Record<string, string> = {};
		for (const [key, value] of new URLSearchParams(await request.text())) fields[key] = value;
		return fields;
	} catch {
		return {};
	}
}

/** The token of an `Authorization: Bearer` header, or null. */
export function bearerToken(request: Request): string | null {
	const match = /^Bearer +([A-Za-z0-9._~+/-]+=*)$/i.exec(request.headers.get('authorization') ?? '');
	return match ? match[1] : null;
}
