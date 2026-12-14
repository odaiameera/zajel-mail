<script lang="ts">
	import { untrack } from 'svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { pageTitle } from '$lib/utils/title';
	import { invalidateAll } from '$app/navigation';
	import PageHeader from '$lib/components/settings/PageHeader.svelte';
	import Section from '$lib/components/settings/Section.svelte';
	import SettingRow from '$lib/components/settings/SettingRow.svelte';
	import { useDraft } from '$lib/settings/draft.svelte';
	import { saveEach, sendJson, type SaveStep } from '$lib/settings/send';
	import Toggle from '$lib/components/settings/Toggle.svelte';
	import { INBOX_CATEGORIES, type InboxCategory } from '$lib/types/categories';
	import { CATEGORY_ICON } from '$lib/components/category-icons';
	import JevBackfill from '$lib/components/JevBackfill.svelte';
	import JevSpamReport from '$lib/components/JevSpamReport.svelte';
	import Select from '$lib/components/settings/Select.svelte';
	import { formatCost, formatTokens, outcomeText, previewLabel, statusText } from '$lib/sorting/summary';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	type Account = (typeof data.jevAccounts)[number];

	/*
	 * Settings wait for Save in the bar at the foot of the page: for each
	 * account its tabs, whether Jev reads its new mail and its spam checks,
	 * and the tab each pinned sender goes to. One flat list of keys, so that
	 * what saved stays saved when something else on the page is refused:
	 *   tabs:<account>  jev:<account>  spam:<account>  pin:<account>:<sender>
	 * Adding and removing a pin, the backfill and "Try it" act at once.
	 */
	type Values = Record<string, boolean | string>;
	const tabsKey = (id: string) => `tabs:${id}`;
	const jevKey = (id: string) => `jev:${id}`;
	const spamKey = (id: string) => `spam:${id}`;
	const pinKey = (id: string, sender: string) => `pin:${id}:${sender}`;

	function savedValues(accounts: Account[]): Values {
		const values: Values = {};
		for (const a of accounts) {
			values[tabsKey(a.id)] = a.inboxTabs;
			values[jevKey(a.id)] = a.jevEnabled;
			values[spamKey(a.id)] = a.spamMode;
			for (const pin of a.pins) values[pinKey(a.id, pin.sender)] = pin.category;
		}
		return values;
	}

	const draft = useDraft<Values>({
		// What the page opened with; later reloads of `data` leave the form alone.
		initial: untrack(() => savedValues(data.jevAccounts)),
		async persist(changed, _all, stored) {
			const steps: SaveStep<Values>[] = [];
			for (const account of data.jevAccounts) {
				// One request per account for its three settings, as the server takes them.
				const body: Record<string, unknown> = {};
				const values: Values = {};
				for (const [key, field] of [
					[tabsKey(account.id), 'inboxTabs'],
					[jevKey(account.id), 'jevEnabled'],
					[spamKey(account.id), 'spamMode']
				] as const) {
					if (changed[key] === undefined) continue;
					body[field] = changed[key];
					values[key] = changed[key];
				}
				if (Object.keys(body).length > 0) {
					steps.push({
						label: `The settings for ${account.email}`,
						values,
						run: () => sendJson('/api/jev/settings', { accountId: account.id, ...body })
					});
				}
				for (const pin of account.pins) {
					const key = pinKey(account.id, pin.sender);
					const category = changed[key];
					if (category === undefined) continue;
					steps.push({
						label: `The pin for ${pin.sender}`,
						values: { [key]: category },
						run: () => sendJson('/api/jev/pins', { accountId: account.id, sender: pin.sender, category })
					});
				}
			}
			try {
				await saveEach(stored, steps);
			} finally {
				await invalidateAll();
			}
		}
	});

	// Pins that arrive with a reload (one pinned from a message elsewhere)
	// come in as saved; a pin already on the page keeps its choice. One the
	// reload no longer has (removed in another tab) goes, with any unsaved
	// change to its tab: there is no pin left to store it for.
	$effect(() => {
		const saved = savedValues(data.jevAccounts);
		untrack(() => {
			draft.present(Object.keys(saved));
			const fresh = Object.fromEntries(Object.entries(saved).filter(([key]) => !(key in draft.baseline)));
			if (Object.keys(fresh).length > 0) draft.seed(fresh);
		});
	});

	function current(account: Account, key: 'inboxTabs' | 'jevEnabled'): boolean {
		const value = draft.value[key === 'inboxTabs' ? tabsKey(account.id) : jevKey(account.id)];
		return typeof value === 'boolean' ? value : account[key];
	}

	const configured = $derived(data.jev.mode !== 'off');

	// --- Pinned senders ---

	const newPinSender = $state<Record<string, string>>({});
	const newPinTab = $state<Record<string, InboxCategory>>({});
	let pinError = $state<Record<string, string>>({});

	/** Adding a pin and removing one act at once; only a pin's tab waits for Save. */
	async function pinAction(accountId: string, sender: string, category: string, method: 'POST' | 'DELETE') {
		pinError = { ...pinError, [accountId]: '' };
		const res = await fetch('/api/jev/pins', {
			method,
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ accountId, sender, category })
		}).catch(() => null);
		const body = await res?.json().catch(() => null);
		if (!res?.ok) {
			pinError = { ...pinError, [accountId]: body?.error ?? 'Couldn’t save the pin. Try again.' };
			return null;
		}
		return body as { pin?: { sender: string; category: string } } | null;
	}

	async function addPin(accountId: string) {
		const sender = (newPinSender[accountId] ?? '').trim();
		if (!sender) return;
		const category = newPinTab[accountId] ?? 'updates';
		const result = await pinAction(accountId, sender, category, 'POST');
		if (!result) return;
		newPinSender[accountId] = '';
		// Stored as the server keeps it (an address in lower case).
		draft.seed({ [pinKey(accountId, result.pin?.sender ?? sender)]: result.pin?.category ?? category });
		await invalidateAll();
	}

	async function removePin(accountId: string, sender: string) {
		const key = pinKey(accountId, sender);
		const category = String(draft.baseline[key] ?? draft.value[key] ?? '');
		if (!(await pinAction(accountId, sender, category, 'DELETE'))) return;
		draft.forget([key]);
		await invalidateAll();
	}

	// --- Preview ---

	interface PreviewRow {
		id: string;
		from: string;
		subject: string;
		current: InboxCategory;
		pick: InboxCategory | null;
		confidence: number | null;
		tab: InboxCategory | null;
		error: string | null;
	}
	interface PreviewResult {
		total: number;
		counts: Record<InboxCategory, number>;
		failed: number;
		inputTokens: number;
		costUsd: number;
		mock: boolean;
		rows: PreviewRow[];
	}

	let preview = $state<PreviewResult | null>(null);
	let previewing = $state(false);
	let previewError = $state('');
	/**
	 * Step one of a preview: what would be sent, and to whom, with Continue
	 * and Cancel. Nothing is requested until Continue; Cancel sends nothing.
	 */
	let confirming = $state(false);

	const activeAccount = $derived(data.jevAccounts.find((a) => a.isActive));
	const labelOf = (key: string | null) => INBOX_CATEGORIES.find((c) => c.key === key)?.label ?? '—';

	async function runPreview() {
		confirming = false;
		previewing = true;
		previewError = '';
		try {
			const res = await fetch('/api/jev/preview', { method: 'POST' });
			const body = await res.json().catch(() => null);
			if (!res.ok) throw new Error(body?.error ?? 'The preview failed. Try again.');
			preview = body as PreviewResult;
			await invalidateAll(); // usage changed
		} catch (err) {
			previewError = err instanceof Error ? err.message : 'The preview failed. Try again.';
		} finally {
			previewing = false;
		}
	}
