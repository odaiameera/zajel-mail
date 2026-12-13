import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { createClient } from '$lib/jmap/auth';
import { loadListPage } from '$lib/server/conversations';
import type { ThreadSummary } from '$lib/threads';
import { mailboxDisplayName } from '$lib/utils/mailbox-display';
import { userEmailFromAuth } from '$lib/server/user';
import { getDefaultSort } from '$lib/server/db/queries/app-prefs';
import { listMarkedIds } from '$lib/server/db/queries/reminders';
import { pageCount, pageParams, reminderViews } from '$lib/server/list-page';
import { listScheduledSends } from '$lib/server/db/queries/scheduled-sends';
import { isScheduledMailbox } from '$lib/jmap/mailbox';
import { parseListFilter, listFilterCondition } from '$lib/email-filters';

export const load: PageServerLoad = async ({ locals, url, params, parent }) => {
	if (!locals.auth) {
		redirect(303, '/login');
	}

	const client = createClient(locals.auth);
	const { mailboxes, labels } = await parent();

	const mailbox = mailboxes.find((m) => m.id === params.id);
	if (!mailbox) {
		return {
			emails: [],
			total: 0,
			mailboxName: 'Unknown',
			mailboxId: params.id,
			unreadCount: 0,
			page: 1,
			pageSize: 50,
			totalPages: 1,
			remindedIds: [],
			reminders: [],
			scheduled: [],
			threads: null as Record<string, ThreadSummary> | null,
			filter: parseListFilter(url.searchParams.get('filter'))
		};
	}

	const userEmail = userEmailFromAuth(locals.auth);
	const { page, pageSize } = pageParams(url, locals.user?.id ?? '');
	const filter = parseListFilter(url.searchParams.get('filter'));

	const result = await loadListPage(client, locals.auth.accountId, locals.user?.id ?? '', mailboxes, {
		mailbox,
		filter: listFilterCondition(filter),
		position: (page - 1) * pageSize,
		limit: pageSize,
		sort: getDefaultSort(locals.user?.id ?? '')
	});

	const totalPages = pageCount(url, page, pageSize, result.total);

	// When each message in Scheduled goes out, or that it didn't.
	const scheduled =
		isScheduledMailbox(mailbox) && locals.activeAccountId
			? listScheduledSends(locals.activeAccountId).map((r) => ({
					emailId: r.jmap_email_id,
					sendAt: r.send_at,
					status: r.status,
					error: r.last_error
				}))
			: [];

	return {
		emails: result.emails,
		total: result.total,
		threads: result.threads,
		mailboxName: mailboxDisplayName(mailbox, labels),
		mailboxId: mailbox.id,
		unreadCount: mailbox.unreadEmails,
		page,
		pageSize,
		totalPages,
		remindedIds: listMarkedIds(userEmail),
		reminders: reminderViews(userEmail),
		scheduled,
		filter
	};
};
