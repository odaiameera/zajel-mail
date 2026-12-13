import type { JMAPClient } from './client';
import type { Mailbox } from './types';
import { emailMailboxMembership, sendEmailUpdates } from './email';
import { LABELS_PARENT_NAME, findLabelsParentId } from '$lib/types/labels';
import { nextMailboxIds, sameMailboxIds } from '$lib/mailboxes';
import { MAX_FOLDER_NAME_LENGTH, deleteFolder, renameFolder, type MutateFolderResult } from './folders';

type CreateLabelResult = { id: string } | { error: string };
type MutateLabelResult = MutateFolderResult;

/** Fetch every mailbox (id/name/parentId) — the shared building block. */
async function getAllMailboxes(client: JMAPClient, accountId: string): Promise<Mailbox[]> {
	const response = await client.request([
		[
			'Mailbox/get',
			{
				accountId,
				ids: null,
				properties: ['id', 'name', 'role', 'sortOrder', 'totalEmails', 'unreadEmails', 'parentId']
			},
			'0'
		]
	]);
	return (response.methodResponses[0][1] as { list: Mailbox[] }).list ?? [];
}

/**
 * Find or create the "Labels" container mailbox and return its id. Labels are
 * children of this mailbox, so it must exist before any label is created.
 */
async function ensureLabelsParent(client: JMAPClient, accountId: string): Promise<string> {
	const mailboxes = await getAllMailboxes(client, accountId);
	const existing = findLabelsParentId(mailboxes);
	if (existing) return existing;

	const response = await client.request([
		[
			'Mailbox/set',
			{
				accountId,
				create: { labels: { name: LABELS_PARENT_NAME, role: null, parentId: null } }
			},
			'0'
		]
	]);

	const result = response.methodResponses[0][1] as {
		created?: Record<string, { id: string }>;
	};
	const id = result.created?.labels?.id;
	if (!id) throw new Error('Could not create the Labels container mailbox');
	return id;
}

/**
 * Return every label mailbox — i.e. every direct child of the "Labels"
 * container. Returns [] if the container doesn't exist yet.
 */
export async function listLabelMailboxes(
	client: JMAPClient,
	accountId: string
): Promise<Mailbox[]> {
	const mailboxes = await getAllMailboxes(client, accountId);
	const parentId = findLabelsParentId(mailboxes);
	if (!parentId) return [];
	return mailboxes.filter((m) => m.parentId === parentId);
}

/**
 * Why a label name can't be used, or null. A "/" would read as a further
 * level under Labels/ over IMAP, and the length limit is the one folders have.
 */
export function labelNameProblem(name: string): string | null {
	if (!name) return 'Label name is required';
	if (name.length > MAX_FOLDER_NAME_LENGTH) return `Name must be ${MAX_FOLDER_NAME_LENGTH} characters or fewer`;
	if (name.includes('/')) return 'Label names cannot contain "/"';
	return null;
}

/**
 * Create a label as a child mailbox of "Labels", named with the real display
 * name (e.g. "Work Stuff"). The container is created on demand. Over IMAP this
 * surfaces as `Labels/Work Stuff` — clean and grouped, no slug.
 */
export async function createLabelMailbox(
	client: JMAPClient,
	accountId: string,
	displayName: string
): Promise<CreateLabelResult> {
	const name = displayName.trim();
	const problem = labelNameProblem(name);
	if (problem) return { error: problem };

	let parentId: string;
	try {
		parentId = await ensureLabelsParent(client, accountId);
	} catch (err) {
		return { error: err instanceof Error ? err.message : 'Could not prepare Labels container' };
	}

	const response = await client.request([
		[
			'Mailbox/set',
			{
				accountId,
				create: { lbl1: { name, role: null, parentId } }
			},
			'0'
		]
	]);

	const result = response.methodResponses[0][1] as {
		created?: Record<string, { id: string }>;
		notCreated?: Record<string, { type: string; description?: string }>;
	};

	if (result.notCreated?.lbl1) {
		const err = result.notCreated.lbl1;
		return { error: err.description ?? err.type ?? 'Failed to create label' };
	}

	const id = result.created?.lbl1?.id;
	if (!id) return { error: 'Label created but no id returned' };
	return { id };
}