</script>

<svelte:head><title>{pageTitle({ page: 'Inbox tabs', subtitle: 'Settings' })}</title></svelte:head>

<PageHeader title="Inbox tabs" />

<Section title="Show tabs" id="tabs" headingId="tabs-heading">
	{#each data.jevAccounts as account (account.id)}
		<SettingRow title={account.displayName ? `${account.displayName} · ${account.email}` : account.email}>
			{#snippet control()}
				<Toggle
					checked={current(account, 'inboxTabs')}
					ariaLabel="Show tabs for {account.email}"
					onChange={(v) => (draft.value[tabsKey(account.id)] = v)}
				/>
			{/snippet}
		</SettingRow>
	{/each}
</Section>

<Section title="Automatic inbox sorting" id="jev" headingId="jev-heading">
	<!-- Each account first: whether it is sorted, and what sorting has done. -->
	{#each data.jevAccounts as account (account.id)}
		<SettingRow
			title={account.email}
			description="{statusText({ jevEnabled: current(account, 'jevEnabled'), inboxTabs: current(account, 'inboxTabs') })}. {outcomeText(account)}."
		>
			{#snippet control()}
				<Toggle
					checked={current(account, 'jevEnabled')}
					ariaLabel="Sort new mail automatically for {account.email}"
					disabled={!configured}
					onChange={(v) => (draft.value[jevKey(account.id)] = v)}
				/>
			{/snippet}
		</SettingRow>
	{/each}
	<!-- Who does the sorting, what it is sent and why, beside the switches. -->
	<div class="px-5 max-md:px-4 py-3 type-settings-description text-text-tertiary" data-sorting-provider>
		{#if data.jev.mode === 'live'}
			<p>
				<span class="text-text-secondary">Sorted by Jev, using TypeSafe (an outside service).</span>
				For each new email in an account that is on: the sender, recipients, subject and the first
				{data.jev.excerptChars.toLocaleString()} characters of the text, sent once to choose a tab.
			</p>
		{:else if data.jev.mode === 'mock'}
			<p class="text-warning">
				Mock mode (JEV_MOCK): tabs are worked out on this server and nothing is sent to TypeSafe.
			</p>
		{:else}
			<p>
				Not set up on this server: set <span class="font-mono text-text-secondary">TYPESAFE_API_KEY</span> to sort with Jev.
				Tabs, pins and your own moves still work.
			</p>
		{/if}
		<p class="mt-1">
			Showing tabs, pins and the mail you move happen on this server. Only sorting asks an outside service.
			How many you moved isn’t a measure of accuracy: mail left where Jev put it may simply not have been looked at.
		</p>
	</div>
</Section>

<!-- Kept, folded away: the full list of what leaves this server. -->
<details class="-mt-4 mb-3 text-[0.8125rem] text-text-tertiary">
	<summary class="cursor-pointer font-semibold hover:text-text transition-colors select-none">What Jev is sent</summary>
	<p class="mt-2 leading-relaxed max-w-prose">
		For each new email in an account you switch on: the sender, every To and Cc address, the subject,
		and the first {data.jev.excerptChars.toLocaleString()} characters of the body as text, with quoted
		replies removed. With them, facts this app works out: whether the sender is in your contacts,
		whether you’ve written to them or in the conversation, whether the email was addressed to you
		directly, its mailing-list, bulk and auto-submitted markers, whether it comes from a no-reply
		address, whether it carries a sign-in code, and where you moved this sender’s mail before. Also,
		while Telegram alerts are on, the question of whether it’s urgent. With spam checks on, for new mail: its authentication results, whether its Reply-To or
		display name points at another domain, up to five domains the body links to (read from its first
		16 KB), and Stalwart’s spam score and rule names. Jev returns only probabilities; the app keeps
		those and the facts, never the email text. TypeSafe says it doesn’t train on customer data; its
		documentation doesn’t say how long requests are kept. Jev starts with mail that arrives from now
		on, and never moves mail you’ve put in a tab.
	</p>
</details>

<!-- Model, rates and tokens: for whoever wants the detail. -->
<details class="mb-8 text-[0.8125rem] text-text-tertiary" data-usage-details>
	<summary class="cursor-pointer font-semibold hover:text-text transition-colors select-none">Usage and model details</summary>
	<dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 max-w-prose">
		<dt>Model</dt>
		<dd class="font-mono text-text-secondary">{data.jev.mode === 'live' ? data.jev.model : data.jev.mode === 'mock' ? 'mock (this server)' : 'none'}</dd>
		<dt>Rate</dt>
		<dd>${data.jev.pricePerMillion} per million input tokens</dd>
		{#each data.jevAccounts as account (account.id)}
			<dt class="truncate">{account.email}</dt>
			<dd>
				{account.month.inputTokens > 0
					? `${formatTokens(account.month.inputTokens)} input tokens this month, about ${formatCost(account.month.costUsd)}`
					: 'No usage this month'}
			</dd>
		{/each}
	</dl>
</details>

<Section title="Pinned senders" id="pinned-senders" headingId="pins-heading" bare>
	{#each data.jevAccounts as account (account.id)}
		{#if data.jevAccounts.length > 1}
			<p class="text-[0.8125rem] font-medium text-text-secondary mt-3 mb-1.5">{account.email}</p>
		{/if}
		{#if account.pins.length > 0 && !current(account, 'inboxTabs')}
			<p class="text-[0.8125rem] text-warning mb-1.5">
				These pins do nothing until Inbox tabs are on for {account.email}.
			</p>
		{/if}
		<div class="rounded-xl border border-border divide-y divide-border mb-2">
			{#each account.pins as pin (pin.sender)}
				<div class="flex items-center gap-2 min-h-12 pl-5 pr-3 max-md:pl-4 max-md:pr-2 py-1.5">
					<span class="flex-1 min-w-0 truncate text-sm text-text">{pin.sender}</span>
					<select
						value={draft.value[pinKey(account.id, pin.sender)] ?? pin.category}
						aria-label="Tab for {pin.sender}"
						onchange={(e) => (draft.value[pinKey(account.id, pin.sender)] = e.currentTarget.value)}
						class="h-8 pl-2.5 bg-transparent border-0 rounded-md text-sm text-text [text-align-last:right] cursor-pointer hover:bg-surface-hover transition-colors"
					>
						{#each INBOX_CATEGORIES as c (c.key)}
							<option value={c.key}>{c.label}</option>
						{/each}
					</select>
					<button
						type="button"
						onclick={() => removePin(account.id, pin.sender)}
						title="Remove pin"
						aria-label="Remove pin for {pin.sender}"
						class="w-8 h-8 flex items-center justify-center rounded-md text-text-tertiary hover:text-danger hover:bg-surface-hover transition-colors cursor-pointer"
					>
						<Icon name="close" size={14} />
					</button>
				</div>
			{/each}
			<!-- A whole address, or @domain for everyone at one. -->
			<form class="flex flex-wrap items-center gap-2 min-h-14 pl-5 pr-3 max-md:pl-4 max-md:pr-2 py-2" onsubmit={(e) => { e.preventDefault(); addPin(account.id); }}>
				<input
					bind:value={newPinSender[account.id]}
					placeholder="sender@example.com or @example.com"
					aria-label="Sender to pin"
					class="flex-1 min-w-[12rem] h-8.5 bg-transparent border border-border rounded-md px-2.5 text-sm text-text placeholder-text-tertiary outline-none focus:border-accent transition-colors"
				/>
				<select
					value={newPinTab[account.id] ?? 'updates'}
					aria-label="Tab"
					onchange={(e) => (newPinTab[account.id] = e.currentTarget.value as InboxCategory)}
					class="h-8 pl-2.5 bg-transparent border-0 rounded-md text-sm text-text cursor-pointer hover:bg-surface-hover transition-colors"
				>
					{#each INBOX_CATEGORIES as c (c.key)}
						<option value={c.key}>{c.label}</option>
					{/each}
				</select>
				<button type="submit" class="btn btn-secondary btn-sm">Pin</button>
			</form>
		</div>
		{#if pinError[account.id]}
			<p class="text-[0.8125rem] text-danger mt-1">{pinError[account.id]}</p>
		{/if}
	{/each}
</Section>

{#if configured && activeAccount}
	<section class="mb-8">
		<JevBackfill accountEmail={activeAccount.email} />

		<div class="mt-4 rounded-xl border border-border p-4" data-sorting-preview>
			<div class="flex flex-wrap items-start gap-x-4 gap-y-3">
				<div class="flex-1 min-w-[12rem]">
					<p class="text-sm font-medium text-text">See where your newest Inbox emails would go</p>
					<p class="text-[0.8125rem] text-text-tertiary mt-0.5">
						A preview only: nothing is moved, and Jev learns nothing from it.
					</p>
				</div>
				{#if !confirming}
					<button
						type="button"
						onclick={() => (confirming = true)}
						disabled={previewing || data.jev.previewCount === 0}
						class="btn btn-secondary btn-sm shrink-0"
					>
						{previewing ? 'Previewing…' : preview ? 'Preview again' : previewLabel(data.jev.previewCount)}
					</button>
				{/if}
			</div>
			{#if confirming}
				<!-- What would be sent, and to whom, before anything is. -->
				<div class="mt-3 rounded-lg border border-border bg-surface-hover/40 p-3 text-[0.8125rem]" role="group" aria-label="Before previewing">
					{#if data.jev.mode === 'live'}
						<p class="text-text">
							This sends your newest {data.jev.previewCount.toLocaleString()} Inbox emails from {activeAccount.email} to TypeSafe, once:
							the sender, recipients, subject and the first {data.jev.excerptChars.toLocaleString()} characters of each.
						</p>
						<p class="text-text-tertiary mt-1">It counts towards this month’s usage. Nothing is moved.</p>
					{:else}
						<p class="text-text">
							Mock mode: your newest {data.jev.previewCount.toLocaleString()} Inbox emails from {activeAccount.email} are judged on this server. Nothing is sent anywhere.
						</p>
					{/if}
					<div class="mt-3 flex gap-2">
						<button type="button" onclick={runPreview} class="btn btn-primary btn-sm">Continue</button>
						<button type="button" onclick={() => (confirming = false)} class="btn btn-secondary btn-sm">Cancel</button>
					</div>
				</div>
			{/if}
			{#if previewError}
				<p class="text-xs text-danger mt-3">{previewError}</p>
			{/if}

			{#if preview}
				<div class="mt-4 grid grid-cols-2 md:grid-cols-4 gap-2">
					{#each INBOX_CATEGORIES as c (c.key)}
						<div class="rounded-lg bg-surface-hover/50 border border-border/60 px-3 py-2">
							<div class="flex items-center gap-1.5 text-xs text-text-secondary">
								<Icon name={CATEGORY_ICON[c.key]} size={14} />
								{c.label}
							</div>
							<div class="text-lg font-semibold text-text tabular-nums mt-0.5">{preview.counts[c.key]}</div>
						</div>
					{/each}
				</div>
				<p class="text-xs text-text-tertiary mt-2" data-preview-summary>
					{preview.total} emails judged{preview.failed > 0 ? `, ${preview.failed} couldn’t be (shown as No answer; Preview again asks about all of them again)` : ''}.
					{#if preview.mock}
						Mock answers: nothing was sent.
					{:else}
						Used {formatTokens(preview.inputTokens)} input tokens (about {formatCost(preview.costUsd)}).
					{/if}
					Low-confidence picks count as Important.
				</p>
				<!-- Applying these picks needs a way to set tabs without teaching Jev
				     that you chose them; until there is one, the preview only shows. -->
				<p class="text-xs text-text-secondary mt-1" data-preview-apply-note>
					Nothing was moved. Applying a preview isn’t available yet: to sort the mail already in your Inbox, use
					“Sort the mail already in your Inbox” above, which asks Jev again as it sorts.
				</p>

				<ul class="mt-3 max-h-96 overflow-y-auto rounded-lg border border-border divide-y divide-border">
					{#each preview.rows as row (row.id)}
						<li class="flex items-center gap-3 px-3 py-2 text-xs">
							<div class="flex-1 min-w-0">
								<p class="truncate text-text">{row.subject}</p>
								<p class="truncate text-text-tertiary">{row.from}</p>
							</div>
							{#if row.error}
								<span class="shrink-0 text-danger" title={row.error}>No answer</span>
							{:else}
								<span
									class="shrink-0 inline-flex items-center gap-1 {row.tab && row.tab !== 'important' ? 'text-text' : 'text-text-secondary'}"
									title="Jev’s pick: {labelOf(row.pick)}, confidence {Math.round((row.confidence ?? 0) * 100)}%"
								>
									{#if row.tab}<Icon name={CATEGORY_ICON[row.tab]} size={12} />{/if}
									{labelOf(row.tab)}
									{#if row.pick && row.pick !== row.tab}
										<!-- Not sure enough to move it: say where Jev leaned. -->
										<span class="text-text-tertiary">· leaned {labelOf(row.pick)}, confidence {Math.round((row.confidence ?? 0) * 100)}%</span>
									{:else}
										<span class="text-text-tertiary tabular-nums">{Math.round((row.confidence ?? 0) * 100)}%</span>
									{/if}
								</span>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</section>
{/if}

<Section title="Spam checks" id="spam-checks" headingId="spam-heading">
	{#each data.jevAccounts as account (account.id)}
		<!-- Said only while it can't be switched on: what has to happen first. -->
		<SettingRow
			title={account.email}
			description={current(account, 'jevEnabled') ? undefined : 'Let Jev read this account’s new mail first.'}
		>
			{#snippet control()}
				<Select
					value={String(draft.value[spamKey(account.id)] ?? account.spamMode)}
					ariaLabel="Spam checks for {account.email}"
					disabled={!configured || !current(account, 'jevEnabled')}
					onchange={(v) => (draft.value[spamKey(account.id)] = v)}
					options={[
						{ value: 'off', label: 'Off' },
						{ value: 'watch', label: 'Watch only' },
						{ value: 'active', label: 'Active' }
					]}
				/>
			{/snippet}
		</SettingRow>
	{/each}
</Section>

<!-- Kept, folded away: Active moves mail, and when it does is the whole
     difference between the two. -->
<details class="-mt-4 mb-8 text-[0.8125rem] text-text-tertiary">
	<summary class="cursor-pointer font-semibold hover:text-text transition-colors select-none">Watch only and Active</summary>
	<ul class="mt-2 list-disc pl-5 space-y-1 leading-relaxed max-w-prose">
		<li>Stalwart’s own filter keeps running; Jev is a second opinion on whether each new email is spam or phishing. Mail in Junk is checked too.</li>
		<li><span class="text-text-secondary">Watch only</span> records Jev’s verdict and shows it beside Stalwart’s; nothing moves.</li>
		<li>
			<span class="text-text-secondary">Active</span> moves mail Jev is at least 90% sure is spam or phishing to Junk — never from
			your contacts or people you’ve written to — warns on anything from 60%, and brings mail back from Junk
			when Jev is very sure it’s fine and its sender passed DMARC. Jev’s moves don’t train Stalwart.
		</li>
	</ul>
</details>

{#each data.jevAccounts as account (account.id)}
	{#if account.isActive && account.spamMode !== 'off'}
		<JevSpamReport />
	{/if}
{/each}
