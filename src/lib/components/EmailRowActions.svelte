<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { invalidateAll } from '$app/navigation';
	import { showToast } from '$lib/stores/toast';
	import { doneText, offerUndo, undoOrigin, type UndoableAction } from '$lib/undo/mail-undo';
	import RemindMeLaterPicker from './RemindMeLaterPicker.svelte';
	import CategoryPicker from './CategoryPicker.svelte';
	import MailboxPicker from './MailboxPicker.svelte';
	import ActionMenu, { type ActionMenuItem } from './ActionMenu.svelte';
	import { moveToCategory } from '$lib/categories/api';
	import type { InboxCategory } from '$lib/types/categories';
	import { actionIds, type ThreadSummary } from '$lib/threads';
	import { getContext } from 'svelte';
	import { page } from '$app/state';
	import type { Mailbox } from '$lib/jmap/types';
	import { LABELS_CONTEXT, type LabelsContext } from '$lib/types/labels';

	let {
		emailId,
		isUnread,
		isFlagged = false,
		mailboxIds = {},
		sourceMailboxId,
		hasReminder = false,
		category = null,
		trashIsPermanent = false,
		thread = null
	}: {
		emailId: string;
		isUnread: boolean;
		/** Starred: the row's message, or any message of its conversation. */
		isFlagged?: boolean;
		/** Where the row's message (or conversation) is filed, for the labels it already has. */
		mailboxIds?: Record<string, boolean>;
		/** The folder the row is shown in, as a hint for where a snoozed message comes back to. */
		sourceMailboxId: string;
		/**
		 * The row is in the Trash list itself: Trash there deletes for good.
		 * Never from a label, Search, Starred or any other list.
		 */
		trashIsPermanent?: boolean;
		/** Email is parked in Remind Me Later — offer Unsnooze instead of the picker. */
		hasReminder?: boolean;
		/** The row's Inbox tab; null when the list isn't a tabbed Inbox. */
		category?: InboxCategory | null;
		/**
		 * The row's conversation, when the list is of conversations. Each
		 * button then acts on the messages it reaches (see actionIds), not on
		 * the one message the row is built on.
		 */
		thread?: ThreadSummary | null;
	} = $props();

	/** The messages an action reaches: the conversation's, or just this one. */
	function idsFor(action: string): string[] {
		return thread && thread.ids.length > 1 ? actionIds(thread, action) : [emailId];
	}

	let loading = $state<string>('');
	let pickerOpen = $state(false);
	let categoryPickerOpen = $state(false);
	let moreOpen = $state(false);
	let movePickerOpen = $state(false);
	let moreEl = $state<HTMLButtonElement | undefined>(undefined);

	const labelsContext = getContext<LabelsContext | undefined>(LABELS_CONTEXT);
	/** The list's own mailbox; empty for Starred, Search and other lists of no one folder. */
	const listMailboxId = getContext<(() => string) | undefined>('listMailboxId');
	/**
	 * A narrow list: Archive, Delete and More stay on the row, and More
	 * holds Star, Remind me later and Mark as read too, so the buttons leave
	 * most of the sender's line alone. Set by the list (EmailList).
	 */
	const getCompact = getContext<(() => boolean) | undefined>('compactRowActions');
	const compact = $derived(getCompact?.() ?? false);
	const mailboxes = $derived<Mailbox[]>(page.data.mailboxes ?? []);
	const labels = $derived(labelsContext?.current ?? []);
	const appliedLabelIds = $derived(labels.filter((l) => mailboxIds[l.id] === true).map((l) => l.id));

	/**
	 * The overflow: what the row can do beyond the direct buttons. Only
	 * actions this list supports are offered (Move to tab only in a tabbed
	 * Inbox); each opens the same picker the reader uses.
	 */
	const moreItems = $derived<ActionMenuItem[]>([
		...(compact
			? [
					{
						label: isFlagged ? 'Unstar' : 'Star',
						icon: 'star' as const,
						onSelect: () => void act(isFlagged ? 'unflag' : 'flag')
					},
					hasReminder
						? { label: 'Unsnooze', icon: 'unsnooze' as const, onSelect: () => void unsnooze() }
						: { label: 'Remind me later', icon: 'remind-later' as const, onSelect: () => (pickerOpen = true) },
					{
						label: isUnread ? 'Mark as read' : 'Mark as unread',
						icon: isUnread ? ('mark-read' as const) : ('mark-unread' as const),
						onSelect: () => void act(isUnread ? 'markRead' : 'markUnread')
					}
				]
			: []),
		{ label: 'Move to…', icon: 'move-to-folder', onSelect: () => (movePickerOpen = true) },
		...(category ? [{ label: 'Move to tab…', icon: 'move-to-tab' as const, onSelect: () => (categoryPickerOpen = true) }] : [])
	]);

	async function moveTo(targetMailboxId: string) {
		movePickerOpen = false;
		await act('moveTo', { targetMailboxId });
	}

	async function addLabel(labelId: string) {
		movePickerOpen = false;
		if (loading) return;
		loading = 'label';
		try {
			for (const id of idsFor('label')) {
				const res = await fetch(`/api/email/${id}/label`, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ labelId, action: 'apply' })
				});
				if (!res.ok) {
					showToast({ message: await errorText(res, 'Could not add the label') });
					break;
				}
			}
			await invalidateAll();
		} catch {
			showToast({ message: 'Network error' });
		} finally {
			loading = '';
		}
	}

	async function pickCategory(next: InboxCategory) {
		categoryPickerOpen = false;
		if (loading || !category) return;
		loading = 'setCategory';
		try {
			await moveToCategory(idsFor('setCategory'), next, category);
		} finally {
			loading = '';
		}
	}

	async function act(action: string, params: Record<string, unknown> = {}) {
		if (loading) return;
		loading = action;
		try {
			const ids = idsFor(action);
			const extra = { ...params, ...(action === 'trash' && trashIsPermanent ? { permanent: true } : {}) };
			// One message goes to its own address; a conversation's go together.
			const res =
				ids.length === 1 && ids[0] === emailId
					? await fetch(`/api/email/${emailId}`, {
							method: 'PATCH',
							headers: { 'content-type': 'application/json' },
							body: JSON.stringify({ action, ...extra })
						})
					: await fetch('/api/email/bulk', {
							method: 'POST',
							headers: { 'content-type': 'application/json' },
							body: JSON.stringify({ ids, action, ...extra })
						});
			if (!res.ok) {
				const data = await res.json().catch(() => ({}));
				showToast({ message: data.error ?? 'That didn’t work. Try again.' });
			} else {
				// Archive, Trash and Move say so, with Undo, where the folder
				// they came from is known for certain.
				const data = (await res.json().catch(() => ({}))) as { failed?: unknown };
				const failed = Array.isArray(data.failed) ? (data.failed as string[]) : [];
				const done = ids.filter((id) => !failed.includes(id));
				// Undo puts every message back in the list's folder, so each must
				// have been there. A conversation's own replies in Sent, its drafts
				// or what was filed elsewhere were not: then no Undo is offered.
				const listId = listMailboxId?.() || '';
				const conversation = thread && thread.ids.length > 1 ? thread : null;
				const filedIn = conversation
					? done.map((id) => (listId && conversation.idsHere.includes(id) ? { [listId]: true } : {}))
					: done.map(() => mailboxIds);
				const origin = undoOrigin({
					action,
					permanent: extra.permanent === true,
					targetMailboxId: params.targetMailboxId as string | undefined,
					sourceMailboxId: listId || null,
					mailboxes,
					filedIn
				});
				if (origin && done.length > 0) {
					const plan = { ids: done, action: action as UndoableAction, origin };
					offerUndo(plan, {
						message: doneText(plan, mailboxes.find((m) => m.id === params.targetMailboxId)?.name),
						originName: mailboxes.find((m) => m.id === origin)?.name ?? 'the folder',
						refresh: invalidateAll
					});
				}
			}
			await invalidateAll();
		} catch {
			showToast({ message: 'Network error' });
		} finally {
			loading = '';
		}
	}

	async function unsnooze() {
		if (loading) return;
		loading = 'unsnooze';
		try {
			// Every snoozed message of the conversation comes back together. One
			// that wasn't snoozed has no reminder to cancel, which is no error.
			const results = await Promise.all(
				idsFor('snooze').map((id) => fetch(`/api/reminders/${id}`, { method: 'DELETE' }).then((res) => ({ id, res })))
			);
			const own = results.find((r) => r.id === emailId) ?? results[0];
			if (own && !own.res.ok) showToast({ message: await errorText(own.res, 'Could not cancel the reminder') });
			await invalidateAll();
		} catch {
			showToast({ message: 'Network error' });
		} finally {
			loading = '';
		}
	}

	async function scheduleReminder(remindAt: string) {
		pickerOpen = false;
		if (loading) return;
		loading = 'rml';
		try {
			// A conversation is snoozed whole: every message of it in this list.
			for (const id of idsFor('snooze')) {
				const res = await fetch('/api/reminders', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ emailId: id, remindAt, sourceMailboxId })
				});
				if (!res.ok) {
					showToast({ message: await errorText(res, 'Could not set the reminder') });
					break;
				}
			}
			await invalidateAll();
		} catch {
			showToast({ message: 'Network error' });
		} finally {
			loading = '';
		}
	}

	async function errorText(res: Response, fallback: string): Promise<string> {
		const data = (await res.json().catch(() => null)) as { error?: string } | null;
		return data?.error ?? fallback;
	}

	/**
	 * Block the wrapping <a href="/email/id"> from grabbing the click.
	 * The anchor's default navigation happens on the click event, so we
	 * cancel at both mousedown (in case the browser reacts earlier) and
	 * click, and stop propagation so the anchor's own onclick never runs.
	 */
	function stop(e: Event) {
		e.preventDefault();
		e.stopPropagation();
	}
