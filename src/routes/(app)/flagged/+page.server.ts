import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { createClient } from '$lib/jmap/auth';
import { loadListPage } from '$lib/server/conversations';
import { userEmailFromAuth } from '$lib/server/user';
import { getDefaultSort } from '$lib/server/db/queries/app-prefs';
import { listMarkedIds } from '$lib/server/db/queries/reminders';
import { pageCount, pageParams, reminderViews } from '$lib/server/list-page';

/**
 * Flagged view: every $flagged message across all folders (Gmail "Starred"
 * semantics), excluding trash and junk.
 */
export const load: PageServerLoad = async ({ locals, url, parent }) => {
	if (!locals.auth) redirect(303, '/login');

	const userEmail = userEmailFromAuth(locals.auth);
	const { page, pageSize } = pageParams(url, locals.user?.id ?? '');

	const { mailboxes } = await parent();
	const conditions: Record<string, unknown>[] = [{ hasKeyword: '$flagged' }];
	for (const role of ['trash', 'junk']) {
		const mb = mailboxes.find((m) => m.role === role);
		if (mb) conditions.push({ operator: 'NOT', conditions: [{ inMailbox: mb.id }] });
	}
	const filter = { operator: 'AND', conditions };

	const client = createClient(locals.auth);
	const result = await loadListPage(client, locals.auth.accountId, locals.user?.id ?? '', mailboxes, {
		mailbox: null,
		filter,
		position: (page - 1) * pageSize,
		limit: pageSize,
		sort: getDefaultSort(locals.user?.id ?? '')
	});

	const totalPages = pageCount(url, page, pageSize, result.total);

	return {
		emails: result.emails,
		total: result.total,
		threads: result.threads,
		page,
		pageSize,
		totalPages,
		remindedIds: listMarkedIds(userEmail),
		reminders: reminderViews(userEmail)
	};
};
