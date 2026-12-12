import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { listAccounts } from '$lib/server/auth/accounts';
import { stepUpRequired } from '$lib/server/auth/step-up';
import { approveRequest, connectorEnabledFor, denyRequest, getAuthorizeRequest } from '$lib/server/connector/oauth';
import { logEvent } from '$lib/server/log';

function validTimeZone(value: unknown): string {
	if (typeof value !== 'string' || value.length > 64) return 'UTC';
	try {
		return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone;
	} catch {
		return 'UTC';
	}
}

/**
 * Your answer on the consent page. Yes hands an app outside this server a
 * lasting way into the mailbox, which is more reach than the session that
 * says it: like adding a passkey, it needs a fresh re-check, so a stolen
 * session cookie can't connect an app of its own. The answer is the address
 * the page then sends the browser to; the app learns the outcome there.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
	if (!locals.user) error(401, 'Not signed in');
	if (!connectorEnabledFor(locals.user.id)) error(404, 'The connector is switched off');
	const body = (await request.json().catch(() => null)) as
		| { request?: unknown; allow?: unknown; accounts?: unknown; write?: unknown; timeZone?: unknown }
		| null;
	const pending = typeof body?.request === 'string' ? getAuthorizeRequest(body.request) : null;
	if (!pending) error(410, 'This request has expired. Start again from the app.');

	if (body?.allow !== true) return json({ redirect: denyRequest(pending, url.origin) });

	const refusal = stepUpRequired(locals);
	if (refusal) return refusal;

	// Only accounts that are this login's own, whatever the page sent.
	const asked = new Set(Array.isArray(body.accounts) ? body.accounts.filter((id): id is string => typeof id === 'string') : []);
	const accountIds = listAccounts(locals.user.id).map((account) => account.id).filter((id) => asked.has(id));
	if (accountIds.length === 0) error(400, 'Choose at least one mail account');

	const write = body.write === true;
	logEvent('info', 'connector', 'app_connected', { accounts: accountIds.length, write });
	return json({
		redirect: approveRequest(pending, { userId: locals.user.id, accountIds, write, timeZone: validTimeZone(body.timeZone) }, url.origin)
	});
};
