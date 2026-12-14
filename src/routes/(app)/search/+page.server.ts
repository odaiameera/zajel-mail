import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { createClient } from '$lib/jmap/auth';
import { searchMail } from '$lib/server/search/hybrid';
import { pageCount, pageParams } from '$lib/server/list-page';
import { parseSearch } from '$lib/search/parse';
import { buildJmapFilter, type FilterContext } from '$lib/search/build-filter';
import { findLabelsParentId, isLabelMailbox, isLabelsParent } from '$lib/types/labels';
import { interpret, type WeekStart } from '$lib/search/interpret';
import { readPreferences } from '$lib/server/preferences';

/** The zone the browser left (see calendar), if it is one this runtime knows. */
function zoneFrom(raw: string | undefined): string {
	if (!raw) return 'UTC';
	try {
		const zone = decodeURIComponent(raw);
		new Intl.DateTimeFormat('en', { timeZone: zone });
		return zone;
	} catch {
		return 'UTC';
	}
}

export const load: PageServerLoad = async ({ locals, url, parent, cookies }) => {
	if (!locals.auth) redirect(303, '/login');

	const raw = url.searchParams.get('q')?.trim() ?? '';
	/** The query as first searched, kept while its filters are edited, so it can be brought back. */
	const original = url.searchParams.get('orig')?.trim() || null;
	const { page, pageSize } = pageParams(url, locals.user?.id ?? '');

	// Plain-language parts are read here, locally and exactly; the query in
	// the address stays as typed.
	const timeZone = zoneFrom(cookies.get('calendar_tz'));
	const prefs = locals.user ? readPreferences(locals.user.id, cookies) : {};
	const weekStart = (prefs.calendar_week_start === '0' ? 0 : prefs.calendar_week_start === '6' ? 6 : 1) as WeekStart;
	const reading = interpret(raw, { now: new Date(), timeZone, weekStart });
	const tokens = parseSearch(reading.query);
	const meta = { original, timeZone, inferred: reading.inferred, unsupported: reading.unsupported, interpreted: reading.query };

	if (!raw || !reading.query) {
		return { raw, tokens, ...meta, emails: [], total: 0, page, pageSize, totalPages: 1, ranked: false };
	}

	const { mailboxes } = await parent();
	const labelsParentId = findLabelsParentId(mailboxes);
	const ctx: FilterContext = {
		mailboxesByRole: Object.fromEntries(
			mailboxes.filter((m) => m.role).map((m) => [m.role as string, m.id])
		),
		labelsByName: Object.fromEntries(
			mailboxes
				.filter((m) => isLabelMailbox(m, labelsParentId))
				.map((m) => [m.name.toLowerCase(), m.id])
		),
		foldersByName: Object.fromEntries(
			mailboxes
				.filter((m) => !m.role && !isLabelMailbox(m, labelsParentId) && !isLabelsParent(m, labelsParentId))
				.map((m) => [m.name.toLowerCase(), m.id])
		),
		timeZone
	};

	const filter = buildJmapFilter(tokens, ctx);
	if (!filter) {
		return { raw, tokens, ...meta, emails: [], total: 0, page, pageSize, totalPages: 1, ranked: false };
	}

	const client = createClient(locals.auth);
	const result = await searchMail({
		client,
		accountId: locals.auth.accountId,
		accountRowId: locals.activeAccountId ?? null,
		filter,
		position: (page - 1) * pageSize,
		limit: pageSize
	});

	const totalPages = pageCount(url, page, pageSize, result.total);

	return {
		raw,
		tokens,
		...meta,
		emails: result.emails,
		total: result.total,
		page,
		pageSize,
		totalPages,
		ranked: result.ranked
	};
};
