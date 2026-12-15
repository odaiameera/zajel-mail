<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import type { Email } from '$lib/jmap/types';
	import { LABELS_CONTEXT, type Label, type LabelsContext } from '$lib/types/labels';
	import { categoryOf, type InboxTabsState } from '$lib/types/categories';
	import { getContext, onDestroy } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { formatFullDate, formatListDate } from '$lib/utils/list-date';
	import { now } from '$lib/stores/now';
	import { formatSendTime } from '$lib/utils/send-later';
	import EmailRowActions from './EmailRowActions.svelte';
	import SenderAvatar from './SenderAvatar.svelte';
	import { page } from '$app/state';
	import { userState } from '$lib/stores/userState';
	import { participantLine, type ThreadSummary } from '$lib/threads';
	import { cleanPreview } from '$lib/utils/preview-clean';
	import { rowLabel } from '$lib/utils/row-label';

	const labelsContext = getContext<LabelsContext | undefined>(LABELS_CONTEXT);
	const allLabels: Label[] = $derived(labelsContext?.current ?? []);
	const getRemindedIds = getContext<() => Set<string>>('remindedIds');
	const listMailboxId = getContext<() => string>('listMailboxId');
	/** Whether the list is the Trash mailbox itself, where Trash deletes for good. */
	const getListIsTrash = getContext<(() => boolean) | undefined>('listIsTrash');
	/** emailId → ISO return time for mail parked in Remind Me Later. */
	const getReminderAt = getContext<(() => Map<string, string>) | undefined>('reminderAt');
	const getInboxTabs = getContext<(() => InboxTabsState | null) | undefined>('inboxTabs');
	const getShowRecipients = getContext<(() => boolean) | undefined>('showRecipients');
	/**
	 * Appearance as it is being tried out in Settings, before Save (the
	 * preview there draws real rows); otherwise the saved choices.
	 */
	const getLookOverride = getContext<(() => { avatars?: boolean; externalLogos?: boolean } | undefined) | undefined>('lookOverride');
	const showAvatar = $derived(getLookOverride?.()?.avatars ?? page.data.appearance?.avatars ?? true);
	const allowLogo = $derived(getLookOverride?.()?.externalLogos ?? page.data.appearance?.externalLogos ?? true);
	const getScheduledSends = getContext<
		(() => Map<string, { sendAt: string; status: string; error: string | null }>) | undefined
	>('scheduledSends');

	/** Ties the row to its preview, which is its description rather than part of its name. */
	const uid = $props.id();

	let { email, selected = false, onSelect, onClick, onDragStart, active = false }: {
		email: Email;
		selected?: boolean;
		onSelect?: (id: string, checked: boolean) => void;
		onClick?: (email: Email) => void;
		onDragStart?: (email: Email, e: DragEvent) => void;
		active?: boolean;
	} = $props();

	// The row's conversation, when the list is of conversations (see
	// docs/conversations-plan.md). The row is still built on one message, the
	// newest in this list; the summary adds who else wrote, how many messages,
	// and what is unread among them.
	const getThreads = getContext<(() => Record<string, ThreadSummary> | null) | undefined>('threads');
	const thread = $derived(getThreads?.()?.[email.threadId] ?? null);
	const messageCount = $derived(thread?.ids.length ?? 1);
	const myAddresses = $derived([
		...$userState.identities.map((i) => i.email),
		...(page.data.userEmail ? [page.data.userEmail as string] : [])
	]);

	const wasReminded = $derived(getRemindedIds?.().has(email.id) ?? false);
	const reminderAt = $derived(getReminderAt?.().get(email.id) ?? null);
	const scheduledSend = $derived(getScheduledSends?.().get(email.id) ?? null);
	const isUnread = $derived(thread ? thread.unreadIds.length > 0 : !('$seen' in email.keywords));
	const sourceMailboxId = $derived(
		listMailboxId?.() || Object.keys(email.mailboxIds)[0] || ''
	);

	const listIsTrash = $derived(getListIsTrash?.() ?? false);
	// Opened from the Trash list, the message's own page knows it was (see EmailDetail).
	const openHref = $derived(listIsTrash ? `/email/${email.id}?from=trash` : `/email/${email.id}`);

	const isRead = $derived(!isUnread);
	// Which tab this row is in, when the list is a tabbed Inbox.
	const category = $derived(getInboxTabs?.() ? categoryOf(email.keywords) : null);
	const showRecipients = $derived(getShowRecipients?.() ?? false);
	const recipients = $derived([...(email.to ?? []), ...(email.cc ?? [])]);
	// The person the row is about: the sender, or in Sent/Drafts the first
	// recipient. Drives the avatar and the bold name.
	const person = $derived(showRecipients ? recipients[0] : email.from?.[0]);
	const personName = $derived(person?.name || person?.email || '');

	// "To: Dana Wade, Sam, Lee" — first recipient in full, the rest by first
	// name so a long list still fits the row.
	function recipientLine(): string {
		if (recipients.length === 0) return '(no recipients)';
		const rest = recipients.slice(1).map((a) => (a.name || a.email).split(/[\s@]/)[0]);
		return 'To: ' + [personName, ...rest].join(', ');
	}

	const senderName = $derived(showRecipients ? recipientLine() : personName || 'Unknown');
	const senderEmail = $derived(person?.email ?? '');
	// The server's own plain-text preview, tidied for the row only (padding,
	// leaked CSS, a repeated subject): the message itself is never changed.
	const preview = $derived(
		!email.preview || /^[A-Z_]+$/.test(email.preview.trim()) ? '' : cleanPreview(email.preview, email.subject)
	);
	const isFlagged = $derived(thread ? thread.flaggedIds.length > 0 : '$flagged' in email.keywords);
	// A conversation wears every label any of its messages has.
	const appliedLabels = $derived(
		allLabels.filter((l) => (thread?.mailboxIds ?? email.mailboxIds)[l.id] === true)
	);
	// Who wrote in the conversation, when more than one person did: "Dana,
	// me, Sam", each bold while they have something unread. Not in Sent,
	// where the row names who it went to.
	const writers = $derived(
		thread && !showRecipients && thread.participants.length > 1 ? participantLine(thread.participants, myAddresses) : null
	);
	const hasAttachment = $derived(thread?.hasAttachment ?? email.hasAttachment);

	// The row's date slot, as drawn: when it will be sent, that it wasn't, or when it arrived.
	const whenText = $derived(
		scheduledSend?.status === 'failed'
			? 'Not sent'
			: scheduledSend
				? formatSendTime(new Date(scheduledSend.sendAt))
				: formatListDate(email.receivedAt, $now)
	);
	// The row link's name for a screen reader (see rowLabel): state, who,
	// what, when. Without it the name was everything inside the link run
	// together, the buttons' names and the whole preview included, and
	// nothing in it said a row was unread.
	const label = $derived(
		rowLabel({
			unread: isUnread,
			who: writers ? writers.map((w) => w.text).join(', ') : senderName,
			subject: email.subject ?? '',
			when: whenText,
			messageCount,
			hasDraft: thread?.hasDraft,
			hasAttachment,
			starred: isFlagged,
			returns: reminderAt ? formatReturnTime(reminderAt) : null,
			labels: appliedLabels.map((l) => l.name)
		})
	);
	// The whole sender for the pointer: the name can be cut short, or run
	// under the row's buttons while they show.
	const fullAddress = (a: { name?: string | null; email: string }) => (a.name ? `${a.name} <${a.email}>` : a.email);
	const senderTitle = $derived(
		showRecipients
			? recipients.map(fullAddress).join(', ')
			: writers && thread
				? thread.participants.map(fullAddress).join(', ')
				: person
					? fullAddress(person)
					: ''
	);

	function textColorForBg(hex: string): string {
		const r = parseInt(hex.slice(1, 3), 16);
		const g = parseInt(hex.slice(3, 5), 16);
		const b = parseInt(hex.slice(5, 7), 16);
		// Relative luminance (sRGB)
		const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
		return luminance > 0.55 ? '#000000' : '#ffffff';
	}

	// Double-click marks the row read without opening it (quick triage). To
	// tell a single click from the first click of a double-click we defer the
	// open by one double-click window; a dblclick cancels that timer.
	const DBLCLICK_MS = 220;
	let openTimer: ReturnType<typeof setTimeout> | null = null;
	onDestroy(() => { if (openTimer) clearTimeout(openTimer); });

	function openRow() {
		if (onClick) onClick(email);
		else goto(openHref);
	}

	function handleRowClick(e: MouseEvent) {
		// Leave modifier / non-left clicks to the browser (open in new tab etc.).
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
		e.preventDefault();
		if (e.detail > 1) return; // second click of a double-click — handled below
		if (openTimer) clearTimeout(openTimer);
		openTimer = setTimeout(() => {
			openTimer = null;
			openRow();
		}, DBLCLICK_MS);
	}

	function handleRowDblClick(e: MouseEvent) {
		e.preventDefault();
		e.stopPropagation();
		if (openTimer) {
			clearTimeout(openTimer);
			openTimer = null;
		}
		void markRead();
	}

	async function markRead() {
		if (!isUnread) return;
		try {
			if (thread && thread.ids.length > 1) {
				await fetch('/api/email/bulk', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ ids: thread.unreadIds, action: 'markRead' })
				});
			} else {
				await fetch(`/api/email/${email.id}`, {
					method: 'PATCH',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ action: 'markRead', sourceMailboxId })
				});
			}
			await invalidateAll();
		} catch {
			// Best effort — a failed mark-read shouldn't disrupt the list.
		}
	}

	function formatReturnTime(iso: string): string {
		const d = new Date(iso);
		const today = new Date();
		const sameDay = d.toDateString() === today.toDateString();
		const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
		if (sameDay) return `today ${time}`;
		return `${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} ${time}`;
	}

