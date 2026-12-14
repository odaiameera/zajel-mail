<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import ActionMenu, { type ActionMenuItem } from './ActionMenu.svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { LIST_FILTERS, parseListFilter } from '$lib/email-filters';

	const active = $derived(parseListFilter(page.url.searchParams.get('filter')));
	const activeLabel = $derived(LIST_FILTERS.find((f) => f.key === active)?.label ?? 'All');
	let open = $state(false);
	let trigger = $state<HTMLButtonElement>();

	function select(key: string) {
		const url = new URL(page.url);
		if (key === 'all') url.searchParams.delete('filter');
		else url.searchParams.set('filter', key);
		// Changing the filter resets to the first page.
		url.searchParams.delete('page');
		goto(url.pathname + url.search, { keepFocus: true, noScroll: true });
	}

	// The shared menu: Escape closes it and puts focus back here, and a click
	// elsewhere closes it without swallowing that click (it used to sit
	// behind a full-window invisible button, and Escape did nothing).
	const items = $derived<ActionMenuItem[]>(
		LIST_FILTERS.map((f) => ({ label: f.label, checked: active === f.key, onSelect: () => select(f.key) }))
	);
</script>

<div class="relative shrink-0">
	<button
		bind:this={trigger}
		type="button"
		onclick={(e) => { e.stopPropagation(); open = !open; }}
		title={active === 'all' ? 'Filter' : `Filter: ${activeLabel}`}
		aria-label="Filter messages"
		aria-haspopup="menu"
		aria-expanded={open}
		class="p-1.5 rounded-md transition-colors cursor-pointer
			{active !== 'all' || open ? 'text-accent-fg bg-accent/10' : 'text-text-secondary hover:text-text hover:bg-surface-hover'}"
	>
		<Icon name="filter" size={16} />
	</button>

	{#if open}
		<ActionMenu label="Filter messages" {items} anchor={trigger ?? null} align="right" onClose={() => (open = false)} />
	{/if}
</div>
