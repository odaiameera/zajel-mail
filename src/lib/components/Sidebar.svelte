<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import MailboxIcon from '$lib/components/MailboxIcon.svelte';
	import CollapseBar from '$lib/components/CollapseBar.svelte';
	import { mailboxIconName } from '$lib/icons';
	import { slide } from 'svelte/transition';
	import { page } from '$app/state';
	import { invalidateAll } from '$app/navigation';
	import {
		createFolderExpandedStore,
		isExpandedDefault,
		SECTION_FOLDERS,
		SECTION_LABELS
	} from '$lib/stores/folderExpanded';
	import type { Mailbox } from '$lib/jmap/types';
	import type { Label } from '$lib/types/labels';
	import type { MailboxMetaMap } from '$lib/types/mailbox-meta';
	import { showToast } from '$lib/stores/toast';
	import { isScheduledMailbox } from '$lib/jmap/mailbox';
	import { canDropOn, mailboxKind } from '$lib/mailboxes';
	import {
		buildFolderTree,
		canDropMailbox,
		dropRequest,
		filterUserFolders,
		type DropWhere,
		type FolderTreeNode,
		type ReorderRequest
	} from '$lib/utils/folder-tree';
	import { zoneAt } from '$lib/actions/sortable';
	import { goto } from '$app/navigation';
	import CreateButton from '$lib/components/CreateButton.svelte';
	import ActionMenu, { type ActionMenuItem } from '$lib/components/ActionMenu.svelte';
	import CreateMailboxModal, { type EditingMailbox } from '$lib/components/modals/CreateMailboxModal.svelte';
	import { colorByHex } from '$lib/constants/colors';
	import { mailboxDeleteRulesNote, type Rule } from '$lib/types/rules';

	let {
		mailboxes,
		labels = [],
		folderExpanded = {},
		hideHeader = false,
		collapsed = false,
		onToggleCollapse
	}: {
		mailboxes: Mailbox[];
		labels?: Label[];
		folderExpanded?: Record<string, boolean>;
		hideHeader?: boolean;
		collapsed?: boolean;
		onToggleCollapse?: () => void;
	} = $props();

	const expanded = createFolderExpandedStore(folderExpanded);

	// Colour and icon of each folder, from the page (mailbox_meta). Labels
	// carry theirs in `labels`, built from the same table.
	const meta = $derived((page.data.mailboxMeta ?? {}) as MailboxMetaMap);

	// --- Mailbox classification ---

	const systemOrder: Record<string, number> = {
		inbox: 0,
		'remind-me-later': 1,
		drafts: 2,
		scheduled: 2.5,
		sent: 3,
		archive: 4,
		junk: 5,
		trash: 6
	};

	/**
	 * "Remind Me Later" and "Scheduled" are the app's own mailboxes, usually
	 * without a role in JMAP, so they are tagged here as pseudo-system folders
	 * that sort next to the Inbox and get their own icons.
	 */
	function pseudoRole(m: Mailbox): string | null {
		const kind = mailboxKind(m, mailboxes);
		if (kind === 'special') return isScheduledMailbox(m) ? 'scheduled' : 'remind-me-later';
		if (kind === 'system') return m.role;
		return null;
	}

	const systemFolders = $derived(
		mailboxes
			.filter((m) => pseudoRole(m) !== null && m.name !== 'Sent Messages')
			.sort((a, b) => {
				const ao = systemOrder[pseudoRole(a) ?? ''] ?? 10;
				const bo = systemOrder[pseudoRole(b) ?? ''] ?? 10;
				if (ao !== bo) return ao - bo;
				return a.sortOrder - b.sortOrder;
			})
	);


	// The same tree Settings and the folder pickers show, in the order the
	// user gave it (sortOrder, then name).
	const userFolders = $derived(filterUserFolders(mailboxes));
	const userFolderTree = $derived(buildFolderTree(mailboxes));

	function isExpanded(id: string): boolean {
		return isExpandedDefault(id, $expanded);
	}

	// --- Routing helpers ---

	function getMailboxHref(m: { id: string; role?: string | null }): string {
		if (m.role === 'inbox') return '/inbox';
		return `/folder/${m.id}`;
	}

	function isMailboxActive(m: { id: string; role?: string | null }): boolean {
		// A message open full-page keeps its folder highlighted, so you can
		// still see where you are and where Back goes.
		if (page.url.pathname.startsWith('/email/') && page.data.email?.mailboxIds?.[m.id]) return true;
		if (m.role === 'inbox') return page.url.pathname.startsWith('/inbox');
		return page.url.pathname === `/folder/${m.id}`;
	}

	// Flagged is a virtual view (a keyword query, not a mailbox), so it gets
	// its own entry instead of riding the mailbox list.
	const flaggedActive = $derived(page.url.pathname.startsWith('/flagged'));

	function isLabelActive(label: Label): boolean {
		return page.url.pathname === `/folder/${label.id}`;
	}

	// Active-label lookup so we can show unread badges on labels. Each label
	// id *is* a mailbox id, so we join to the mailbox list.
	function getLabelUnread(id: string): number {
		const m = mailboxes.find((mb) => mb.id === id);
		return m?.unreadEmails ?? 0;
	}

	// --- Drag-to-move drop targets ---

	const EMAIL_DRAG_TYPE = 'application/x-email-ids';
	let dragOverId = $state<string | null>(null);

	/**
	 * Mail can be dropped on a folder it may be moved into, or on a label,
	 * which adds the label. Not on Drafts, Sent, Scheduled (only Send later
	 * puts mail there) or Remind Me Later (a drop there set no reminder).
	 */

	function hasEmailPayload(e: DragEvent): boolean {
		return !!e.dataTransfer?.types?.includes(EMAIL_DRAG_TYPE);
	}

	function onRowDragOver(e: DragEvent) {
		if (!hasEmailPayload(e)) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
	}

	function onRowDragEnter(e: DragEvent, id: string) {
		if (!hasEmailPayload(e)) return;
		dragOverId = id;
	}

	function onRowDragLeave(e: DragEvent, id: string) {
		// Only clear if we're actually leaving this row — ignore transitions
		// between children of the row.
		const related = e.relatedTarget as Node | null;
		const current = e.currentTarget as Node;
		if (related && current.contains(related)) return;
		if (dragOverId === id) dragOverId = null;
	}

	async function onRowDrop(e: DragEvent, targetMailboxId: string) {
		if (!hasEmailPayload(e)) return;
		e.preventDefault();
		dragOverId = null;

		const raw = e.dataTransfer?.getData(EMAIL_DRAG_TYPE);
		if (!raw) return;
		let ids: unknown;
		try { ids = JSON.parse(raw); } catch { return; }
		if (!Array.isArray(ids) || ids.length === 0) return;

		// The server decides what a drop does: on a folder the messages move
		// there (out of every other folder, keeping their labels); on a label
		// they gain the label and stay where they are.
		const body = { ids, action: 'moveTo', targetMailboxId };

		await fetch('/api/email/bulk', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		});
		await invalidateAll();
	}

	// --- Rearranging folders and labels by dragging their rows ---
	//
	// A row dragged onto another row lands before it (top quarter), after it
	// (bottom quarter) or inside it (the middle; folders only). Labels move
	// among labels and folders among folders; the server renumbers the level
	// and keeps the order in every client that honours JMAP sortOrder. The
	// rows in Settings are dragged by the same rules (see folder-tree.ts).

	const MAILBOX_DRAG_TYPE = 'application/x-mailbox-id';
	/** The row being dragged; dataTransfer can't be read during dragover. */
	let mailboxDrag = $state<{ id: string; label: boolean } | null>(null);
	/** The row under the pointer and where relative to it the drop would land. */
	let mailboxDrop = $state<{ id: string; where: DropWhere } | null>(null);

	function hasMailboxPayload(e: DragEvent): boolean {
		return !!e.dataTransfer?.types?.includes(MAILBOX_DRAG_TYPE);
	}

	function onMailboxDragStart(e: DragEvent, id: string, label: boolean) {
		if (!e.dataTransfer) return;
		e.dataTransfer.setData(MAILBOX_DRAG_TYPE, JSON.stringify({ id, label }));
		e.dataTransfer.effectAllowed = 'move';
		mailboxDrag = { id, label };
	}

	function onMailboxDragEnd() {
		mailboxDrag = null;
		mailboxDrop = null;
	}

	/** Can what is being dragged land on this row at all? */
	function canPlace(targetId: string): boolean {
		return !!mailboxDrag && canDropMailbox(mailboxes, mailboxDrag.id, targetId);
	}

	function dropZone(e: DragEvent, allowInto: boolean): DropWhere {
		const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
		return zoneAt((e.clientY - rect.top) / Math.max(rect.height, 1), allowInto);
	}

	function rowDragOver(e: DragEvent, target: { id: string }, isLabel: boolean) {
		if (hasEmailPayload(e)) return onRowDragOver(e);
		if (!hasMailboxPayload(e) || !canPlace(target.id)) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
		mailboxDrop = { id: target.id, where: dropZone(e, !isLabel) };
	}

	function rowDragLeave(e: DragEvent, id: string) {
		onRowDragLeave(e, id);
		const related = e.relatedTarget as Node | null;
		if (related && (e.currentTarget as Node).contains(related)) return;
		if (mailboxDrop?.id === id) mailboxDrop = null;
	}

	async function rowDrop(e: DragEvent, target: { id: string }) {
		if (hasEmailPayload(e)) return onRowDrop(e, target.id);
		if (!hasMailboxPayload(e)) return;
		e.preventDefault();
		const drag = mailboxDrag;
		const drop = mailboxDrop;
		const allowed = canPlace(target.id);
		onMailboxDragEnd();
		if (!drag || !drop || drop.id !== target.id || !allowed) return;

		const request = dropRequest(mailboxes, drag.id, target.id, drop.where);
		if (!request) return;
		await reorder(request);
	}

	// The "Folders" heading takes a folder too: to the top level, last.
	function headerDragOver(e: DragEvent) {
		if (!hasMailboxPayload(e) || !mailboxDrag || mailboxDrag.label) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
		mailboxDrop = { id: SECTION_FOLDERS, where: 'into' };
	}

	async function headerDrop(e: DragEvent) {
		if (!hasMailboxPayload(e)) return;
		e.preventDefault();
		const drag = mailboxDrag;
		onMailboxDragEnd();
		if (!drag || drag.label) return;
		await reorder({ id: drag.id, parentId: null, beforeId: null });
	}

	async function reorder(request: ReorderRequest) {
		const res = await fetch('/api/folders', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'reorder', ...request })
		});
		const data = await res.json().catch(() => ({}));
		if (!res.ok || data?.success === false) {
			showToast({ message: data?.error ?? 'Could not move it' });
			return;
		}
		await invalidateAll();
	}

	/** The row's state classes: a drop about to land, or the usual active/hover look. */
	// --- Folder and label management from the sidebar (review §8) ---
	//
	// Every action goes to the flow Settings → Folders & labels already uses:
	// the same dialog for a name, colour and icon (and a new subfolder), the
	// same delete endpoint and confirmation, and the rules list for rules.
	// System folders (Inbox, Sent and the app's own) offer none of them.

	let dialog = $state<{ kind: 'folder' | 'label'; editing: EditingMailbox | null; parentId: string | null } | null>(null);
	let menuFor = $state<{ id: string; anchor: HTMLElement } | null>(null);

	function editMailbox(id: string) {
		const label = labels.find((l) => l.id === id);
		if (label) {
			dialog = {
				kind: 'label',
				editing: { id, name: label.name, color: colorByHex(label.color), icon: label.icon ?? null, parentId: null },
				parentId: null
			};
			return;
		}
		const folder = mailboxes.find((m) => m.id === id);
		if (!folder) return;
		const m = meta[id];
		dialog = {
			kind: 'folder',
			editing: { id, name: folder.name, color: m?.color ? colorByHex(m.color) : null, icon: m?.icon ?? null, parentId: folder.parentId },
			parentId: null
		};
	}

	async function deleteMailbox(id: string) {
		const label = labels.find((l) => l.id === id);
		const folder = mailboxes.find((m) => m.id === id);
		const name = label?.name ?? folder?.name ?? '';
		const noun = label ? 'label' : 'folder';
		// The rules that file into it are named, as Settings does.
		const rules = await fetch('/api/rules')
			.then((r) => (r.ok ? (r.json() as Promise<{ rules: Rule[] }>) : { rules: [] }))
			.then((d) => d.rules)
			.catch(() => [] as Rule[]);
		const note = mailboxDeleteRulesNote(rules, id);
		const what = label
			? 'Emails tagged with this label will not be deleted.'
			: 'Messages inside will not be deleted — move them first if you want to keep them somewhere else.';
		if (!confirm(`Delete "${name}"? ${what}${note ? ` ${note}` : ''}`)) return;
		const res = await fetch('/api/folders', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ action: 'delete', id })
		}).catch(() => null);
		if (!res?.ok) {
			const data = (await res?.json().catch(() => null)) as { error?: string } | null;
			showToast({ message: data?.error ?? `The ${noun} couldn’t be deleted. Try again.` });
			return;
		}
		if (page.url.pathname === `/folder/${id}`) await goto('/inbox');
		await invalidateAll();
	}

	function menuItems(id: string, isLabel: boolean): ActionMenuItem[] {
		return [
			{ label: 'Rename…', icon: 'edit', onSelect: () => editMailbox(id) },
			{ label: 'Colour and icon…', icon: 'colour', onSelect: () => editMailbox(id) },
			...(isLabel
				? []
				: [{ label: 'New subfolder…', icon: 'new-subfolder' as const, onSelect: () => (dialog = { kind: 'folder', editing: null, parentId: id }) }]),
			{ label: 'Manage rules', icon: 'rules', onSelect: () => void goto('/settings/folders-labels#rules') },
			{ label: 'Delete…', icon: 'delete', onSelect: () => void deleteMailbox(id) }
		];
	}

	function openMenu(e: MouseEvent, id: string) {
		e.preventDefault();
		e.stopPropagation();
		const anchor = e.currentTarget as HTMLElement;
		menuFor = menuFor?.id === id ? null : { id, anchor };
	}

	/**
	 * How far a nested folder steps in (review §8): 16px a level for the
	 * first three, then 4px a level, so a deep folder keeps room for its name.
	 */
	function nestInset(depth: number): number {
		return Math.min(depth, 3) + Math.min(Math.max(depth - 3, 0), 4) * 0.25;
	}

	/*
	 * The two states of a navigation row (review §3): idle rows are secondary
	 * text at 450, the selected row is accent text at 550 on the selected
	 * ground. Weight is part of the look, so a row's text never changes size.
	 */
	const ITEM_SELECTED = 'bg-sidebar-selected text-accent-fg type-sidebar-item-selected';
	const ITEM_IDLE = 'text-text-secondary type-sidebar-item hover:bg-surface-hover hover:text-text';

	function rowLook(id: string, active: boolean): string {
		if (dragOverId === id || (mailboxDrop?.id === id && mailboxDrop.where === 'into')) {
			return 'bg-accent/20 text-accent-fg ring-1 ring-accent/40';
		}
		const base = active ? ITEM_SELECTED : ITEM_IDLE;
		if (mailboxDrop?.id === id) return `${base} ${mailboxDrop.where === 'before' ? 'drop-before' : 'drop-after'}`;
		return base;
	}
