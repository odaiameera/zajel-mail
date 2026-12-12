import { redirect } from '@sveltejs/kit';
import { PAGE_SIZES } from '$lib/mail-prefs';
import { getDefaultPageSize } from '$lib/server/db/queries/app-prefs';
import { listReminders } from '$lib/server/db/queries/reminders';

/** `?page=` and `?pageSize=` of a mail list, the size falling back to the user's default. */
export function pageParams(url: URL, userId: string): { page: number; pageSize: number } {
	const rawSize = parseInt(url.searchParams.get('pageSize') ?? '', 10);
	const pageSize = (PAGE_SIZES as readonly number[]).includes(rawSize) ? rawSize : getDefaultPageSize(userId);
	const rawPage = parseInt(url.searchParams.get('page') ?? '', 10);
	const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
	return { page, pageSize };
}

/** How many pages `total` rows make; a page past the last redirects to the last. */
export function pageCount(url: URL, page: number, pageSize: number, total: number): number {
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	if (page > totalPages) {
		const clamped = new URL(url);
		clamped.searchParams.set('page', String(totalPages));
		redirect(303, clamped.pathname + clamped.search);
	}
	return totalPages;
}

/** The user's reminders, as the mail lists show them. */
export function reminderViews(userEmail: string) {
	return listReminders(userEmail).map((r) => ({
		emailId: r.jmap_email_id,
		remindAt: r.remind_at,
		originalMailboxId: r.original_mailbox_id
	}));
}
