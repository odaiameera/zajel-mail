import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { revokeGrant } from '$lib/server/connector/oauth';

/** Disconnect an app. Its tokens stop working with this request. */
export const DELETE: RequestHandler = ({ locals, params }) => {
	if (!locals.user) error(401, 'Not signed in');
	if (!revokeGrant(locals.user.id, params.id)) error(404, 'Unknown app');
	return json({ success: true });
};