</script>

<aside class="w-full h-full bg-sidebar flex flex-col overflow-hidden">
	{#if !hideHeader && !collapsed}
		<div class="px-4 py-3">
			<h1 class="font-wordmark text-lg font-bold text-text tracking-tight leading-none">zajel.</h1>
		</div>
	{/if}

	<!-- Create: a new message in one click, the rest from its chevron (review §5). -->
	<div class="shrink-0 {collapsed ? 'px-1 pt-1.5 pb-1 flex justify-center' : 'px-3 pt-1.5 pb-2'}">
		<CreateButton primary="message" {collapsed} />
	</div>

	{#if collapsed}
		<!-- Collapsed: flat icon list, tooltips only -->
		<nav class="flex-1 overflow-y-auto py-1 px-1.5 flex flex-col gap-0.5">
			{#each systemFolders as mailbox (mailbox.id)}
				<a
					href={getMailboxHref(mailbox)}
					title={mailbox.name}
					class="flex items-center justify-center py-2 rounded-lg transition-colors
						{isMailboxActive(mailbox) ? ITEM_SELECTED : ITEM_IDLE}"
				>
					<span class="w-4 h-4 shrink-0 flex items-center justify-center text-current"><Icon name={mailboxIconName(pseudoRole(mailbox))} /></span>
				</a>
				{#if pseudoRole(mailbox) === 'inbox'}
					<a
						href="/flagged"
						title="Starred"
						class="flex items-center justify-center py-2 rounded-lg transition-colors
							{flaggedActive ? ITEM_SELECTED : ITEM_IDLE}"
					>
						<span class="w-4 h-4 shrink-0 flex items-center justify-center text-current"><Icon name="star" /></span>
					</a>
				{/if}
			{/each}

			{#if userFolders.length > 0}
				<div class="h-px w-6 bg-border/30 mx-auto my-1"></div>
			{/if}
			{#each userFolders as mailbox (mailbox.id)}
				<a
					href={getMailboxHref(mailbox)}
					title={mailbox.name}
					class="flex items-center justify-center py-2 rounded-lg transition-colors
						{isMailboxActive(mailbox) ? ITEM_SELECTED : ITEM_IDLE}"
				>
					<span class="w-4 h-4 shrink-0 flex items-center justify-center text-current"><MailboxIcon node={meta[mailbox.id]?.iconNode} fallback="folder" color={meta[mailbox.id]?.color ?? null} /></span>
				</a>
			{/each}

			{#if labels.length > 0}
				<div class="h-px w-6 bg-border/30 mx-auto my-1"></div>
			{/if}
			{#each labels as label (label.id)}
				<a
					href={`/folder/${label.id}`}
					title={label.name}
					class="flex items-center justify-center py-2 rounded-lg transition-colors
						{isLabelActive(label) ? 'bg-sidebar-selected' : 'hover:bg-surface-hover'}"
				>
					<MailboxIcon node={label.iconNode} fallback="dot" color={label.color} />
				</a>
			{/each}
		</nav>
	{:else}
		<!-- Expanded: grouped, nested tree -->
		<nav class="flex-1 overflow-y-auto py-1 px-2">
			<!-- System folders -->
			{#each systemFolders as mailbox (mailbox.id)}
				{@const droppable = canDropOn(mailbox, mailboxes)}
				<a
					href={getMailboxHref(mailbox)}
					ondragover={droppable ? onRowDragOver : undefined}
					ondragenter={droppable ? (e) => onRowDragEnter(e, mailbox.id) : undefined}
					ondragleave={droppable ? (e) => onRowDragLeave(e, mailbox.id) : undefined}
					ondrop={droppable ? (e) => onRowDrop(e, mailbox.id) : undefined}
					class="flex items-center gap-2.5 px-3 py-2 rounded-lg leading-5 transition-colors
						{dragOverId === mailbox.id
							? 'bg-accent/20 text-accent-fg ring-1 ring-accent/40'
							: isMailboxActive(mailbox)
								? ITEM_SELECTED
								: ITEM_IDLE}"
				>
					<span class="w-4 h-4 shrink-0 flex items-center justify-center text-current"><Icon name={mailboxIconName(pseudoRole(mailbox))} /></span>
					<span class="flex-1 truncate">{mailbox.name}</span>
					{#if mailbox.unreadEmails > 0}
						<span class="text-xs font-medium bg-accent/15 text-accent-fg px-1.5 py-0.5 rounded-full">{mailbox.unreadEmails}</span>
					{/if}
				</a>
				{#if pseudoRole(mailbox) === 'inbox'}
					<a
						href="/flagged"
						class="flex items-center gap-2.5 px-3 py-2 rounded-lg leading-5 transition-colors
							{flaggedActive ? ITEM_SELECTED : ITEM_IDLE}"
					>
						<span class="w-4 h-4 shrink-0 flex items-center justify-center text-current"><Icon name="star" /></span>
						<span class="flex-1 truncate">Starred</span>
					</a>
				{/if}
			{/each}

			<!-- FOLDERS section -->
			<div class="mgmt-row mt-4 mb-1 pl-3 pr-1 flex items-center gap-1">
				<button
					onclick={() => expanded.toggle(SECTION_FOLDERS)}
					ondragover={headerDragOver}
					ondragleave={(e) => rowDragLeave(e, SECTION_FOLDERS)}
					ondrop={headerDrop}
					class="flex-1 min-w-0 flex items-center gap-1.5 py-1 rounded-md type-category-heading text-text-tertiary hover:text-text-secondary cursor-pointer
						{mailboxDrop?.id === SECTION_FOLDERS ? 'bg-accent/20 text-accent-fg ring-1 ring-accent/40' : ''}"
				>
					<span class="chevron {isExpanded(SECTION_FOLDERS) ? 'expanded' : ''}">
						<Icon name="expand" size={12} />
					</span>
					Folders
				</button>
				<button
					type="button"
					onclick={() => (dialog = { kind: 'folder', editing: null, parentId: null })}
					title="New folder"
					aria-label="New folder"
					class="reveal w-5 h-5 shrink-0 rounded-md grid place-items-center text-text-tertiary hover:text-text hover:bg-surface-hover cursor-pointer"
				>
					<Icon name="add" size={14} />
				</button>
			</div>

			{#if isExpanded(SECTION_FOLDERS)}
				<div transition:slide={{ duration: 150 }}>
					{#if userFolderTree.length === 0}
						<p class="text-2xs text-text-tertiary/70 px-3 py-2 italic">No folders yet</p>
					{:else}
						{@render folderTree(userFolderTree, 0)}
					{/if}
				</div>
			{/if}

			<!-- LABELS section -->
			<div class="mgmt-row mt-4 mb-1 pl-3 pr-1 flex items-center gap-1">
				<button
					onclick={() => expanded.toggle(SECTION_LABELS)}
					class="flex-1 min-w-0 flex items-center gap-1.5 py-1 type-category-heading text-text-tertiary hover:text-text-secondary cursor-pointer"
				>
					<span class="chevron {isExpanded(SECTION_LABELS) ? 'expanded' : ''}">
						<Icon name="expand" size={12} />
					</span>
					Labels
				</button>
				<button
					type="button"
					onclick={() => (dialog = { kind: 'label', editing: null, parentId: null })}
					title="New label"
					aria-label="New label"
					class="reveal w-5 h-5 shrink-0 rounded-md grid place-items-center text-text-tertiary hover:text-text hover:bg-surface-hover cursor-pointer"
				>
					<Icon name="add" size={14} />
				</button>
			</div>

			{#if isExpanded(SECTION_LABELS)}
				<div transition:slide={{ duration: 150 }}>
					{#if labels.length === 0}
						<p class="text-2xs text-text-tertiary/70 px-3 py-2 italic">No labels yet</p>
					{:else}
						{#each labels as label (label.id)}
							<!-- svelte-ignore a11y_no_static_element_interactions -->
							<div
								draggable="true"
								ondragstart={(e) => onMailboxDragStart(e, label.id, true)}
								ondragend={onMailboxDragEnd}
								ondragover={(e) => rowDragOver(e, label, true)}
								ondragenter={(e) => onRowDragEnter(e, label.id)}
								ondragleave={(e) => rowDragLeave(e, label.id)}
								ondrop={(e) => rowDrop(e, label)}
								class="mgmt-row flex items-center gap-1 pl-3 pr-1 py-1.5 rounded-lg leading-5 transition-colors {rowLook(label.id, isLabelActive(label))}"
							>
								<a href={`/folder/${label.id}`} class="flex-1 min-w-0 flex items-center gap-2.5 text-inherit no-underline">
									<MailboxIcon node={label.iconNode} fallback="dot" color={label.color} />
									<span class="flex-1 truncate text-left" dir="auto">{label.name}</span>
									{#if getLabelUnread(label.id) > 0}
										<span class="text-xs font-medium bg-accent/15 text-accent-fg px-1.5 py-0.5 rounded-full shrink-0">{getLabelUnread(label.id)}</span>
									{/if}
								</a>
								{@render moreButton(label.id, label.name)}
							</div>
						{/each}
					{/if}
				</div>
			{/if}
		</nav>
	{/if}

	<CollapseBar {collapsed} onToggle={() => onToggleCollapse?.()} />
</aside>

{#if menuFor}
	{@const isLabel = labels.some((l) => l.id === menuFor?.id)}
	<ActionMenu
		label="Folder actions"
		items={menuItems(menuFor.id, isLabel)}
		anchor={menuFor.anchor}
		align="left"
		onClose={() => (menuFor = null)}
	/>
{/if}

{#if dialog}
	<CreateMailboxModal
		kind={dialog.kind}
		open={true}
		{mailboxes}
		editing={dialog.editing}
		parentId={dialog.parentId}
		onClose={() => (dialog = null)}
	/>
{/if}

<!-- A folder's or label's More: shown on hover or keyboard focus, and always
     on a touch screen, which has no hover. -->
{#snippet moreButton(id: string, name: string)}
	<button
		type="button"
		onclick={(e) => openMenu(e, id)}
		title="More actions for {name}"
		aria-label="More actions for {name}"
		aria-haspopup="menu"
		aria-expanded={menuFor?.id === id}
		class="reveal w-6 h-6 shrink-0 rounded-md grid place-items-center text-text-tertiary hover:text-text hover:bg-text/10 cursor-pointer
			{menuFor?.id === id ? 'is-open' : ''}"
	>
		<Icon name="more" size={14} />
	</button>
{/snippet}

{#snippet folderTree(nodes: FolderTreeNode[], depth: number)}
	{#each nodes as node (node.id)}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			draggable="true"
			ondragstart={(e) => onMailboxDragStart(e, node.id, false)}
			ondragend={onMailboxDragEnd}
			ondragover={(e) => rowDragOver(e, node, false)}
			ondragenter={(e) => onRowDragEnter(e, node.id)}
			ondragleave={(e) => rowDragLeave(e, node.id)}
			ondrop={(e) => rowDrop(e, node)}
			class="mgmt-row relative flex items-center gap-1 pr-1 py-1.5 rounded-lg leading-5 transition-colors {rowLook(node.id, isMailboxActive(node))}"
			style="padding-left: {0.75 + nestInset(depth)}rem"
		>
			<!--
				The expander sits in the row's own left padding rather than in the
				flow, which is what puts a top-level folder's icon at the same 12px
				as Inbox and Sent above it. Previously every folder reserved a 20px
				chevron slot in-flow — even leaves, which have no chevron — so the
				whole section sat indented from the system list for no reason a
				reader could see. Nested levels still step in one unit each, and the
				chevron follows them.

				The unit is 0.75rem rather than 12px because the system rows use
				Tailwind's px-3 and layout.css scales every rem by a 107.5% root
				font-size; a hardcoded 12px drifts out of alignment as soon as
				that knob moves.
			-->
			{#if node.children.length > 0}
				<button
					onclick={() => expanded.toggle(node.id)}
					title={isExpanded(node.id) ? 'Collapse' : 'Expand'}
					class="absolute top-1/2 -translate-y-1/2 w-3 h-5 flex items-center justify-center text-current opacity-70 hover:opacity-100 cursor-pointer"
					style="left: {nestInset(depth)}rem"
				>
					<span class="chevron {isExpanded(node.id) ? 'expanded' : ''}">
						<Icon name="expand" size={12} />
					</span>
				</button>
			{/if}

			<a
				href={getMailboxHref(node)}
				class="flex-1 min-w-0 flex items-center gap-2 text-inherit no-underline"
			>
				<span
					class="w-4 h-4 shrink-0 flex items-center justify-center"
					style={meta[node.id]?.color ? `color: ${meta[node.id]?.color}` : ''}
				><MailboxIcon node={meta[node.id]?.iconNode} fallback="folder" /></span>
				<span class="flex-1 truncate text-left" dir="auto">{node.name}</span>
				{#if node.unreadEmails > 0}
					<span class="text-xs font-medium bg-accent/15 text-accent-fg px-1.5 py-0.5 rounded-full shrink-0">{node.unreadEmails}</span>
				{/if}
			</a>
			{@render moreButton(node.id, node.name)}
		</div>
		{#if node.children.length > 0 && isExpanded(node.id)}
			<div transition:slide={{ duration: 150 }}>
				{@render folderTree(node.children, depth + 1)}
			</div>
		{/if}
	{/each}
{/snippet}

<style>
	.chevron {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		transition: transform 150ms ease;
	}
	.chevron.expanded {
		transform: rotate(90deg);
	}
	/* Where a dragged folder or label is about to land: a line along the
	   edge it goes next to. Landing inside uses the same ring as a mail drop. */
	.drop-before {
		box-shadow: inset 0 2px 0 0 var(--color-accent);
	}
	.drop-after {
		box-shadow: inset 0 -2px 0 0 var(--color-accent);
	}
	/* Management controls stay out of the way until they're wanted: hover,
	   keyboard focus anywhere in the row, or their menu being open. Touch
	   screens have no hover, so there they are always shown. */
	.reveal {
		opacity: 0;
	}
	.mgmt-row:hover .reveal,
	.mgmt-row:focus-within .reveal,
	.reveal.is-open {
		opacity: 1;
	}
	@media (hover: none) {
		.reveal {
			opacity: 1;
		}
	}
</style>
