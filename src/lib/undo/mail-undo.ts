import { showToast } from '$lib/stores/toast';
import { mailboxKind } from '$lib/mailboxes';
import type { Mailbox } from '$lib/jmap/types';

/**
 * Undo for Archive, Move to Trash and Move to a folder (review §22).
 * Offered only when where the messages came from is known for certain: the
 * list is a folder they are all in. Never for deleting for good, which keeps
 * its confirmation, nor for a label (which adds, and moves nothing), nor
 * from Search, Starred or a label list, where a message's folder isn't
 * the list's.
 */
export type UndoableAction = 'archive' | 'trash' | 'moveTo';

export interface UndoPlan {
	ids: string[];
	action: UndoableAction;
	/** The folder the messages go back to. */
	origin: string;
}

/** Folders a message can be put back into. */
const RETURNABLE_ROLES = new Set(['inbox', 'archive', 'junk']);

/** Where Undo would put the messages back, or null when Undo shouldn't be offered. */
export function undoOrigin(opts: {
	action: string;
	permanent?: boolean;
	targetMailboxId?: string;
	sourceMailboxId?: string | null;
	mailboxes: Pick<Mailbox, 'id' | 'name' | 'role' | 'parentId'>[];
	/** Where each message (or conversation) is filed now, before the action. */
	filedIn: Record<string, boolean>[];
}): string | null {
	const { action, sourceMailboxId: from, mailboxes } = opts;
	if (action !== 'archive' && action !== 'trash' && action !== 'moveTo') return null;
	if (opts.permanent || !from) return null;
	const source = mailboxes.find((m) => m.id === from);
	if (!source) return null;
	const kind = mailboxKind(source as Mailbox, mailboxes as Mailbox[]);
	if (kind !== 'folder' && !(kind === 'system' && RETURNABLE_ROLES.has(source.role ?? ''))) return null;
	if (action === 'archive' && source.role === 'archive') return null;
	if (action === 'moveTo') {
		const target = mailboxes.find((m) => m.id === opts.targetMailboxId);
		if (!target || target.id === from || mailboxKind(target as Mailbox, mailboxes as Mailbox[]) === 'label') return null;
	}
	if (opts.filedIn.length === 0 || !opts.filedIn.every((ids) => ids[from] === true)) return null;
	return from;
}

/** Put the messages back. The ids that couldn't be moved back (all of them when the request failed). */
export async function reverse(plan: UndoPlan, fetchImpl: typeof fetch = fetch): Promise<string[]> {
	if (plan.action === 'trash') {
		// Out of Trash, back where it was, labels kept; one request each, as the server takes it.
		const results = await Promise.all(
			plan.ids.map((id) =>
				fetchImpl(`/api/email/${encodeURIComponent(id)}`, {
					method: 'PATCH',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ action: 'restore', mailboxId: plan.origin })
				})
					.then((res) => (res.ok ? null : id))
					.catch(() => id)
			)
		);
		return results.filter((id): id is string => id !== null);
	}
	const res = await fetchImpl('/api/email/bulk', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ ids: plan.ids, action: 'moveTo', targetMailboxId: plan.origin })
	}).catch(() => null);
	if (!res?.ok) return [...plan.ids];
	const data = (await res.json().catch(() => ({}))) as { failed?: unknown };
	return Array.isArray(data.failed) ? data.failed.filter((id): id is string => typeof id === 'string') : [];
}

/** "Archived", "3 messages moved to Trash", "Moved to Receipts". */
export function doneText(plan: Pick<UndoPlan, 'ids' | 'action'>, targetName?: string): string {
	const n = plan.ids.length;
	const what = plan.action === 'archive' ? 'archived' : plan.action === 'trash' ? 'moved to Trash' : `moved to ${targetName ?? 'the folder'}`;
	return n === 1 ? what.charAt(0).toUpperCase() + what.slice(1) : `${n} messages ${what}`;
}

/**
 * Say what was done, with Undo. Each notice keeps its own messages and
 * folder, so quick successive actions undo separately; a second press of
 * the same Undo does nothing more. A reversal that fails says so and where
 * the messages still are, rather than claiming success.
 */
export function offerUndo(
	plan: UndoPlan,
	opts: { message: string; originName: string; refresh: () => Promise<unknown>; fetchImpl?: typeof fetch }
): void {
	let used = false;
	showToast({
		message: opts.message,
		// Time to read and decide, apart from any animation.
		duration: 8000,
		action: {
			label: 'Undo',
			onClick: () => {
				if (used) return;
				used = true;
				void (async () => {
					const failed = await reverse(plan, opts.fetchImpl);
					if (failed.length === 0) {
						showToast({ message: `Back in ${opts.originName}`, duration: 3000 });
					} else {
						const n = failed.length;
						showToast({ message: `Couldn’t undo for ${n} message${n === 1 ? '' : 's'}. ${n === 1 ? 'It is' : 'They are'} still where you moved ${n === 1 ? 'it' : 'them'}.` });
					}
					await opts.refresh();
				})();
			}
		}
	});
}
