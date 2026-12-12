<script lang="ts">
	import { onMount } from 'svelte';
	import PageHeader from '$lib/components/settings/PageHeader.svelte';
	import Section from '$lib/components/settings/Section.svelte';
	import SettingRow from '$lib/components/settings/SettingRow.svelte';
	import Toggle from '$lib/components/settings/Toggle.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { fetchWithStepUp } from '$lib/auth/step-up';
	import { relativeTime } from '$lib/devices';
	import { pageTitle } from '$lib/utils/title';

	interface ConnectedApp {
		id: string;
		name: string;
		accounts: string[];
		write: boolean;
		connectedAt: string;
		lastUsedAt: string | null;
	}

	let loaded = $state(false);
	let enabled = $state(false);
	let url = $state('');
	let secure = $state(true);
	let apps = $state<ConnectedApp[]>([]);
	let busy = $state(false);
	let failed = $state<string | null>(null);
	let copied = $state(false);

	onMount(load);

	async function load() {
		const res = await fetch('/api/connector');
		if (!res.ok) return;
		({ enabled, url, secure, apps } = await res.json());
		loaded = true;
	}

	async function setEnabled(next: boolean) {
		if (busy) return;
		busy = true;
		failed = null;
		try {
			const res = await fetchWithStepUp('/api/connector', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ enabled: next })
			});
			if (res.ok) enabled = next;
			else if (!(await res.json().catch(() => null))?.stepUp) failed = 'That didn’t work';
		} finally {
			busy = false;
		}
	}

	async function copyUrl() {
		try {
			await navigator.clipboard.writeText(url);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			// No clipboard here (plain http): the address is on the page to select.
		}
	}

	async function disconnect(id: string) {
		const res = await fetch(`/api/connector/grants/${id}`, { method: 'DELETE' });
		if (res.ok || res.status === 404) apps = apps.filter((app) => app.id !== id);
	}
</script>

<svelte:head><title>{pageTitle({ page: 'Connectors', subtitle: 'Settings' })}</title></svelte:head>

<PageHeader title="Connectors" />

<Section title="Claude" id="claude">
	<SettingRow
		title="Let Claude connect to this mailbox"
		description="Claude can then search and read your mail and calendars, and, if you allow it, organise mail and save drafts. It can’t send. Mail it reads is sent to Anthropic."
		state={failed ? 'error' : 'idle'}
		errorMessage={failed ?? undefined}
	>
		{#snippet control()}
			<Toggle checked={enabled} disabled={!loaded || busy} ariaLabel="Let Claude connect to this mailbox" onChange={setEnabled} />
		{/snippet}
	</SettingRow>
	{#if enabled}
		<div class="px-5 py-4 max-md:px-4">
			<p class="text-sm font-medium text-text">Connector address</p>
			<div class="flex items-center gap-2 mt-2">
				<code class="flex-1 min-w-0 truncate rounded-md border border-border px-3 h-9 leading-9 text-[0.8125rem] text-text select-all">{url}</code>
				<button type="button" class="btn btn-secondary" onclick={copyUrl} aria-label="Copy the connector address">
					<Icon name={copied ? 'check' : 'copy'} size={14} />
					{copied ? 'Copied' : 'Copy'}
				</button>
			</div>
			<p class="text-[0.8125rem] text-text-tertiary mt-2">
				In Claude, add a custom connector and paste this address. Claude sends you back here to sign in and choose what it may do.
			</p>
			{#if !secure}
				<p class="text-[0.8125rem] text-danger mt-2">
					This address isn’t https, so Claude won’t accept it. Open Zajel Mail at its public https address, and set ORIGIN to it on the server.
				</p>
			{/if}
		</div>
	{/if}
</Section>

<Section title="Connected apps" id="connected-apps">
	{#if loaded && apps.length === 0}
		<p class="px-5 max-md:px-4 py-4 text-sm text-text-tertiary">Nothing is connected</p>
	{/if}
	{#each apps as app (app.id)}
		<div class="flex items-center gap-3 min-h-14 pl-5 pr-3 max-md:pl-4 max-md:pr-2 py-2.5">
			<div class="flex-1 min-w-0">
				<p class="text-sm font-medium text-text truncate">{app.name}</p>
				<p class="text-[0.8125rem] text-text-tertiary mt-0.5 break-words">
					{app.write ? 'Reads, organises and drafts' : 'Read only'} · {app.accounts.join(', ') || 'no account left'} ·
					{app.lastUsedAt ? `used ${relativeTime(app.lastUsedAt)}` : `connected ${relativeTime(app.connectedAt)}`}
				</p>
			</div>
			<button type="button" onclick={() => disconnect(app.id)} class="btn btn-ghost btn-sm hover:text-danger">Disconnect</button>
		</div>
	{/each}
</Section>
