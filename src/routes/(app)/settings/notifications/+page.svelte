<script lang="ts">
	import { pageTitle } from '$lib/utils/title';
	import { invalidateAll } from '$app/navigation';
	import Icon from '$lib/components/Icon.svelte';
	import PageHeader from '$lib/components/settings/PageHeader.svelte';
	import Section from '$lib/components/settings/Section.svelte';
	import SettingRow from '$lib/components/settings/SettingRow.svelte';
	import { useDraft } from '$lib/settings/draft.svelte';
	import { saveEach, sendJson, type SaveStep } from '$lib/settings/send';
	import Toggle from '$lib/components/settings/Toggle.svelte';
	import { findLabelsParentId, isLabelMailbox, isLabelsParent } from '$lib/types/labels';
	import {
		canNotify,
		currentPushSubscription,
		notificationSupport,
		pushWantedHere,
		setPushWantedHere,
		subscribePush,
		unsubscribePush
	} from '$lib/notifications';
	import { pushProblemText, type PushFailure } from '$lib/notify/push-problem';
	import { relativeTime } from '$lib/devices';
	import { onMount, untrack } from 'svelte';
	import { fetchWithStepUp } from '$lib/auth/step-up';
	import type { LayoutData } from '../$types';
	import { fixFor, urgentState, type AccountReach } from '$lib/telegram/urgent-state';
	import WithPreview from '$lib/components/settings/WithPreview.svelte';
	import { STATE_LABEL, browserChannel, deviceKind, pushChannel, telegramChannel, type ChannelStatus } from '$lib/notify/channels';

	// --- Telegram (the agent's own bot) ---
	type TelegramStatus = {
		configured: boolean;
		linked: boolean;
		username: string | null;
		urgent: boolean;
		paused: boolean;
		confirmInChat: boolean;
		accounts: AccountReach[];
	};
	let telegram = $state<TelegramStatus | null>(null);
	let telegramLink = $state<string | null>(null);
	let telegramError = $state<string | null>(null);
	let testState = $state<'idle' | 'sending' | 'sent'>('idle');

	async function loadTelegram() {
		const res = await fetch('/api/telegram');
		if (!res.ok) return;
		telegram = await res.json();
		// Its switches come in as saved; one already changed here keeps its choice.
		if (telegram?.linked) draft.seed({ telegramUrgent: telegram.urgent, telegramPaused: telegram.paused, telegramConfirm: telegram.confirmInChat });
	}

	async function telegramAction(body: Record<string, unknown>) {
		telegramError = null;
		const res = await fetchWithStepUp('/api/telegram', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		});
		const data = await res.json().catch(() => null);
		if (!res.ok) {
			if (!data?.stepUp) telegramError = data?.message ?? 'That didn’t work';
			return null;
		}
		return data;
	}

	async function linkTelegram() {
		// The chat answers on this browser's clock.
		const data = await telegramAction({ action: 'link', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
		if (data?.url) telegramLink = data.url;
	}

	async function unlinkTelegram() {
		if (await telegramAction({ action: 'unlink' })) {
			telegramLink = null;
			// Its two switches are gone with it, saved or not.
			draft.forget(['telegramUrgent', 'telegramPaused', 'telegramConfirm']);
			await loadTelegram();
		}
	}

	async function testTelegram() {
		testState = 'sending';
		testState = (await telegramAction({ action: 'test' })) ? 'sent' : 'idle';
	}

	onMount(loadTelegram);

	let { data }: { data: LayoutData } = $props();

	type Values = {
		enabled: boolean;
		folders: string[];
		calendarEvents: boolean;
		eventReminders: boolean;
		/** Push on this device, kept on the device. Known once the page has asked the browser. */
		pushHere?: boolean;
		/** Telegram's switches, once it is linked. */
		telegramUrgent?: boolean;
		telegramPaused?: boolean;
		telegramConfirm?: boolean;
	};

	/*
	 * Every switch and choice here waits for Save in the bar at the foot of
	 * the page. What acts at once: asking the browser for permission (it
	 * only shows its prompt in answer to a click), linking and unlinking
	 * Telegram, and its test alert.
	 */
	const draft = useDraft<Values>({
		// What the page opened with; later reloads of `data` leave the form alone.
		initial: untrack(() => ({
			enabled: data.notificationsEnabled,
			// Kept sorted, so ticking a box and unticking it again reads as no change.
			folders: [...data.notificationFolders].sort(),
			calendarEvents: data.notifyCalendarEvents,
			eventReminders: data.notifyEventReminders
		})),
		async persist(changed, all, stored) {
			const steps: SaveStep<Values>[] = [];
			const prefs: Partial<Values> = {};
			for (const key of ['enabled', 'folders', 'calendarEvents', 'eventReminders'] as const) {
				if (changed[key] !== undefined) (prefs as Record<string, unknown>)[key] = changed[key];
			}
			if (Object.keys(prefs).length > 0) {
				steps.push({
					label: 'Notifications',
					values: prefs,
					// The keys are the endpoint's own.
					run: async () => {
						await sendJson('/api/preferences/notifications', prefs);
						await invalidateAll();
					}
				});
			}
			// Switching notifications on or off takes this device along: on
			// subscribes it for push so notifications arrive while the app is
			// closed, off stops them.
			const followsMain = changed.enabled !== undefined;
			if (changed.pushHere !== undefined || followsMain) {
				const wanted = all.pushHere ?? all.enabled;
				steps.push({
					label: 'This device',
					// Whatever this device ended up with.
					values: () => ({ pushHere }),
					run: async () => {
						// Push is extra (without it notifications still show while the
						// app is open), so with the main switch a device that can't take
						// it just reads off; switched on its own, it says so.
						if (!(await setPushHere(wanted)) && !followsMain) {
							// Why, where the browser said: Brave's push service being off reads
							// very differently from a server that didn't answer.
							throw new Error(pushProblemText(pushFailure));
						}
					}
				});
			}
			const flags: { urgent?: boolean; paused?: boolean; confirmInChat?: boolean } = {};
			const telegramValues: Partial<Values> = {};
			if (changed.telegramUrgent !== undefined) flags.urgent = telegramValues.telegramUrgent = changed.telegramUrgent;
			if (changed.telegramPaused !== undefined) flags.paused = telegramValues.telegramPaused = changed.telegramPaused;
			if (changed.telegramConfirm !== undefined) flags.confirmInChat = telegramValues.telegramConfirm = changed.telegramConfirm;
			if (Object.keys(flags).length > 0) {
				steps.push({
					label: 'Telegram',
					values: telegramValues,
					run: async () => {
						await sendJson('/api/telegram', { action: 'set', ...flags }, { stepUp: true });
						await loadTelegram();
					}
				});
			}
			await saveEach(stored, steps);
		}
	});

	// Notifications are on for the account, but each device needs its own
	// permission: on one that hasn't given it (a phone added later), the
	// switch reads off so turning it on asks there.
	let deviceAllowed = $state(true);
	// What this browser can do and has allowed, read without asking it
	// anything (no prompt opens just because the page did).
	let support = $state<'supported' | 'needs-home-screen' | 'unsupported'>('supported');
	let permission = $state<'granted' | 'denied' | 'default'>('default');
	let pushAvailable = $state(true);
	onMount(() => {
		deviceAllowed = canNotify();
		support = notificationSupport();
		permission = typeof Notification !== 'undefined' ? (Notification.permission as typeof permission) : 'default';
		pushAvailable = 'serviceWorker' in navigator && 'PushManager' in window;
	});
	// The rows under the main switch follow it as it is on screen, saved or
	// not, so the folders can be picked before Save.
	const on = $derived(draft.value.enabled && deviceAllowed);

	const STATE_STYLE: Record<string, string> = {
		on: 'text-success border-success/40 bg-success/10',
		off: 'text-text-tertiary border-border',
		blocked: 'text-danger border-danger/40 bg-danger/10',
		paused: 'text-warning border-warning/40 bg-warning/10',
		unavailable: 'text-text-tertiary border-dashed border-border',
		ask: 'text-accent-fg border-accent/40 bg-accent/10'
	};

	let permissionError = $state('');

	/**
	 * Asks this browser for permission, straight from the tap (Safari only
	 * shows the prompt for a user gesture). The message when it can't notify.
	 */
	async function askPermission(): Promise<string | null> {
		const support = notificationSupport();
		if (support !== 'supported') {
			return support === 'needs-home-screen'
				? 'On iPhone and iPad, add Zajel Mail to your Home Screen and turn notifications on there.'
				: 'This browser can’t show notifications.';
		}
		const perm = await Notification.requestPermission();
		if (perm !== 'granted') {
			return 'Browser denied notification permission. Adjust it in your browser settings, then try again.';
		}
		return null;
	}

	// --- Push on this device, and the devices that have it ---
	// Push is what reaches a device while the app is closed. The account
	// switch above is for everyone; each device also has its own, kept on
	// the device, so a phone turned off stays off when the app opens there.
	type PushDevice = { label: string; current: boolean; createdAt: string; lastSentAt: string | null };
	let devices = $state<PushDevice[]>([]);
	/** Whether this device is subscribed now. */
	let pushHere = $state(false);
	let pushError = $state('');
	/** Why the last attempt to subscribe this device failed, when it did. */
	let pushFailure: PushFailure | null = null;

	async function loadDevices() {
		const res = await fetch('/api/push/devices').catch(() => null);
		if (res?.ok) devices = ((await res.json()) as { devices: PushDevice[] }).devices;
	}

	onMount(async () => {
		pushHere = pushWantedHere() && (await currentPushSubscription().catch(() => null)) !== null;
		draft.seed({ pushHere });
		await loadDevices();
	});

	/** Subscribe or unsubscribe this device, remembering the choice here. True when it took. */
	async function setPushHere(next: boolean): Promise<boolean> {
		setPushWantedHere(next);
		pushFailure = null;
		if (next) pushHere = await subscribePush({ onProblem: (failure) => (pushFailure = failure) }).catch(() => false);
		else {
			await unsubscribePush();
			pushHere = false;
		}
		await loadDevices();
		return pushHere === next;
	}

	/** This device's switch waits for Save, but a browser permission it needs is asked for now. */
	async function togglePushHere(next: boolean) {
		pushError = '';
		if (next && !canNotify()) {
			const problem = await askPermission();
			if (problem) {
				pushError = problem;
				return;
			}
			deviceAllowed = true;
		}
		draft.value.pushHere = next;
		pushChosen = true;
	}

	/**
	 * "This device" as it was when the main switch left its saved value, so
	 * that switching it back puts the device back too; and whether the
	 * person set "This device" themselves since, which then stands.
	 */
	let pushBeforeMain: boolean | undefined;
	let pushChosen = false;

	/**
	 * The main switch waits for Save like the rest. Turning it on asks the
	 * browser for permission there and then, as browsers only show their
	 * prompt in answer to a click; refused, nothing changes and the reason
	 * shows beside it. This device follows the switch: on subscribes it for
	 * push, off stops it.
	 */
	async function toggleEnabled(next: boolean) {
		permissionError = '';
		// On for the account but never allowed here, the switch reads off on
		// this device, and turning it on is turning it on here.
		const onHereAlready = deviceAllowed;
		if (next) {
			const problem = await askPermission();
			if (problem) {
				permissionError = problem;
				return;
			}
			deviceAllowed = true;
		}
		// This device goes along only while the main switch differs from what
		// is saved: off to on subscribes it, on to off stops it. Back where it
		// was saved, the device is back to how it was before (or how the
		// person has since set it), so there is nothing to save.
		if (draft.value.enabled === draft.baseline.enabled) {
			pushBeforeMain = draft.value.pushHere;
			pushChosen = false;
		}
		draft.value.enabled = next;
		if (next !== draft.baseline.enabled || (next && !onHereAlready)) draft.value.pushHere = next;
		// (Not known yet when the main switch moved: as saved, once it is.)
		else if (!pushChosen) draft.value.pushHere = pushBeforeMain ?? draft.baseline.pushHere;
	}

	// Each channel's state as it is on screen, saved or not.
	const channels = $derived<{ id: string; title: string; icon: 'device-desktop' | 'device-phone' | 'telegram'; status: ChannelStatus; href?: string }[]>([
		{
			id: 'browser',
			title: 'In this browser',
			icon: 'device-desktop',
			status: browserChannel({ accountOn: draft.value.enabled, support, permission: deviceAllowed ? 'granted' : permission })
		},
		{
			id: 'push',
			title: 'Push to this device',
			icon: 'device-phone',
			status: pushChannel({
				accountOn: draft.value.enabled,
				pushAvailable,
				permission: deviceAllowed ? 'granted' : permission,
				subscribed: (draft.value.pushHere ?? pushHere) && on
			})
		},
		{
			id: 'telegram',
			title: 'Telegram',
			icon: 'telegram',
			status: telegramChannel(
				telegram && {
					configured: telegram.configured,
					linked: !!telegram.linked,
					paused: draft.value.telegramPaused ?? telegram.paused ?? false
				}
			),
			href: telegram?.configured ? '#telegram' : undefined
		}
	]);

	function toggleFolder(id: string, checked: boolean) {
		const next = new Set(draft.value.folders);
		if (checked) next.add(id);
		else next.delete(id);
		draft.value.folders = [...next].sort();
	}

	const labelsParentId = $derived(findLabelsParentId(data.mailboxes));
	const notifiableFolders = $derived(
		data.mailboxes.filter(
			(m) =>
				!isLabelMailbox(m, labelsParentId) &&
				!isLabelsParent(m, labelsParentId) &&
				m.role !== 'drafts' &&
				m.role !== 'sent'
		)
	);
</script>

<svelte:head><title>{pageTitle({ page: 'Notifications', subtitle: 'Settings' })}</title></svelte:head>

<PageHeader title="Notifications" />

<WithPreview label="Example notification" title="Example">
	{#snippet form()}
<!-- Two things decide whether something notifies you: your account's choice
     here, and each device's own permission, which only its browser gives. -->
<Section>
	<SettingRow
		title="Notifications"
		description="For your account, on every device you allow."
		state={permissionError ? 'error' : 'idle'}
		errorMessage={permissionError}
	>
		{#snippet control()}
			<Toggle checked={on} ariaLabel="Enable notifications" onChange={toggleEnabled} />
		{/snippet}
	</SettingRow>

	<!-- Push reaches a device while the app is closed; without it the device
	     only notifies while the app is open on it. -->
	<SettingRow title="Push on this device" state={pushError ? 'error' : 'idle'} errorMessage={pushError}>
		{#snippet control()}
			<Toggle
				checked={(draft.value.pushHere ?? pushHere) && on}
				disabled={!on}
				ariaLabel="This device"
				onChange={togglePushHere}
			/>
		{/snippet}
	</SettingRow>
</Section>

<!-- Where notifications go, and what each way is doing now. -->
<Section title="Where they go" id="channels">
	{#each channels as channel (channel.id)}
		<div class="flex items-center gap-3 min-h-14 px-5 max-md:px-4 py-2.5" data-channel={channel.id} data-state={channel.status.state}>
			<span class="w-8 h-8 shrink-0 rounded-lg grid place-items-center bg-surface-hover text-text-secondary"><Icon name={channel.icon} size={16} /></span>
			<div class="flex-1 min-w-0">
				<p class="type-settings-label text-text">{channel.title}</p>
				<p class="type-settings-description text-text-tertiary mt-0.5">{channel.status.reason}</p>
			</div>
			<span class="shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium {STATE_STYLE[channel.status.state]}">
				{STATE_LABEL[channel.status.state]}
			</span>
			{#if channel.href}
				<a href={channel.href} class="shrink-0 text-xs text-accent-fg">Settings</a>
			{/if}
		</div>
	{/each}
</Section>
	{/snippet}
	{#snippet preview()}
		<!-- Drawn here, made up: nothing is sent and the browser isn't asked. -->
		<div class="rounded-xl border border-border bg-bg p-3 shadow-[var(--shadow-floating)]">
			<div class="flex items-start gap-3">
				<span class="w-8 h-8 shrink-0 rounded-lg bg-accent grid place-items-center text-white text-xs font-bold" aria-hidden="true">Z</span>
				<div class="min-w-0">
					<p class="text-xs text-text-tertiary">Zajel Mail · now</p>
					<p class="text-sm font-semibold text-text truncate">Mira Sato</p>
					<p class="text-[0.8125rem] text-text-secondary leading-snug">Design review notes — The two open questions are the empty state and…</p>
				</div>
			</div>
		</div>
		<p class="mt-3 text-[0.8125rem] text-text-tertiary leading-relaxed">
			New mail in the folders you tick, and calendar changes and reminders if they’re on, arrive like this on each device you allow. Telegram carries urgent mail when Jev is sorting.
		</p>
		<p class="mt-2 text-2xs text-text-tertiary">Example only. Nothing is sent.</p>
	{/snippet}
</WithPreview>

{#if devices.length > 0}
	<!-- Each browser that turned push on. This one is named only when the
	     server knows it is (the subscription belongs to this session). -->
	<Section title="Devices receiving push">
		{#each devices as d}
			{@const kind = deviceKind(d.label)}
			<div class="flex items-center gap-3 min-h-14 px-5 max-md:px-4 py-2.5" data-device={d.label}>
				<span class="w-8 h-8 shrink-0 rounded-lg grid place-items-center bg-surface-hover text-text-secondary" aria-hidden="true">
					<Icon name={kind === 'phone' ? 'device-phone' : 'device-desktop'} size={16} />
				</span>
				<div class="flex-1 min-w-0">
					<p class="type-settings-label text-text truncate">{d.label}{d.current ? ' · This device' : ''}</p>
					<p class="type-settings-description text-text-tertiary mt-0.5">
						{d.lastSentAt ? `Last notification ${relativeTime(d.lastSentAt)}` : 'No notification sent yet'} · turned on {relativeTime(d.createdAt)}
					</p>
				</div>
				<span class="shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium {STATE_STYLE.on}">Receiving push</span>
			</div>
		{/each}
		<p class="px-5 max-md:px-4 py-2.5 type-settings-description text-text-tertiary">
			To stop push on another device, turn off “Push on this device” there.
		</p>
	</Section>
{/if}

<Section title="Folders">
	{#each notifiableFolders as mb (mb.id)}
		<label class="flex items-center gap-3 min-h-12 px-5 max-md:px-4 py-2 cursor-pointer first:rounded-t-xl last:rounded-b-xl hover:bg-surface-hover transition-colors">
			<span class="text-sm text-text flex-1 truncate">{mb.name}</span>
			{#if mb.unreadEmails > 0}
				<span class="text-[0.8125rem] text-text-tertiary tabular-nums">{mb.unreadEmails}</span>
			{/if}
			<input
				type="checkbox"
				disabled={!on}
				checked={draft.value.folders.includes(mb.id)}
				onchange={(e) => toggleFolder(mb.id, (e.currentTarget as HTMLInputElement).checked)}
				class="w-4 h-4 rounded-md border-border accent-accent cursor-pointer disabled:cursor-not-allowed"
			/>
		</label>
	{/each}
</Section>

<Section title="Calendar" id="calendar">
	<SettingRow title="New and updated events">
		{#snippet control()}
			<Toggle
				checked={draft.value.calendarEvents && on}
				disabled={!on}
				ariaLabel="New & updated events"
				onChange={(next) => (draft.value.calendarEvents = next)}
			/>
		{/snippet}
	</SettingRow>

	<SettingRow title="Event reminders">
		{#snippet control()}
			<Toggle
				checked={draft.value.eventReminders && on}
				disabled={!on}
				ariaLabel="Event reminders"
				onChange={(next) => (draft.value.eventReminders = next)}
			/>
		{/snippet}
	</SettingRow>
</Section>

{#if telegram?.configured}
	{#if telegramError}
		<div class="bg-danger/10 border border-danger/20 text-danger text-sm rounded-lg px-3 py-2 mb-2">{telegramError}</div>
	{/if}

	<Section title="Telegram" id="telegram">
		{#if telegram.linked}
			<SettingRow title={telegram.username ? `@${telegram.username}` : 'Linked'}>
				{#snippet control()}
					<button type="button" onclick={unlinkTelegram} class="btn btn-ghost btn-sm hover:text-danger">Unlink</button>
				{/snippet}
			</SettingRow>
			<!-- Jev decides what is urgent, so the switch is off while it reads no
			     account; with several accounts, the ones it skips are listed. -->
			{@const urgent = urgentState(telegram.accounts, draft.value.telegramUrgent ?? telegram.urgent)}
			{@const only = telegram.accounts.length === 1 ? urgent.skipped[0] : undefined}
			<SettingRow title="Urgent mail">
				{#snippet control()}
					{#if only?.blocked}
						<a href={fixFor(only.blocked).href} class="btn btn-secondary btn-sm">{fixFor(only.blocked).label}</a>
					{/if}
					<Toggle
						checked={urgent.checked}
						disabled={urgent.disabled}
						ariaLabel="Urgent mail"
						onChange={(next) => (draft.value.telegramUrgent = next)}
					/>
				{/snippet}
			</SettingRow>
			{#if telegram.accounts.length > 1}
				{#each urgent.skipped as account (account.email)}
					<SettingRow title={account.email}>
						{#snippet control()}
							{#if account.blocked}
								<a href={fixFor(account.blocked).href} class="btn btn-secondary btn-sm">{fixFor(account.blocked).label}</a>
							{/if}
							<Toggle checked={false} disabled ariaLabel="Urgent mail for {account.email}" />
						{/snippet}
					</SettingRow>
				{/each}
			{/if}
			<!-- Pauses the urgent-mail alerts; the chat itself stays open. -->
			<SettingRow title="Paused">
				{#snippet control()}
					<Toggle
						checked={draft.value.telegramPaused ?? telegram!.paused}
						ariaLabel="Paused"
						onChange={(next) => (draft.value.telegramPaused = next)}
					/>
				{/snippet}
			</SettingRow>
			<!-- Kept: who can then send for you is not something its name says. -->
			<SettingRow
				title="Confirm from Telegram"
				description="What Zajel prepares in the chat can be sent from there. Anyone holding your unlocked Telegram could send it."
			>
				{#snippet control()}
					<Toggle
						checked={draft.value.telegramConfirm ?? telegram!.confirmInChat}
						ariaLabel="Confirm from Telegram"
						onChange={(next) => (draft.value.telegramConfirm = next)}
					/>
				{/snippet}
			</SettingRow>
			<SettingRow title="Test alert">
				{#snippet control()}
					{#if testState === 'sent'}
						<span class="text-[0.8125rem] text-success">Sent</span>
					{/if}
					<button type="button" onclick={testTelegram} disabled={testState === 'sending'} class="btn btn-secondary btn-sm">
						{testState === 'sending' ? 'Sending…' : 'Send'}
					</button>
				{/snippet}
			</SettingRow>
		{:else if telegramLink}
			<SettingRow title="Open in Telegram">
				{#snippet control()}
					<a href={telegramLink} target="_blank" rel="noreferrer" class="btn btn-primary btn-sm">Open</a>
				{/snippet}
			</SettingRow>
		{:else}
			<SettingRow title="Link Telegram">
				{#snippet control()}
					<button type="button" onclick={linkTelegram} class="btn btn-secondary btn-sm">Link</button>
				{/snippet}
			</SettingRow>
		{/if}
	</Section>
{/if}
