<script lang="ts">
	import StepUpDialog from '$lib/components/StepUpDialog.svelte';
	import { fetchWithStepUp } from '$lib/auth/step-up';
	import { pageTitle } from '$lib/utils/title';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const request = $derived(data.request);
	// Accounts whose password has to be entered again can't be read by anything.
	const usable = $derived((data.accounts ?? []).filter((account) => !account.needsReauth));

	// Every account ticked to begin with; `null` until a box is touched, so
	// the list follows the page's data without copying it.
	let picked = $state<string[] | null>(null);
	const chosen = $derived(picked ?? usable.map((account) => account.id));
	let reach = $state<'read' | 'write'>('write');
	const write = $derived(request?.canWrite === true && reach === 'write');

	let busy = $state(false);
	let failed = $state<string | null>(null);
	let leaving = $state(false);

	function toggle(id: string, on: boolean) {
		picked = on ? [...chosen, id] : chosen.filter((other) => other !== id);
	}

	async function answer(allow: boolean) {
		if (busy || !request) return;
		busy = true;
		failed = null;
		try {
			const res = await fetchWithStepUp('/api/connector/consent', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					request: request.id,
					allow,
					accounts: chosen,
					write,
					timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
				})
			});
			const body = await res.json().catch(() => null);
			if (res.ok && typeof body?.redirect === 'string') {
				leaving = true;
				// Back to the app, which is where the answer is read.
				window.location.href = body.redirect;
				return;
			}
			// Closing the re-check without doing it leaves the request as it was.
			if (!body?.stepUp) failed = body?.message ?? 'That didn’t work. Start again from the app.';
		} catch {
			failed = 'Couldn’t reach Zajel Mail. Check the connection and try again.';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>{pageTitle({ page: 'Connect an app' })}</title>
</svelte:head>

<div class="min-h-screen flex items-center justify-center px-4 py-10">
	<div class="w-full max-w-md">
		<div class="text-center mb-8">
			<h1 class="text-2xl font-bold text-text">zajel. <span class="text-text-tertiary font-normal">Mail</span></h1>
		</div>

		{#if !request}
			<div class="rounded-xl border border-border p-6 text-center">
				<h2 class="text-base font-semibold text-text">This request has expired</h2>
				<p class="text-sm text-text-secondary mt-2">
					Nothing was connected. Go back to the app and connect it again.
				</p>
			</div>
		{:else if leaving}
			<p class="text-center text-sm text-text-secondary" role="status">Taking you back to {request.app}…</p>
		{:else}
			<div class="rounded-xl border border-border">
				<div class="p-6 border-b border-border">
					<h2 class="text-lg font-semibold text-text break-words">Connect {request.app} to your mail?</h2>
					<p class="text-sm text-text-secondary mt-2">
						Your answer goes to <strong class="text-text font-semibold break-all">{request.returnsTo}</strong>.
						Continue only if you started this yourself, from there.
					</p>
				</div>

				{#if failed}
					<div class="mx-6 mt-5 bg-danger/10 border border-danger/20 text-danger text-sm rounded-lg px-4 py-3" role="alert">
						{failed}
					</div>
				{/if}

				<fieldset class="p-6 border-b border-border">
					<legend class="float-left w-full text-[0.8125rem] font-semibold text-text-tertiary mb-3">Mail accounts</legend>
					<div class="clear-both space-y-2.5">
						{#each usable as account (account.id)}
							<label class="flex items-center gap-3 text-sm text-text cursor-pointer">
								<input
									type="checkbox"
									class="w-4 h-4 shrink-0 accent-(--color-accent)"
									checked={chosen.includes(account.id)}
									onchange={(e) => toggle(account.id, e.currentTarget.checked)}
								/>
								<span class="break-all">{account.email}</span>
							</label>
						{/each}
						{#if usable.length === 0}
							<p class="text-sm text-text-secondary">No mail account is ready to connect. Open Zajel Mail and link one first.</p>
						{/if}
					</div>
				</fieldset>

				<fieldset class="p-6 border-b border-border">
					<legend class="float-left w-full text-[0.8125rem] font-semibold text-text-tertiary mb-3">What it may do</legend>
					<div class="clear-both space-y-3">
						{#if request.canWrite}
							<label class="flex items-start gap-3 cursor-pointer">
								<input type="radio" name="reach" value="write" bind:group={reach} class="mt-0.5 w-4 h-4 shrink-0 accent-(--color-accent)" />
								<span>
									<span class="block text-sm font-medium text-text">Read, organise and draft</span>
									<span class="block text-[0.8125rem] text-text-tertiary mt-0.5">
										Also mark, star, label, archive, snooze, move mail to a folder or to Trash, and save drafts for you to send.
									</span>
								</span>
							</label>
						{/if}
						<label class="flex items-start gap-3 cursor-pointer">
							<input
								type="radio"
								name="reach"
								value="read"
								checked={!write}
								onchange={() => (reach = 'read')}
								class="mt-0.5 w-4 h-4 shrink-0 accent-(--color-accent)"
							/>
							<span>
								<span class="block text-sm font-medium text-text">Read only</span>
								<span class="block text-[0.8125rem] text-text-tertiary mt-0.5">Search and read mail, and see your calendars.</span>
							</span>
						</label>
					</div>
					<p class="text-[0.8125rem] text-text-tertiary mt-4">
						Either way it can’t send mail, delete anything for good or change your calendar. Mail it reads leaves this
						server for the app. Disconnect it any time in Settings → Connectors.
					</p>
				</fieldset>

				<div class="p-6 flex gap-3">
					<button type="button" class="btn btn-secondary btn-lg flex-1" disabled={busy} onclick={() => answer(false)}>Cancel</button>
					<button
						type="button"
						class="btn btn-primary btn-lg flex-1"
						disabled={busy || chosen.length === 0}
						onclick={() => answer(true)}
					>
						{busy ? 'Connecting…' : 'Allow'}
					</button>
				</div>
			</div>
			<p class="text-center text-[0.8125rem] text-text-tertiary mt-4">Signed in as {data.email}</p>
		{/if}
	</div>
</div>

<StepUpDialog />
