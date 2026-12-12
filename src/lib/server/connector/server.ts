import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { errorFields, logEvent } from '$lib/server/log';
import { ACCESS_TTL_MS, type Grant } from './oauth';
import { CONNECTOR_INSTRUCTIONS, toolsForGrant } from './tools';

/**
 * The MCP server behind /mcp: Streamable HTTP, with no session kept between
 * requests. Each request gets a server of its own, built for the grant its
 * token stands for, so an app only ever sees the tools it was allowed and
 * they only ever act for that grant.
 */

export function buildServer(grant: Grant): McpServer {
	const server = new McpServer({ name: 'zajel-mail', title: 'Zajel Mail', version: '1.0.0' }, { instructions: CONNECTOR_INSTRUCTIONS });
	for (const tool of toolsForGrant(grant)) {
		server.registerTool(
			tool.name,
			{ title: tool.title, description: tool.description, inputSchema: tool.inputSchema, annotations: tool.annotations },
			async (args) => {
				const result = await tool.run(grant, args as Record<string, unknown>);
				return { content: [{ type: 'text' as const, text: result.text }], ...(result.isError ? { isError: true } : {}) };
			}
		);
	}
	return server;
}

const handler = createMcpHandler(
	({ authInfo }) => {
		const grant = authInfo?.extra?.grant as Grant | undefined;
		// The route never calls in without one; a server with no tools is the
		// safe answer if that ever changed.
		if (!grant) return new McpServer({ name: 'zajel-mail', version: '1.0.0' });
		return buildServer(grant);
	},
	{
		onerror: (error) => logEvent('warn', 'connector', 'mcp_error', errorFields(error))
	}
);

/** Serve one MCP request for a grant the route has already checked. */
export function serveMcp(request: Request, grant: Grant, token: string): Promise<Response> {
	return handler.fetch(request, {
		authInfo: {
			token,
			clientId: grant.clientId,
			scopes: grant.scope,
			expiresAt: Math.floor((Date.now() + ACCESS_TTL_MS) / 1000),
			extra: { grant }
		}
	});
}
