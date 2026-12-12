import type { RequestHandler } from './$types';
import { protectedResourceMetadata } from '$lib/server/connector/oauth';
import { notFoundWhenOff } from '$lib/server/connector/http';

/** RFC 9728, at the root and under the MCP endpoint's own path: who signs apps in for /mcp. */
export const GET: RequestHandler = ({ url, params }) => {
	if (params.rest !== '' && params.rest !== 'mcp') return new Response('Not found', { status: 404 });
	return notFoundWhenOff() ?? Response.json(protectedResourceMetadata(url.origin), { headers: { 'cache-control': 'max-age=300' } });
};
