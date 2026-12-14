<script lang="ts">
	import { page } from '$app/state';
	import { invalidateAll } from '$app/navigation';
	import { onMount } from 'svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { pageTitle } from '$lib/utils/title';

	/*
	 * A page of the app that couldn't load, shown inside the app so the
	 * folders and the rail stay (review §22). It says what happened without
	 * claiming the mailbox is empty, and offers a way on: try again, or go
	 * to the Inbox. Offline is said as offline, apart from a failure.
	 */
	let offline = $state(false);
	let retrying = $state(false);
	onMount(() => {
		offline = !navigator.onLine;
		const on = () => (offline = false);
		const off = () => (offline = true);
		addEventListener('online', on);
		addEventListener('offline', off);
		return () => {
			removeEventListener('online', on);
			removeEventListener('offline', off);
		};
	});

	const notFound = $derived(page.status === 404);
	const title = $derived(offline ? 'You’re offline' : notFound ? 'This page isn’t here' : 'This couldn’t load');
	const detail = $derived(
		offline
			? 'Your mail is still on the server. Reconnect and try again.'
			: notFound
				? 'It may have been moved or deleted.'
				: 'The mail server didn’t answer as expected. Nothing was changed.'
	);

	async function retry() {
		retrying = true;
		try {
			await invalidateAll();
		} finally {
			retrying = false;
		}
	}
</script>

<svelte:head><title>{pageTitle({ page: title })}</title></svelte:head>

<div class="h-full grid place-items-center px-6 text-center" role="alert" data-app-error={offline ? 'offline' : notFound ? 'not-found' : 'failed'}>
	<div class="max-w-sm">
		<div class="w-12 h-12 mx-auto mb-3 rounded-2xl bg-surface-hover grid place-items-center text-text-tertiary">
			<Icon name={offline ? 'error' : 'no-results'} size={20} />
		</div>
		<p class="text-sm font-medium text-text">{title}</p>
		<p class="text-[0.8125rem] text-text-tertiary mt-1 leading-relaxed">{detail}</p>
		{#if !notFound && page.error?.message && !offline}
			<p class="text-2xs text-text-tertiary mt-2">{page.error.message}</p>
		{/if}
		<div class="mt-4 flex justify-center gap-2">
			{#if !notFound}
				<button type="button" onclick={retry} disabled={retrying} class="btn btn-primary btn-sm">{retrying ? 'Trying…' : 'Try again'}</button>
			{/if}
			<a href="/inbox" class="btn btn-secondary btn-sm">Go to Inbox</a>
		</div>
	</div>
</div>
