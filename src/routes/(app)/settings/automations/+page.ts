import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

/**
 * Automations is, for now, the Scheduled jobs section of Assistant (one
 * preference, one place): its own address leads there, so a link or a
 * bookmark to it works.
 */
export const load: PageLoad = () => {
	redirect(307, '/settings/assistant#jobs');
};
