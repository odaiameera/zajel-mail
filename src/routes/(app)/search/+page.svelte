<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import EmailList from '$lib/components/EmailList.svelte';
	import { pageTitle } from '$lib/utils/title';
	import { goto } from '$app/navigation';
	import SearchCriteria from '$lib/components/SearchCriteria.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	/**
	 * A changed set of criteria: searched again, keeping the query as first
	 * searched so it can be brought back. Clearing everything returns to the
	 * Inbox, as before.
	 */
	function change(next: string, original: string) {
		if (!next) {
			goto('/inbox');
			return;
		}
		const params = new URLSearchParams({ q: next });
		if (original && original !== next) params.set('orig', original);
		goto(`/search?${params}`, { keepFocus: true, noScroll: true });
	}

	const title = $derived(data.raw ? `Search: "${data.raw}"` : 'Search');
</script>

<svelte:head>
	<title>{pageTitle({ page: title })}</title>
</svelte:head>

<!--
	Full-height flex column so EmailList gets a bounded height the way it does on
	the inbox (rendered straight into the grid <main>). Without this column the
	list can't scroll and its pagination footer is clipped by main's overflow.
-->
<div class="h-full flex flex-col overflow-hidden">
	{#if data.raw}
		<SearchCriteria
			raw={data.raw}
			tokens={data.tokens}
			inferred={data.inferred ?? []}
			unsupported={data.unsupported ?? []}
			original={data.original ?? null}
			total={data.total}
			timeZone={data.timeZone ?? 'UTC'}
			onChange={change}
		/>
		{#if data.ranked}
			<p class="px-4 pt-1 text-xs text-text-tertiary" title="Found by keyword and by meaning, best match first">Best matches first</p>
		{/if}
	{/if}

	{#if !data.raw}
		<!-- No query yet -->
		<div class="flex-1 flex flex-col items-center justify-center gap-3 text-center px-6">
			<div class="w-12 h-12 rounded-2xl bg-surface flex items-center justify-center text-text-tertiary">
				<Icon name="search" size={20} />
			</div>
			<p class="text-text font-medium">Search your mail</p>
			<p class="text-sm text-text-tertiary max-w-md leading-relaxed">
				Find messages by sender, subject, or any words. Combine filters like
				<code class="text-text-secondary">from:</code>,
				<code class="text-text-secondary">subject:</code>,
				<code class="text-text-secondary">has:attachment</code>,
				<code class="text-text-secondary">is:unread</code>, or
				<code class="text-text-secondary">tab:updates</code>.
			</p>
		</div>
	{:else if data.total === 0}
		<!-- Query with no matches -->
		<div class="flex-1 flex flex-col items-center justify-center gap-3 text-center px-6">
			<div class="w-12 h-12 rounded-2xl bg-surface flex items-center justify-center text-text-tertiary">
				<Icon name="no-results" size={20} />
			</div>
			<p class="text-text font-medium">No messages match your search</p>
			<p class="text-sm text-text-tertiary max-w-md leading-relaxed">
				{#if (data.unsupported ?? []).length > 0 && !data.interpreted}
					Nothing left to search for once the part search can’t do was set aside. Try other words, or a filter such as <code class="text-text-secondary">is:unread</code>.
				{:else}
					Nothing matched <span class="text-text-secondary font-medium" dir="auto">"{data.interpreted || data.raw}"</span>. Try
					removing a filter or using fewer words.
				{/if}
			</p>
		</div>
	{:else}
		<div class="flex-1 min-h-0">
			<EmailList
				emails={data.emails}
				total={data.total}
				title="Search results"
				page={data.page}
				pageSize={data.pageSize}
				totalPages={data.totalPages}
			/>
		</div>
	{/if}
</div>