</script>

<!-- Not loaded on hover, as other links are: running the pointer down the
     list loaded each message's whole conversation (up to eight messages at
     once, a row at a time) against a server that takes four requests at
     once. With the reading pane the click fetches it itself; without, it
     starts loading as the button goes down. -->
<!-- Each state has one signal of its own (review §3): the open message
     takes the selected ground, unread takes the dot and the subject's
     weight, keyboard focus takes the ring, and the pointer's hover tint only
     shows on rows that have no ground of their own, so it never hides the
     other three. The grounds, the divider and the density's padding are in
     layout.css (.email-row), so the hover toolbar can share the row's
     colour. -->
<a
	href={openHref}
	data-sveltekit-preload-data={onClick ? 'off' : 'tap'}
	onclick={handleRowClick}
	ondblclick={handleRowDblClick}
	draggable="true"
	ondragstart={(e) => onDragStart?.(email, e)}
	data-active={active || undefined}
	data-selected={selected || undefined}
	aria-label={label}
	aria-describedby={preview ? `${uid}-preview` : undefined}
	class="email-row group relative flex items-center gap-3 px-4 transition-colors cursor-pointer no-underline"
>
	<!-- The unread dot sits in the row's leading padding, outside the text
	     column, so reading a message changes nothing else in the row: the
	     name, subject and preview stay exactly where they were. -->
	<!-- For the eye only: the row's name says Unread (see `label`). -->
	{#if !isRead}
		<span class="absolute start-[5px] top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-unread" title="Unread" aria-hidden="true"></span>
	{/if}
	<!-- Leading slot: sender avatar by default, swapping to a selection
	     checkbox on row hover (or whenever the row is selected, so the
	     selection stays visible after the pointer leaves). -->
	<div class="relative {showAvatar ? 'w-8' : 'w-5'} h-8 shrink-0">
		<!-- Avatar layer. Also hides on keyboard focus-within so the checkbox
		     can take its place for keyboard users, not just on pointer hover. -->
		<div
			class="absolute inset-0 flex items-center justify-center transition-opacity
				{selected ? 'opacity-0 pointer-events-none' : 'group-hover:opacity-0 group-hover:pointer-events-none group-focus-within:opacity-0 group-focus-within:pointer-events-none'}"
		>
			{#if showAvatar}
				<SenderAvatar email={senderEmail} name={personName || '?'} size={32} {allowLogo} />
			{/if}
		</div>
		<!-- Checkbox layer (on top so it catches the click when visible).
		     Revealed on hover OR keyboard focus so it's never an invisible
		     focus stop. -->
		<div
			class="absolute inset-0 flex items-center justify-center transition-opacity
				{selected ? 'opacity-100' : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto'}"
		>
			<div
				class="w-5 h-5 rounded-md border-2 flex items-center justify-center cursor-pointer transition-colors bg-surface outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 focus-visible:ring-offset-surface
					{selected ? 'bg-accent border-accent' : 'border-text-tertiary hover:border-text-secondary'}"
				onclick={(e) => { e.preventDefault(); e.stopPropagation(); onSelect?.(email.id, !selected); }}
				onkeydown={(e) => { if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); onSelect?.(email.id, !selected); } }}
				role="checkbox"
				aria-checked={selected}
				aria-label="Select email from {senderName}"
				tabindex={0}
			>
				{#if selected}
					<Icon name="check" size={14} />
				{/if}
			</div>
		</div>
	</div>

	<div class="flex-1 min-w-0">
		<!-- `relative` anchors the hover actions to this line; the date goes
		     invisible (not hidden) under them so the name never reflows.
		     The name comes first: the line wraps and only its first row shows,
		     so when the name and the date don't both fit, the date drops out
		     of sight whole (never "12:0…") and the name keeps the room. The name
		     only truncates when it's wider than the line by itself. -->
		<div class="relative">
			<div class="flex flex-wrap items-baseline justify-between gap-x-2 h-5 overflow-hidden">
				<span class="min-w-0 max-w-full flex items-center gap-2 type-sender leading-5 {isRead ? 'text-text-secondary' : 'text-text'}">
					{#if writers}
						<!-- Each name by itself, so only those with something unread are brighter. -->
						<span class="truncate" title={senderTitle || undefined}>
							{#each writers as writer, i}{#if i > 0}<span class="mr-1 text-text-tertiary">,</span>{/if}<span class={writer.unread ? 'text-text' : 'text-text-secondary'}>{writer.text}</span>{/each}
						</span>
					{:else}
						<!-- dir="auto": an Arabic name truncates at its own end, not its start. -->
						<span class="truncate" dir="auto" title={senderTitle || undefined}>{senderName}</span>
					{/if}
					{#if messageCount > 1}
						<span class="shrink-0 text-xs font-normal tabular-nums text-text-tertiary" title="{messageCount} messages" aria-label="{messageCount} messages">{messageCount}</span>
					{/if}
					{#if thread?.hasDraft}
						<span class="shrink-0 text-xs font-medium text-danger">Draft</span>
					{/if}
				</span>
				{#if scheduledSend?.status === 'failed'}
					<span class="text-xs leading-5 text-danger whitespace-nowrap group-hover:invisible" title={scheduledSend.error ?? undefined}>Not sent</span>
				{:else if scheduledSend}
					<span class="text-xs leading-5 text-accent-fg whitespace-nowrap group-hover:invisible" title={new Date(scheduledSend.sendAt).toLocaleString()}>
						{formatSendTime(new Date(scheduledSend.sendAt))}
					</span>
				{:else}
					<time
						datetime={new Date(email.receivedAt).toISOString()}
						class="type-timestamp leading-5 text-text-tertiary whitespace-nowrap group-hover:invisible"
						title={formatFullDate(email.receivedAt)}
					>
						{formatListDate(email.receivedAt, $now)}
					</time>
				{/if}
			</div>
			<EmailRowActions emailId={email.id} {isUnread} {isFlagged} mailboxIds={thread?.mailboxIds ?? email.mailboxIds} {sourceMailboxId} hasReminder={!!reminderAt} {category} trashIsPermanent={listIsTrash} {thread} />
		</div>
		<div class="email-subject truncate leading-5 text-text {isRead ? 'type-subject' : 'type-subject-unread'} flex items-center gap-1.5">
			{#if wasReminded}
				<span class="inline-flex items-center text-accent-fg shrink-0" title="Returned from Tasks">
					<Icon name="remind-later" size={14} />
				</span>
			{/if}
			<span class="truncate" dir="auto">{email.subject || '(no subject)'}</span>
			{#if reminderAt}
				<span
					class="inline-flex items-center gap-1 shrink-0 rounded-full bg-accent/15 text-accent-fg text-3xs font-medium px-1.5 py-0.5"
					title="Snoozed — returns to the inbox automatically"
				>
					<Icon name="remind-later" size={12} />
					Returns {formatReturnTime(reminderAt)}
				</span>
			{/if}
			{#if hasAttachment}
				<Icon name="attachment" size={12} class="text-text-tertiary" aria-label="Has attachment" />
			{/if}
			{#if isFlagged}
				<span data-starred class="inline-flex shrink-0 text-warning"><Icon name="star" size={12} fill="currentColor" aria-label="Starred" /></span>
			{/if}
		</div>
		{#if appliedLabels.length > 0}
			<div class="email-chips flex items-center gap-1 mt-0.5">
				{#each appliedLabels.slice(0, 2) as label}
					<span class="rounded-sm px-1.5 py-0.5 text-2xs font-medium leading-none"
						style="background-color: {label.color}; color: {textColorForBg(label.color)}">{label.name}</span>
				{/each}
				{#if appliedLabels.length > 2}
					<span class="text-3xs text-text-tertiary font-medium">+{appliedLabels.length - 2}</span>
				{/if}
			</div>
		{/if}
		<!-- text-left keeps a short Arabic preview in line with the rest; a
		     long one fills the line either way and truncates at its own end. -->
		<div id="{uid}-preview" class="email-preview truncate type-preview leading-4 text-left text-text-tertiary" dir="auto">
			{preview}
		</div>
	</div>
</a>
