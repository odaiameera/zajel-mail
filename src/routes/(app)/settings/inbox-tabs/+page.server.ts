import type { PageServerLoad } from './$types';
import { getJevSettings } from '$lib/server/db/queries/jev-settings';
import { decisionStats, getUsage, lastDecidedAt } from '$lib/server/db/queries/jev-decisions';
import { listPins } from '$lib/server/db/queries/jev-learning';
import {
	costUsd,
	jevMode,
	jevModel,
	PRICE_PER_MILLION_INPUT_TOKENS
} from '$lib/server/jev/client';
import { BODY_EXCERPT_CHARS } from '$lib/server/jev/email-state';
import { PREVIEW_LIMIT } from '$lib/server/jev/judge';

function startOfMonthUtc(now = new Date()): number {
	return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
}

export const load: PageServerLoad = async ({ parent }) => {
	const { accounts, activeAccountId, mailboxes } = await parent();
	// The preview judges the newest Inbox emails, up to its limit: fewer when
	// the Inbox holds fewer, so the button can say exactly how many.
	const inboxTotal = mailboxes?.find((m) => m.role === 'inbox')?.totalEmails ?? null;
	const monthStart = startOfMonthUtc();
	return {
		jev: {
			mode: jevMode(),
			model: jevModel(),
			pricePerMillion: PRICE_PER_MILLION_INPUT_TOKENS,
			excerptChars: BODY_EXCERPT_CHARS,
			previewLimit: PREVIEW_LIMIT,
			previewCount: inboxTotal === null ? PREVIEW_LIMIT : Math.min(PREVIEW_LIMIT, inboxTotal)
		},
		jevAccounts: (accounts ?? []).map((a) => {
			const settings = getJevSettings(a.id);
			const usage = getUsage(a.id);
			return {
				id: a.id,
				email: a.email,
				displayName: a.displayName,
				isActive: a.id === activeAccountId,
				inboxTabs: settings.inboxTabs,
				jevEnabled: settings.jevEnabled,
				spamMode: settings.spamMode,
				pins: listPins(a.id).map((p) => ({ sender: p.sender, category: p.category })),
				lastSortedAt: lastDecidedAt(a.id),
				month: {
					...decisionStats(a.id, monthStart),
					inputTokens: usage.inputTokens,
					costUsd: costUsd(usage.inputTokens)
				}
			};
		})
	};
};
