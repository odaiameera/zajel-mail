<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import ActionMenu, { type ActionMenuItem } from './ActionMenu.svelte';
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { moveToCategory } from '$lib/categories/api';
	import { glideFrom, prefersReducedMotion } from '$lib/transitions';
	import {
		INBOX_CATEGORIES,
		inboxTabHref,
		type InboxCategory,
		type InboxTabsState
	} from '$lib/types/categories';
	import { CATEGORY_ICON } from './category-icons';

	let { tabs }: { tabs: InboxTabsState } = $props();

	// The four names fit as text at the default 420px list. When they don't
	// (a narrower column, larger text, a longer translation), the strip keeps
	// the active tab's name and puts the others in a labelled More menu, so
	// nothing scrolls out of reach. Whether they fit is read from a hidden
	// copy of the full strip, so the choice can flip back when room returns.
	let nav = $state<HTMLElement>();
	let measure = $state<HTMLElement>();
	let collapsed = $state(false);
	let moreOpen = $state(false);
	let moreButton = $state<HTMLButtonElement>();

	function fit() {
		if (!nav || !measure) return;
		const room = nav.clientWidth;
		collapsed = room > 0 && measure.scrollWidth > room;
	}

	onMount(() => {
		fit();
		const observer = new ResizeObserver(fit);
		if (nav) observer.observe(nav);
		if (measure) observer.observe(measure);
		return () => observer.disconnect();
	});

	const others = $derived(INBOX_CATEGORIES.filter((c) => c.key !== tabs.active));
	const othersUnread = $derived(others.reduce((n, c) => n + (tabs.unread[c.key] ?? 0), 0));
	const moreItems = $derived<ActionMenuItem[]>(
		others.map((c) => ({
			label: c.label,
			icon: CATEGORY_ICON[c.key],
			detail: tabs.unread[c.key] > 0 ? formatCount(tabs.unread[c.key]) : undefined,
			onSelect: () => goto(inboxTabHref(page.url, c.key))
		}))
	);

	// The underline glides from the old tab to the new one when the new
	// tab's mail lands, so the strip, the list and the header change
	// together. (It used to move on the click, following `navigating`, but
	// that names a tab the list doesn't hold for the whole load, and a
	// refresh that cuts the load off leaves `navigating` set, which stranded
	// the underline on a tab whose mail never came.)
	//
	// Each tab draws its own underline with CSS, so at rest it is always
	// exactly under its tab — on first paint, after a resize, when the labels
	// fold away in a narrow column — and only the move between two tabs is
	// animated. It leaves from under the old tab as the strip has just laid
	// it out: in a narrow column the old tab folds to an icon and the tabs
	// after it shift in the same frame, and starting from where the underline
	// was before that would start it under a tab it never belonged to.
	let strip = $state<HTMLElement>();
	let previous: InboxCategory | null = null;

	$effect(() => {
		const current = tabs.active;
		untrack(() => {
			const from = previous;
			previous = current;
			if (!from || from === current || !strip || prefersReducedMotion()) return;
			const underline = strip.querySelector<HTMLElement>('[data-tab-underline]');
			const fromTab = strip.querySelector<HTMLElement>(`[data-tab="${from}"]`);
			const toTab = underline?.closest('a');
			if (!underline || !fromTab || !toTab) return;
			// The underline's insets within its own tab, applied to the old one.
			const u = underline.getBoundingClientRect();
			const t = toTab.getBoundingClientRect();
			const f = fromTab.getBoundingClientRect();
			const width = f.width - (t.width - u.width);
			if (width <= 0) return;
			glideFrom(underline, DOMRect.fromRect({ x: f.left + (u.left - t.left), y: u.top, width, height: u.height }));
		});
	});

	// Rows are dragged with the same payload the sidebar folders accept, so a
	// tab is just one more drop target: dropping sets the category.
	const EMAIL_DRAG_TYPE = 'application/x-email-ids';
	let dragOver = $state<InboxCategory | null>(null);

	function hasEmailPayload(e: DragEvent): boolean {
		return !!e.dataTransfer?.types?.includes(EMAIL_DRAG_TYPE);
	}

	function onDragOver(e: DragEvent, key: InboxCategory) {
		if (!hasEmailPayload(e) || key === tabs.active) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
		dragOver = key;
	}

	function onDragLeave(e: DragEvent, key: InboxCategory) {
		const related = e.relatedTarget as Node | null;
		if (related && (e.currentTarget as Node).contains(related)) return;
		if (dragOver === key) dragOver = null;
	}

	async function onDrop(e: DragEvent, key: InboxCategory) {
		if (!hasEmailPayload(e)) return;
		e.preventDefault();
		dragOver = null;
		let ids: unknown;
		try {
			ids = JSON.parse(e.dataTransfer?.getData(EMAIL_DRAG_TYPE) ?? '');
		} catch {
			return;
		}
		if (!Array.isArray(ids) || ids.length === 0) return;
		// The list only ever shows the active tab's mail, so that is where
		// every dragged row came from — which is what Undo needs.
		await moveToCategory(ids as string[], key, tabs.active);
	}

	function formatCount(n: number): string {
		return n > 999 ? '999+' : String(n);
	}
