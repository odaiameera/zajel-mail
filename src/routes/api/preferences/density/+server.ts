import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { writePreferences } from '$lib/server/preferences';
import { isDensity } from '$lib/mail-prefs';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) error(401, 'Not signed in');
	const { value } = (await request.json()) as { value: string };
	if (!isDensity(value)) {
		return json({ error: 'value must be comfortable, standard or compact' }, { status: 400 });
	}
	writePreferences(locals.user.id, { density: value });
	return json({ success: true });
};
