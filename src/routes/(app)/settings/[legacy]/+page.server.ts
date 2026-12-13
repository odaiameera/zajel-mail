import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/**
 * Settings pages that were renamed or merged into another, so old bookmarks
 * still land. Only reached for a name with no page of its own: SvelteKit
 * prefers the real pages beside this one.
 */
const MOVED: Record<string, string> = {
	account: '/settings/accounts',
	advanced: '/settings/backup',
	agent: '/settings/assistant',
	'auto-reply': '/settings/messages/out-of-office',
	composer: '/settings/messages#composer',
	folders: '/settings/folders-labels',
	'import-export': '/settings/backup',
	jev: '/settings/inbox-tabs',
	labels: '/settings/folders-labels',
	mail: '/settings/messages',
	reset: '/settings/backup#reset',
	rules: '/settings/folders-labels#rules',
	search: '/settings/assistant#search',
	signatures: '/settings/messages/signatures'
};

export const load: PageServerLoad = ({ params }) => {
	const to = Object.hasOwn(MOVED, params.legacy) ? MOVED[params.legacy] : undefined;
	if (!to) error(404, 'Not found');
	redirect(308, to);
};