</script>

<!--
	Text tabs at one weight, so choosing a tab changes its colour and
	underline but never the strip's widths. Counts are plain numbers beside
	the name. The icons are only in the More menu, where there is room.
-->
<nav bind:this={nav} aria-label="Inbox tabs" class="relative border-b border-border shrink-0">
	<!-- The full strip, laid out but never shown: what fit() measures. -->
	<div bind:this={measure} aria-hidden="true" class="absolute left-0 top-0 h-0 overflow-hidden invisible flex w-max px-1 gap-0.5 pointer-events-none">
		{#each INBOX_CATEGORIES as c (c.key)}
			<span class="flex items-center gap-1 px-2 text-sm font-medium whitespace-nowrap">
				{c.label}
				{#if tabs.unread[c.key] > 0}<span class="text-xs tabular-nums">{formatCount(tabs.unread[c.key])}</span>{/if}
			</span>
		{/each}
	</div>

	<div bind:this={strip} class="flex items-stretch gap-0.5 px-1">
		{#each INBOX_CATEGORIES as c (c.key)}
			{@const active = tabs.active === c.key}
			{@const unread = tabs.unread[c.key]}
			{#if active || !collapsed}
				<a
					href={inboxTabHref(page.url, c.key)}
					title={c.description}
					data-tab={c.key}
					aria-current={active ? 'page' : undefined}
					ondragover={(e) => onDragOver(e, c.key)}
					ondragleave={(e) => onDragLeave(e, c.key)}
					ondrop={(e) => onDrop(e, c.key)}
					class="relative flex items-center gap-1 px-2 h-10 text-sm font-medium whitespace-nowrap no-underline transition-colors rounded-t-md
						{dragOver === c.key
							? 'bg-accent/10 text-accent-fg ring-1 ring-accent'
							: active
								? 'text-text'
								: 'text-text-secondary hover:text-text hover:bg-surface-hover'}"
				>
					<span>{c.label}</span>
					{#if unread > 0}
						<span class="text-xs tabular-nums {active ? 'text-accent-fg' : 'text-text-tertiary'}" aria-label="{unread} unread">
							{formatCount(unread)}
						</span>
					{/if}
					{#if active}
						<span data-tab-underline class="absolute left-1.5 right-1.5 -bottom-px h-0.5 rounded-full bg-accent-fg" aria-hidden="true"></span>
					{/if}
				</a>
			{/if}
		{/each}
		{#if collapsed}
			<button
				bind:this={moreButton}
				type="button"
				onclick={() => (moreOpen = !moreOpen)}
				aria-haspopup="menu"
				aria-expanded={moreOpen}
				aria-label={othersUnread > 0 ? `More tabs, ${othersUnread} unread` : 'More tabs'}
				class="flex items-center gap-1 px-2 h-10 text-sm font-medium whitespace-nowrap rounded-t-md cursor-pointer transition-colors
					{moreOpen ? 'text-text bg-surface-hover' : 'text-text-secondary hover:text-text hover:bg-surface-hover'}"
			>
				More
				{#if othersUnread > 0}<span class="text-xs tabular-nums text-text-tertiary">{formatCount(othersUnread)}</span>{/if}
				<Icon name="dropdown" size={14} />
			</button>
		{/if}
	</div>
	{#if moreOpen && collapsed}
		<ActionMenu label="More tabs" items={moreItems} anchor={moreButton ?? null} align="left" onClose={() => (moreOpen = false)} />
	{/if}
</nav>
