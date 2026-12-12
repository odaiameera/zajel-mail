import type { RequestHandler } from './$types';
import { revokeToken } from '$lib/server/connector/oauth';
import { notFoundWhenOff, postedFields } from '$lib/server/connector/http';

/** RFC 7009: an app that is being removed hands its token back, which disconnects it here too. */
export const POST: RequestHandler = async ({ request }) => {
	const off = notFoundWhenOff();
	if (off) return off;
	const { token } = await postedFields(request);
	if (token) revokeToken(token);
	// The same answer whether or not the token was one of ours.
	return new Response(null, { status: 200, headers: { 'cache-control': 'no-store' } });
};
