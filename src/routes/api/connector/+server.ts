import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { listAccounts } from '$lib/server/auth/accounts';
import { stepUpRequired } from '$lib/server/auth/step-up';
import { connectorEnabledFor, listGrants, resourceUrl, SCOPE_WRITE, setConnectorEnabled } from '$lib/server/connector/oauth';

/** Settings → Connectors: whether the connector is on, its address, and the apps connected to it. */
export const GET: RequestHandler = ({ locals, url }) => {
	if (!locals.user) error(401, 'Not signed in');
	const emails = new Map(listAccounts(locals.user.id).map((account) => [account.id, account.email]));
	return json({
		enabled: connectorEnabledFor(locals.user.id),
		url: resourceUrl(url.origin),
		// An address other than https can't be added to Claude; the page says so.
		secure: url.protocol === 'https:',
		apps: listGrants(locals.user.id).map((grant) => ({
			id: grant.id,
			name: grant.clientName,
			accounts: grant.accountIds.map((id) => emails.get(id)).filter((email): email is string => email !== undefined),
			write: grant.scope.includes(SCOPE_WRITE),
			connectedAt: grant.createdAt,
			lastUsedAt: grant.lastUsedAt
		}))
	});
};

/**
 * Switch the connector on or off. On opens a way into the mailbox from
 * outside, so it needs a fresh re-check; off never does.
 */
export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) error(401, 'Not signed in');
	const body = (await request.json().catch(() => null)) as { enabled?: unknown } | null;
	if (typeof body?.enabled !== 'boolean') error(400, 'enabled must be true or false');
	if (body.enabled) {
		const refusal = stepUpRequired(locals);
		if (refusal) return refusal;
	}
	setConnectorEnabled(locals.user.id, body.enabled);
	return json({ success: true, enabled: body.enabled });
};