/** Rename a label by setting its mailbox name to the new display name. */
export async function renameLabelMailbox(
	client: JMAPClient,
	accountId: string,
	id: string,
	newDisplayName: string
): Promise<MutateLabelResult> {
	const name = newDisplayName.trim();
	const problem = labelNameProblem(name);
	if (problem) return { success: false, error: problem };
	return renameFolder(client, accountId, id, name);
}

/** Messages detached per round while a label is being deleted. */
const DETACH_PAGE = 200;
/** Rounds before giving up, so a server that keeps a message put can't loop us forever. */
const DETACH_MAX_ROUNDS = 500;

/**
 * Take every message out of a label. A message that is in nothing but the
 * label (it was "moved to" the label) goes into `fallback()`, Archive in
 * practice, since JMAP never lets a message have no mailbox at all. The
 * fallback is only looked up when such a message turns up.
 */
async function detachAll(
	client: JMAPClient,
	accountId: string,
	labelMailboxId: string,
	fallback: () => Promise<string>
): Promise<void> {
	let fallbackId: string | null = null;
	let lastFirst: string | null = null;
	for (let round = 0; round < DETACH_MAX_ROUNDS; round++) {
		const query = await client.request([
			['Email/query', { accountId, filter: { inMailbox: labelMailboxId }, limit: DETACH_PAGE }, '0']
		]);
		const ids = (query.methodResponses[0][1] as { ids?: string[] }).ids ?? [];
		if (ids.length === 0) return;
		// The same page twice means the server kept them in: stop rather than spin.
		if (ids[0] === lastFirst) throw new Error('Could not take the messages out of the label');
		lastFirst = ids[0];

		const membership = await emailMailboxMembership(client, accountId, ids);
		const update: Record<string, Record<string, unknown>> = {};
		for (const emailId of ids) {
			const cur = membership.get(emailId);
			if (!cur) continue;
			// The same rule as taking the label off by hand (nextMailboxIds).
			// Only the label's own id matters here, so no mailbox list is needed.
			const op = (archiveId: string | null) => ({ removeLabel: labelMailboxId, archiveId });
			let next = nextMailboxIds(cur, op(fallbackId), []);
			if (next === null) {
				fallbackId = await fallback();
				// No Archive to put a label-only message in (the server refused
				// to make one): say so, rather than leave it behind unnoticed.
				if (!fallbackId) throw new Error('Could not make an Archive folder for the messages only in this label');
				next = nextMailboxIds(cur, op(fallbackId), []);
			}
			if (next && !sameMailboxIds(next, cur)) update[emailId] = { mailboxIds: next };
		}
		await sendEmailUpdates(client, accountId, update);
		if (ids.length < DETACH_PAGE) return;
	}
	throw new Error('Could not take the messages out of the label');
}

/**
 * Destroy a label mailbox, keeping its messages. RFC 8621's
 * `onDestroyRemoveEmails: false` does not detach them: it makes the server
 * refuse to destroy a mailbox that still has any (`mailboxHasEmail`), which
 * is how deleting a label that had ever been used always failed. So the
 * messages are taken out first ({@link detachAll}), then the empty mailbox
 * goes, still with `false` so nothing can ever be deleted by this call.
 */
export async function deleteLabelMailbox(
	client: JMAPClient,
	accountId: string,
	id: string,
	fallback: () => Promise<string>
): Promise<MutateLabelResult> {
	try {
		await detachAll(client, accountId, id, fallback);
	} catch (err) {
		return { success: false, error: err instanceof Error ? err.message : 'Could not empty the label' };
	}
	return deleteFolder(client, accountId, id);
}