</script>

<!-- Sits on the row's first line in the timestamp's slot (the row hides the
     time on hover), on the row's own background (--row-bg: hover, open or
     checked, see layout.css) so it reads as part of the row rather than a
     card floating across two lines of text, and never changes the row's
     colour. The fade on its left lets a long sender name run under it
     instead of being cut off. It covers the timestamp's slot only, so the
     subject and preview never move. -->
<div
	class="email-row-actions absolute right-0 top-1/2 -translate-y-1/2 flex items-center gap-0.5 opacity-0 transition-opacity bg-(--row-bg) rounded-md z-10"
	onmousedown={stop}
	role="presentation"
>
	<span aria-hidden="true" class="absolute right-full inset-y-0 w-6 bg-linear-to-l from-(--row-bg) to-transparent pointer-events-none"></span>
	<button
		type="button"
		onmousedown={stop}
		onclick={(e) => { stop(e); act('archive'); }}
		disabled={!!loading}
		title="Archive"
		aria-label="Archive"
		class="p-1 rounded-md hover:bg-text/10 text-text-secondary hover:text-text transition-colors cursor-pointer disabled:opacity-50"
	>
		<Icon name="archive" size={16} />
	</button>

	{#if !compact}
		<button
			type="button"
			onmousedown={stop}
			onclick={(e) => { stop(e); act(isFlagged ? 'unflag' : 'flag'); }}
			disabled={!!loading}
			title={isFlagged ? 'Unstar' : 'Star'}
			aria-label={isFlagged ? 'Unstar' : 'Star'}
			aria-pressed={isFlagged}
			class="p-1 rounded-md hover:bg-text/10 transition-colors cursor-pointer disabled:opacity-50 {isFlagged ? 'text-warning' : 'text-text-secondary hover:text-warning'}"
		>
			<Icon name="star" size={16} fill={isFlagged ? 'currentColor' : 'none'} />
		</button>

		{#if hasReminder}
			<button
				type="button"
				onmousedown={stop}
				onclick={(e) => { stop(e); unsnooze(); }}
				disabled={!!loading}
				title="Unsnooze — return to inbox now"
				aria-label="Unsnooze"
				class="p-1 rounded-md hover:bg-text/10 text-accent-fg hover:text-text transition-colors cursor-pointer disabled:opacity-50"
			>
				<Icon name="unsnooze" size={16} />
			</button>
		{:else}
			<div class="relative">
				<button
					type="button"
					onmousedown={stop}
					onclick={(e) => { stop(e); pickerOpen = !pickerOpen; }}
					disabled={!!loading}
					title="Remind me later"
					aria-label="Remind me later"
					class="p-1 rounded-md hover:bg-text/10 transition-colors cursor-pointer disabled:opacity-50 {pickerOpen ? 'text-accent-fg bg-accent/10' : 'text-text-secondary hover:text-text'}"
				>
					<Icon name="remind-later" size={16} />
				</button>
				{#if pickerOpen}
					<div onclick={stop} onmousedown={stop} onkeydown={(e) => e.stopPropagation()} role="presentation">
						<RemindMeLaterPicker
							onPick={scheduleReminder}
							onClose={() => (pickerOpen = false)}
						/>
					</div>
				{/if}
			</div>
		{/if}

		<button
			type="button"
			onmousedown={stop}
			onclick={(e) => { stop(e); act(isUnread ? 'markRead' : 'markUnread'); }}
			disabled={!!loading}
			title={isUnread ? 'Mark as read' : 'Mark as unread'}
			aria-label={isUnread ? 'Mark as read' : 'Mark as unread'}
			class="p-1 rounded-md hover:bg-text/10 text-text-secondary hover:text-text transition-colors cursor-pointer disabled:opacity-50"
		>
			{#if isUnread}
				<Icon name="mark-read" size={16} />
			{:else}
				<Icon name="mark-unread" size={16} />
			{/if}
		</button>
	{/if}

	<button
		type="button"
		onmousedown={stop}
		onclick={(e) => { stop(e); act('trash'); }}
		disabled={!!loading}
		title="Delete"
		aria-label="Delete"
		class="p-1 rounded-md hover:bg-text/10 text-text-secondary hover:text-danger transition-colors cursor-pointer disabled:opacity-50"
	>
		<Icon name="delete" size={16} />
	</button>

	<button
		bind:this={moreEl}
		type="button"
		onmousedown={stop}
		onclick={(e) => { stop(e); moreOpen = !moreOpen; }}
		disabled={!!loading}
		title="More actions"
		aria-label="More actions"
		aria-haspopup="menu"
		aria-expanded={moreOpen || movePickerOpen || categoryPickerOpen || (compact && pickerOpen)}
		class="p-1 rounded-md hover:bg-text/10 transition-colors cursor-pointer disabled:opacity-50 {moreOpen ? 'text-text bg-text/10' : 'text-text-secondary hover:text-text'}"
	>
		<Icon name="more" size={16} />
	</button>
	{#if compact && pickerOpen}
		<!-- Remind me later, chosen from More: under the buttons, as it is under its own button on a wide list. -->
		<div onclick={stop} onmousedown={stop} onkeydown={(e) => e.stopPropagation()} role="presentation">
			<RemindMeLaterPicker onPick={scheduleReminder} onClose={() => (pickerOpen = false)} />
		</div>
	{/if}
	<!-- The menus and pickers are rendered on <body>, so their clicks never reach the row link. -->
	{#if moreOpen}
		<ActionMenu label="More actions" items={moreItems} anchor={moreEl ?? null} onClose={() => (moreOpen = false)} />
	{/if}
	{#if movePickerOpen}
		<MailboxPicker
			{mailboxes}
			{labels}
			excludeIds={[sourceMailboxId]}
			{appliedLabelIds}
			anchor={moreEl ?? null}
			align="right"
			onMove={moveTo}
			onAddLabel={addLabel}
			onClose={() => (movePickerOpen = false)}
		/>
	{/if}
	{#if categoryPickerOpen && category}
		<CategoryPicker
			current={category}
			anchor={moreEl ?? null}
			onPick={pickCategory}
			onClose={() => (categoryPickerOpen = false)}
		/>
	{/if}
</div>

<style>
	/* Hidden toolbar must not swallow clicks meant for row content under it. */
	.email-row-actions {
		pointer-events: none;
	}
	:global(.email-row:hover) .email-row-actions,
	.email-row-actions:focus-within,
	.email-row-actions:has([aria-expanded='true']) {
		opacity: 1;
		pointer-events: auto;
	}
</style>
