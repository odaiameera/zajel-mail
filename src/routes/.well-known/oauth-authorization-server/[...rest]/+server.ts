import type { RequestHandler } from './$types';
import { authorizationServerMetadata } from '$lib/server/connector/oauth';
import { notFoundWhenOff } from '$lib/server/connector/http';

/** RFC 8414: the connector's sign-in endpoints. Some apps ask with the MCP path on the end. */
export const GET: RequestHandler = ({ url, params }) => {
	if (params.rest !== '' && params.rest !== 'mcp') return new Response('Not found', { status: 404 });
	return notFoundWhenOff() ?? Response.json(authorizationServerMetadata(url.origin), { headers: { 'cache-control': 'max-age=300' } });
};
