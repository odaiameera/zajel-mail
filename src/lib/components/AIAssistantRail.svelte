<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { fetchWithStepUp } from '$lib/auth/step-up';
	import { afterScheduling, type ScheduledSend } from '$lib/stores/outbox';
	import type { ComposeData } from '$lib/stores/compose';
	import { tick, untrack } from 'svelte';
	import { page } from '$app/state';
	import { CONTEXT_LABEL, contextOf, suggestionsFor } from '$lib/assistant/suggestions';

	type AgentAction =
		| 'chat'
		| 'summarize_today'
		| 'calendar_tomorrow'
		| 'summarize_current'
		| 'propose_task'
		| 'propose_event';
	type TaskProvider = 'todoist' | 'linear' | 'notion' | 'webhook';

	type SessionSummary = {
		id: string;
		title: string;
		createdAt: number;
		updatedAt: number;
		messageCount: number;
	};

	type CalendarProposal = {
		action: 'create' | 'delete';
		summary: string;
		event: {
			title: string;
			start: string;
			end: string;
			allDay: boolean;
			timeZone: string;
			location: string;
			description: string;
			calendarId: string | null;
		} | null;
		target: { id: string; title: string; start: string } | null;
	};

	type TaskProposal = {
		title: string;
		description: string;
		dueDate: string | null;
		destination: 'todoist' | 'linear' | 'notion' | null;
	};

	/** Something the agent prepared that only runs on a click (sending, invitations, deletes). */
	type PendingCard = {
		id: string;
		kind: string;
		label: string;
		title: string;
		lines: string[];
		body: string | null;
		confirmLabel: string;
		danger: boolean;
		state?: 'working' | 'done' | 'cancelled' | 'failed';
	};

	type ChatMessage = {
		id: string;
		role: 'assistant' | 'user';
		content: string;
		/** Sanitised HTML for assistant replies; plain `content` is the fallback. */
		html?: string;
		/** Changes the agent made this turn (reversible ones). */
		done?: string[];
		pending?: PendingCard[];
		proposal?: TaskProposal;
		taskProviders?: TaskProvider[];
		selectedProvider?: TaskProvider;
		taskStatus?: 'creating' | 'created' | 'failed';
		calendarProposal?: CalendarProposal;
		calendarStatus?: 'applying' | 'applied' | 'failed';
		link?: string;
	};

	/** A session as the server keeps it, with the cards still waiting for a click. */
	type StoredSession = {
		messages?: { id: string; role: 'user' | 'assistant'; content: string; html: string }[];
		pending?: PendingCard[];
		/** A turn is still running in it. */
		running?: boolean;
		error?: string;
	};

	const LOST_REPLY = 'The connection dropped before the reply arrived';
	// How long to wait for a turn whose reply never arrived: longer than a turn
	// can run.
	const FOLLOW_MS = 200_000;

	let {
		open,
		aiEnabled,
		currentEmailId = null,
		onClose
	}: {
		open: boolean;
		aiEnabled: boolean;
		currentEmailId?: string | null;
		onClose: () => void;
	} = $props();

	let input = $state('');
	let busy = $state(false);
	let error = $state('');
	let scrollEl = $state<HTMLDivElement | undefined>(undefined);
	let sequence = 0;
	// Bumped to call off a wait for a running turn (see followTurn).
	let following = 0;

	/**
	 * The server owns the transcript. This is null until the first message is
	 * sent, which is when the server creates the session and names it.
	 */
	let conversationId = $state<string | null>(null);
	let sessions = $state<SessionSummary[]>([]);
	let historyOpen = $state(false);
	let loadingHistory = $state(false);
	let retentionDays = $state(7);
	let messages = $state<ChatMessage[]>([]);

	const hasConversation = $derived(messages.some((message) => message.role === 'user'));

	// Starting points for an empty conversation, shown as chips above the
	// field: for where you are (the Inbox, the open message, the calendar),
	// and only what the assistant can do. Nothing is sent until one is chosen.
	const context = $derived(contextOf(page.url?.pathname ?? '/', !!currentEmailId));
	const suggestions = $derived(suggestionsFor(context));

	// Another mail account: what was asked and answered for the last one
	// doesn't carry over. The panel starts a new conversation (the old one
	// stays in History).
	let accountSeen: string | null | undefined;
	$effect(() => {
		const account = (page.data?.activeAccountId as string | null | undefined) ?? null;
		untrack(() => {
			if (accountSeen !== undefined && account !== accountSeen) startNewChat();
			accountSeen = account;
		});
	});

	function id(): string {
		sequence += 1;
		return `agent-${Date.now()}-${sequence}`;
	}

	function dayRange(offset: number): { start: string; end: string } {
		const start = new Date();
		start.setHours(0, 0, 0, 0);
		start.setDate(start.getDate() + offset);
		const end = new Date(start);
		end.setDate(end.getDate() + 1);
		return { start: start.toISOString(), end: end.toISOString() };
	}

	async function scrollToLatest() {
		await tick();
		scrollEl?.scrollTo({ top: scrollEl.scrollHeight, behavior: 'smooth' });
	}

	function relativeTime(timestamp: number): string {
		const minutes = Math.round((Date.now() - timestamp) / 60_000);
		if (minutes < 1) return 'just now';
		if (minutes < 60) return `${minutes}m ago`;
		const hours = Math.round(minutes / 60);
		if (hours < 24) return `${hours}h ago`;
		return `${Math.round(hours / 24)}d ago`;
	}

	async function loadSessions() {
		loadingHistory = true;
		try {
			const response = await fetch('/api/ai/conversations');
			const data = (await response.json().catch(() => null)) as {
				conversations?: SessionSummary[];
				retentionDays?: number;
			} | null;
			if (response.ok) {
				sessions = data?.conversations ?? [];
				retentionDays = data?.retentionDays ?? retentionDays;
			}
		} catch {
			// A history list that will not load should not break the chat
			// itself; the panel just shows no past sessions.
		} finally {
			loadingHistory = false;
		}
	}

	function startNewChat() {
		following += 1;
		conversationId = null;
		historyOpen = false;
		error = '';
		messages = [];
	}

	async function fetchSession(sessionId: string): Promise<StoredSession> {
		const response = await fetch(`/api/ai/conversations/${encodeURIComponent(sessionId)}`);
		const data = (await response.json().catch(() => null)) as StoredSession | null;
		if (!response.ok) throw new Error(data?.error ?? 'That conversation could not be opened');
		return data ?? {};
	}

	function showSession(sessionId: string, data: StoredSession) {
		conversationId = sessionId;
		messages = (data.messages ?? []).map((message) => ({
			id: message.id,
			role: message.role,
			content: message.content,
			html: message.html || undefined
		}));
		// Cards go under the latest reply, whichever turn proposed them.
		const pending = data.pending ?? [];
		if (!pending.length) return;
		const last = messages.findLastIndex((message) => message.role === 'assistant');
		if (last >= 0) messages[last] = { ...messages[last], pending };
		else messages = [...messages, { id: id(), role: 'assistant', content: '', pending }];
	}

	/**
	 * Wait while the server is still running a turn in this session, then show
	 * the session as stored, cards included. The turn carries on when the
	 * browser loses its reply, and is saved when it ends. Null when the user
	 * moved on first, or it never ended.
	 */
	async function followTurn(sessionId: string): Promise<StoredSession | null> {
		const ticket = ++following;
		const until = Date.now() + FOLLOW_MS;
		// Offline, or the server unreachable: say so soon rather than after
		// the whole wait.
		let misses = 0;
		while (Date.now() < until && misses < 3) {
			if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
			await new Promise((resolve) => setTimeout(resolve, 4_000));
			if (ticket !== following || conversationId !== sessionId) return null;
			const data = await fetchSession(sessionId).catch(() => null);
			if (ticket !== following) return null;
			if (!data) {
				misses += 1;
				continue;
			}
			misses = 0;
			if (!data.running) {
				showSession(sessionId, data);
				return data;
			}
		}
		return null;
	}

	async function openSession(sessionId: string) {
		// Any reply still on its way belongs to the session being left.
		following += 1;
		historyOpen = false;
		error = '';
		busy = true;
		try {
			const data = await fetchSession(sessionId);
			showSession(sessionId, data);
			// A turn still running here (from another tab, or one whose reply
			// this panel lost) shows once it ends.
			if (data.running) {
				await scrollToLatest();
				await followTurn(sessionId);
			}
		} catch (err) {
			error = err instanceof Error ? err.message : 'That conversation could not be opened';
		} finally {
			busy = false;
			await scrollToLatest();
		}
	}

	async function removeSession(sessionId: string) {
		try {
			const response = await fetch(`/api/ai/conversations/${encodeURIComponent(sessionId)}`, {
				method: 'DELETE'
			});
			if (!response.ok) return;
			sessions = sessions.filter((session) => session.id !== sessionId);
			// Deleting the open session leaves the panel showing a transcript
			// that no longer exists, so reset to a fresh one.
			if (conversationId === sessionId) startNewChat();
		} catch {
			// Leave the row in place; a retry is one click away.
		}
	}

	// Refresh the session list whenever the panel is opened, so it reflects
	// conversations held in another tab or on another device.
	$effect(() => {
		if (open) void loadSessions();
	});

	async function ask(action: AgentAction, suggestedPrompt?: string) {
		const prompt = (suggestedPrompt ?? input).trim();
		if (busy || !prompt) return;

		messages = [...messages, { id: id(), role: 'user', content: prompt }];
		input = '';
		busy = true;
		error = '';
		// The reply belongs to the session as it is now. Should the user have
		// moved to another one by the time it arrives (History and New are
		// disabled while busy, but a deleted session resets the panel), it
		// stays where the server saved it instead of landing here.
		const ticket = ++following;
		await scrollToLatest();

		const today = dayRange(0);
		const tomorrow = dayRange(1);

		// The reply never arrived, though the turn may well be running.
		let lost = false;
		// How many messages the session held before this turn, from the server.
		let turnBase: number | null = null;
		try {
			const response = await fetch('/api/ai/agent', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action,
					message: prompt,
					// The transcript itself lives on the server; this only says
					// which one to continue.
					conversationId,
					currentEmailId,
					timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
					todayStart: today.start,
					todayEnd: today.end,
					tomorrowStart: tomorrow.start,
					tomorrowEnd: tomorrow.end
				})
			}).catch(() => {
				lost = true;
				throw new Error(LOST_REPLY);
			});
			if (ticket !== following) return;
			// Sent ahead of the reply, so a reply cut off half way still says
			// which session the turn is in, new ones included.
			conversationId = response.headers.get('X-Conversation-Id') ?? conversationId;
			const base = Number(response.headers.get('X-Turn-Base') ?? NaN);
			if (Number.isInteger(base)) turnBase = base;
			const data = (await response.json().catch(() => null)) as {
				message?: string;
				html?: string;
				conversationId?: string;
				error?: string;
				taskProposal?: TaskProposal;
				taskProviders?: TaskProvider[];
				calendarProposal?: CalendarProposal;
				done?: string[];
				pending?: PendingCard[];
			} | null;
			if (ticket !== following) return;
			if (!response.ok || !data?.message) {
				// No JSON at all means the reply was cut off, or something in
				// front of the app answered (a proxy timeout, a refused request),
				// so name the status. Only a refused request stops the turn.
				const timedOut = response.status === 504 || response.status === 524;
				lost = !data && (response.ok || timedOut);
				throw new Error(
					data?.error ??
						(lost && response.ok
							? LOST_REPLY
							: timedOut
								? 'The assistant took too long to respond'
								: `The mail agent could not answer (HTTP ${response.status})`)
				);
			}
			const providers = data.taskProviders ?? [];
			const preferred = data.taskProposal?.destination ?? undefined;
			const selectedProvider =
				preferred && providers.includes(preferred) ? preferred : providers[0];
			// The first reply is what creates the session, so adopt the id the
			// server assigned and refresh the list it now appears in.
			if (data.conversationId && data.conversationId !== conversationId) {
				conversationId = data.conversationId;
			}
			messages = [
				...messages,
				{
					id: id(),
					role: 'assistant',
					content: data.message,
					html: data.html,
					proposal: data.taskProposal,
					calendarProposal: data.calendarProposal,
					taskProviders: providers,
					selectedProvider,
					done: data.done,
					pending: data.pending
				}
			];
			void loadSessions();
		} catch (err) {
			if (ticket !== following) return;
			const reason = err instanceof Error ? err.message : 'The mail agent could not answer';
			const sessionId = conversationId;
			const landed = lost && sessionId ? await followTurn(sessionId) : null;
			// The turn saves its question and reply together, so they end the
			// stored session when it got through.
			const stored = landed?.messages ?? [];
			// The same words as an earlier question ("Yes") aren't proof: the
			// session must also have grown by this turn's two messages.
			const grew = turnBase === null || stored.length >= turnBase + 2;
			const answered = grew && stored.at(-1)?.role === 'assistant' && stored.at(-2)?.content === prompt;
			if (landed) void loadSessions();
			// Not over a chat the user has moved on to meanwhile.
			if (!answered && conversationId === sessionId) error = reason;
		} finally {
			busy = false;
			await scrollToLatest();
		}
	}

	/**
	 * Apply a calendar change. Nothing reaches the calendar until this runs,
	 * and it only runs from the button below the proposal.
	 */
	async function confirmCalendar(messageId: string, proposal: CalendarProposal) {
		messages = messages.map((message) =>
			message.id === messageId ? { ...message, calendarStatus: 'applying' } : message
		);
		error = '';
		try {
			const response = await fetch('/api/ai/calendar', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					confirmed: true,
					proposal,
					timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
				})
			});
			const data = (await response.json().catch(() => null)) as {
				message?: string;
				error?: string;
			} | null;
			if (!response.ok) throw new Error(data?.error ?? 'The calendar change failed');

			messages = messages.map((message) =>
				message.id === messageId ? { ...message, calendarStatus: 'applied' } : message
			);
			messages = [
				...messages,
				{ id: id(), role: 'assistant', content: data?.message ?? 'Calendar updated.' }
			];
		} catch (err) {
			messages = messages.map((message) =>
				message.id === messageId ? { ...message, calendarStatus: 'failed' } : message
			);
			error = err instanceof Error ? err.message : 'The calendar change failed';
		} finally {
			await scrollToLatest();
		}
	}

	/** Send or drop something the agent prepared. Only these buttons reach it. */
	async function decidePending(messageId: string, actionId: string, decision: 'confirm' | 'cancel') {
		const setState = (state: PendingCard['state']) => {
			messages = messages.map((message) =>
				message.id === messageId
					? { ...message, pending: message.pending?.map((p) => (p.id === actionId ? { ...p, state } : p)) }
					: message
			);
		};
		setState('working');
		error = '';
		try {
			const response = await fetchWithStepUp(`/api/ai/actions/${encodeURIComponent(actionId)}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ decision })
			});
			const data = (await response.json().catch(() => null)) as {
				message?: string;
				error?: string;
				scheduled?: ScheduledSend;
				restore?: Omit<ComposeData, 'bcc'>;
			} | null;
			if (!response.ok) throw new Error(data?.error ?? 'That didn’t work');
			setState(decision === 'confirm' ? 'done' : 'cancelled');
			// Held for Undo send, as the composer's own sends are: the same
			// Sending… toast, and Undo opens it in the composer.
			if (data?.scheduled && data.restore) afterScheduling(data.scheduled, { ...data.restore, bcc: '' });
		} catch (err) {
			setState('failed');
			error = err instanceof Error ? err.message : 'That didn’t work';
		}
	}

	function selectProvider(messageId: string, provider: TaskProvider) {
		messages = messages.map((message) =>
			message.id === messageId ? { ...message, selectedProvider: provider } : message
		);
	}

	function providerLabel(provider: TaskProvider): string {
		if (provider === 'webhook') return 'Webhook';
		return provider[0].toUpperCase() + provider.slice(1);
	}

	async function createTask(messageId: string, proposal: TaskProposal, provider: TaskProvider) {
		messages = messages.map((message) =>
			message.id === messageId ? { ...message, taskStatus: 'creating' } : message
		);
		error = '';
		try {
			const response = await fetch('/api/ai/tasks', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ confirmed: true, task: proposal, provider })
			});
			const data = (await response.json().catch(() => null)) as {
				message?: string;
				error?: string;
				url?: string;
			} | null;
			if (!response.ok) throw new Error(data?.error ?? 'The task could not be created');
			messages = messages.map((message) =>
				message.id === messageId ? { ...message, taskStatus: 'created' } : message
			);
			messages = [
				...messages,
				{
					id: id(),
					role: 'assistant',
					content: data?.message ?? 'Task created.',
					// Only a web address becomes a link: the task app's answer is
					// not ours to trust with a javascript: one.
					link: data?.url && /^https?:\/\//i.test(data.url) ? data.url : undefined
				}
			];
		} catch (err) {
			messages = messages.map((message) =>
				message.id === messageId ? { ...message, taskStatus: 'failed' } : message
			);
			error = err instanceof Error ? err.message : 'The task could not be created';
		} finally {
			await scrollToLatest();
		}
	}
</script>

<!--
	A card that opens above the bottom-right corner buttons (CornerActions),
	in the composer popup's style; on phones it fills the space between the
	header and the tab bar.

	z-[35] clears in-pane dropdowns (z-30) while staying under the composer
	backdrop (z-40). While closed, `pointer-events-none` and `inert` let clicks
	and focus reach whatever it covers.
-->
<aside
	aria-label="Zajel"
	aria-hidden={!open}
	inert={!open}
	class="fixed z-[35] overflow-hidden bg-bg origin-bottom-right transition-[opacity,transform] will-change-[opacity,transform]
		md:right-[var(--corner-window-right)] md:bottom-[var(--corner-window-bottom)] md:w-[var(--corner-window-width)] md:max-w-[calc(100vw-96px)] md:h-[var(--corner-window-height)] md:rounded-xl md:border md:border-border md:shadow-[0_16px_48px_rgba(0,0,0,0.5)]
		max-md:inset-x-0 max-md:top-[calc(3.5rem+env(safe-area-inset-top))] max-md:bottom-[calc(3.5rem+env(safe-area-inset-bottom)-var(--app-under))] max-md:border-t max-md:border-border
		{open
			? 'opacity-100 scale-100 duration-[var(--duration-assistant)] ease-[var(--ease-enter)]'
			: 'opacity-0 scale-95 pointer-events-none duration-[var(--duration-control)] ease-[var(--ease-exit)]'}"
>
	<div class="flex h-full min-h-0 flex-col">
		<header class="flex h-12 shrink-0 items-center gap-2 border-b border-border px-4">
			<div class="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent-fg">
				<!-- Same mark as the corner button that opens it: one feature, one symbol. -->
				<Icon name="assistant" size={20} />
				<span class="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border-2 border-surface {aiEnabled ? 'bg-success' : 'bg-text-tertiary'}"></span>
			</div>
			<h2 class="min-w-0 flex-1 truncate text-sm font-semibold text-text">Zajel</h2>
			<!--
				Separates the panel's identity from its controls. The drawer now
				shares the reading pane's background, so grouping inside the
				header has to come from a rule rather than a change of shade.
			-->
			<span class="mx-0.5 h-5 w-px shrink-0 bg-border" aria-hidden="true"></span>
			<button
				type="button"
				onclick={startNewChat}
				disabled={busy}
				class="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-text-tertiary transition-colors hover:bg-surface-hover hover:text-text disabled:cursor-default disabled:opacity-50"
				aria-label="New conversation"
				title="New conversation"
			>
				<Icon name="add" size={16} />
			</button>
			<button
				type="button"
				onclick={() => { historyOpen = !historyOpen; }}
				disabled={busy}
				class="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-surface-hover hover:text-text disabled:cursor-default disabled:opacity-50 {historyOpen ? 'bg-surface-hover text-text' : 'text-text-tertiary'}"
				aria-label="Conversation history"
				aria-pressed={historyOpen}
				title="Conversation history"
			>
				<Icon name="history" size={16} />
			</button>
			<button type="button" onclick={onClose} class="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-text-tertiary transition-colors hover:bg-surface-hover hover:text-text" aria-label="Close Zajel">
				<Icon name="close" size={16} />
			</button>
		</header>

		{#if historyOpen}
			<div class="min-h-0 flex-1 overflow-y-auto px-3 py-3">
				<p class="px-1 pb-2 text-2xs text-text-tertiary">
					Conversations are kept for {retentionDays} days.
				</p>

				{#if loadingHistory && !sessions.length}
					<p class="px-1 text-xs text-text-tertiary">Loading…</p>
				{:else if !sessions.length}
					<p class="px-1 text-xs text-text-tertiary">No past conversations yet.</p>
				{:else}
					<ul class="space-y-1">
						{#each sessions as session (session.id)}
							<li class="group flex items-center gap-1 rounded-lg {session.id === conversationId ? 'bg-surface-hover' : 'hover:bg-surface-hover'}">
								<button
									type="button"
									onclick={() => openSession(session.id)}
									disabled={busy}
									class="min-w-0 flex-1 cursor-pointer px-2.5 py-2 text-left disabled:cursor-default"
								>
									<span class="block truncate text-xs font-medium text-text">{session.title}</span>
									<span class="block text-2xs text-text-tertiary">
										{relativeTime(session.updatedAt)} · {session.messageCount} message{session.messageCount === 1 ? '' : 's'}
									</span>
								</button>
								<button
									type="button"
									onclick={() => removeSession(session.id)}
									disabled={busy}
									class="mr-1.5 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-tertiary opacity-0 transition-opacity hover:text-danger focus:opacity-100 group-hover:opacity-100 disabled:cursor-default"
									aria-label="Delete conversation {session.title}"
								>
									<Icon name="delete" size={14} />
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		{:else}
		<div bind:this={scrollEl} class="min-h-0 flex-1 flex flex-col space-y-4 overflow-y-auto px-4 py-4">
			{#each messages as message (message.id)}
				<div class="flex {message.role === 'user' ? 'justify-end' : 'justify-start'}">
					<div class="max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-5
						{message.role === 'user'
							? 'rounded-br-md bg-accent text-white'
							: 'rounded-bl-md border border-border bg-surface text-text'}">
						{#if message.html}
							<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitised on the server by renderAgentMarkdown; src/lib/server/ai/markdown.ts has the allowlist -->
							<div class="agent-markdown">{@html message.html}</div>
						{:else}
							<p class="whitespace-pre-wrap">{message.content}</p>
						{/if}
						{#if message.link}
							<a href={message.link} target="_blank" rel="noreferrer" class="mt-2 inline-flex text-xs font-medium text-accent-fg hover:underline">Open task &nearr;</a>
						{/if}
						{#if message.done?.length}
							<ul class="mt-2 space-y-1">
								{#each message.done as change, i (i)}
									<li class="flex items-start gap-1.5 text-xs text-text-secondary">
										<Icon name="check" size={12} class="mt-0.5 shrink-0 text-accent-fg" />
										<span>{change}</span>
									</li>
								{/each}
							</ul>
						{/if}
						{#each message.pending ?? [] as card (card.id)}
							<!-- Shows exactly what will run; nothing happens until the button. -->
							<div class="mt-3 rounded-xl border p-3 text-text {card.danger ? 'border-danger/40 bg-danger/5' : 'border-border bg-bg'}">
								<p class="text-3xs font-semibold uppercase tracking-wider {card.danger ? 'text-danger' : 'text-accent-fg'}">{card.label}</p>
								<p class="mt-1 font-medium">{card.title}</p>
								{#each card.lines as line, i (i)}
									<p class="mt-0.5 text-xs text-text-secondary">{line}</p>
								{/each}
								{#if card.body}
									<p class="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap text-xs text-text-secondary">{card.body}</p>
								{/if}
								{#if card.state === 'done'}
									<p class="mt-3 text-xs font-medium text-accent-fg">Done</p>
								{:else if card.state === 'cancelled'}
									<p class="mt-3 text-xs text-text-tertiary">Cancelled</p>
								{:else}
									<div class="mt-3 flex gap-2">
										<button
											type="button"
											disabled={card.state === 'working'}
											onclick={() => decidePending(message.id, card.id, 'confirm')}
											class="btn btn-sm flex-1 {card.danger ? 'btn-danger-solid' : 'btn-primary'}"
										>
											{card.state === 'working' ? 'Working…' : card.state === 'failed' ? 'Try again' : card.confirmLabel}
										</button>
										<button
											type="button"
											disabled={card.state === 'working'}
											onclick={() => decidePending(message.id, card.id, 'cancel')}
											class="btn btn-ghost btn-sm"
										>
											Cancel
										</button>
									</div>
								{/if}
							</div>
						{/each}
						{#if message.calendarProposal}
							<!--
								A delete is irreversible, so the card names the event and
								its date rather than saying "this event". The button is
								the only path to /api/ai/calendar.
							-->
							<div class="mt-3 rounded-xl border p-3 text-text {message.calendarProposal.action === 'delete' ? 'border-danger/40 bg-danger/5' : 'border-border bg-bg'}">
								<p class="text-3xs font-semibold uppercase tracking-wider {message.calendarProposal.action === 'delete' ? 'text-danger' : 'text-accent-fg'}">
									{message.calendarProposal.action === 'delete' ? 'Delete event' : 'New event'}
								</p>

								{#if message.calendarProposal.action === 'delete' && message.calendarProposal.target}
									<p class="mt-1 font-medium">{message.calendarProposal.target.title}</p>
									<p class="mt-1 text-xs text-text-secondary">{message.calendarProposal.target.start}</p>
									<p class="mt-2 text-2xs text-danger">This cannot be undone.</p>
								{:else if message.calendarProposal.event}
									<p class="mt-1 font-medium">{message.calendarProposal.event.title}</p>
									<p class="mt-1 text-xs text-text-secondary">
										{message.calendarProposal.event.allDay
											? `${message.calendarProposal.event.start} · all day`
											: `${message.calendarProposal.event.start.slice(0, 10)} · ${message.calendarProposal.event.start.slice(11)}–${message.calendarProposal.event.end.slice(11)}`}
									</p>
									{#if message.calendarProposal.event.location}
										<p class="mt-1 text-xs text-text-tertiary">{message.calendarProposal.event.location}</p>
									{/if}
								{/if}

								<button
									type="button"
									disabled={message.calendarStatus === 'applying' || message.calendarStatus === 'applied'}
									onclick={() => confirmCalendar(message.id, message.calendarProposal!)}
									class="btn btn-sm mt-3 w-full {message.calendarProposal.action === 'delete' ? 'btn-danger-solid' : 'btn-primary'}"
								>
									{message.calendarStatus === 'applying'
										? 'Working…'
										: message.calendarStatus === 'applied'
											? 'Done'
											: message.calendarStatus === 'failed'
												? 'Try again'
												: message.calendarProposal.action === 'delete'
													? 'Delete from calendar'
													: 'Add to calendar'}
								</button>
							</div>
						{/if}
						{#if message.proposal}
							<div class="mt-3 rounded-xl border border-border bg-bg p-3 text-text">
								<p class="text-3xs font-semibold uppercase tracking-wider text-accent-fg">Task proposal</p>
								<p class="mt-1 font-medium">{message.proposal.title}</p>
								{#if message.proposal.description}
									<p class="mt-1 text-xs text-text-secondary">{message.proposal.description}</p>
								{/if}
								{#if message.proposal.dueDate}
									<p class="mt-2 text-xs text-text-tertiary">Due {message.proposal.dueDate}</p>
								{/if}
								{#if message.taskProviders?.length}
									<div class="mt-3 flex flex-wrap gap-1.5" aria-label="Task destination">
										{#each message.taskProviders as provider (provider)}
											<button
												type="button"
												onclick={() => selectProvider(message.id, provider)}
												class="cursor-pointer rounded-full border px-2.5 py-1 text-3xs font-medium transition-colors
													{message.selectedProvider === provider
														? 'border-accent bg-accent/10 text-accent-fg'
														: 'border-border text-text-secondary hover:border-accent/50'}"
											>
												{providerLabel(provider)}
											</button>
										{/each}
									</div>
								{/if}
								<button
									type="button"
									disabled={!message.selectedProvider || message.taskStatus === 'creating' || message.taskStatus === 'created'}
									onclick={() => createTask(message.id, message.proposal!, message.selectedProvider!)}
									class="btn btn-primary btn-sm mt-3 w-full"
								>
									{!message.selectedProvider
										? 'No task app connected'
										: message.taskStatus === 'creating'
										? 'Creating…'
										: message.taskStatus === 'created'
											? 'Created'
											: message.taskStatus === 'failed'
												? 'Try again'
												: `Confirm in ${providerLabel(message.selectedProvider)}`}
								</button>
							</div>
						{/if}
					</div>
				</div>
			{/each}

			{#if busy}
				<div class="flex justify-start">
					<div class="flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-border bg-surface px-4 py-3" aria-label="Zajel is thinking">
						<span class="h-1.5 w-1.5 animate-pulse rounded-full bg-accent"></span>
						<span class="h-1.5 w-1.5 animate-pulse rounded-full bg-accent [animation-delay:150ms]"></span>
						<span class="h-1.5 w-1.5 animate-pulse rounded-full bg-accent [animation-delay:300ms]"></span>
					</div>
				</div>
			{/if}
		</div>
		{/if}

		<div class="shrink-0 px-3 pb-3">
			{#if error}
				<p class="mb-2 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>
			{/if}
			{#if !hasConversation && !busy}
				<p class="mb-1.5 text-2xs text-text-tertiary" data-suggestion-context>{CONTEXT_LABEL[context]} · nothing is sent until you choose</p>
				<div class="mb-2 flex flex-wrap gap-1.5" data-suggestions>
					{#each suggestions as suggestion (suggestion.id)}
						<button
							type="button"
							onclick={() => ask(suggestion.action, suggestion.prompt)}
							disabled={!aiEnabled}
							class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs text-text-secondary transition-colors hover:border-text-tertiary/50 hover:bg-surface-hover hover:text-text disabled:cursor-default disabled:opacity-50 disabled:hover:border-border disabled:hover:bg-transparent disabled:hover:text-text-secondary"
						>
							<Icon name={suggestion.icon} size={14} />
							{suggestion.label}
						</button>
					{/each}
				</div>
			{/if}
			<!--
				The frame is the field: the textarea inside opts out of the global
				focus ring (a textarea is :focus-visible even on a mouse click), and
				the frame's border lifts a step instead.
			-->
			<form class="flex items-end gap-2 rounded-3xl border border-border bg-surface-hover py-1 pl-4 pr-1 transition-colors focus-within:border-text-tertiary/50" onsubmit={(event) => { event.preventDefault(); ask('chat'); }}>
				<textarea bind:value={input} rows="1" maxlength="1500" aria-label="Message Zajel" disabled={busy || !aiEnabled} onkeydown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); ask('chat'); } }} class="field-sizing-content max-h-28 min-h-8 flex-1 resize-none bg-transparent py-1.5 text-sm leading-5 text-text outline-none focus-visible:outline-none! placeholder:text-text-tertiary disabled:opacity-50"></textarea>
				<button type="submit" disabled={busy || !aiEnabled || !input.trim()} aria-label="Send message" class="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-accent text-white transition-colors hover:bg-accent-hover disabled:cursor-default disabled:bg-transparent disabled:text-text-tertiary">
					<Icon name="send" size={16} />
				</button>
			</form>
		</div>
	</div>
</aside>

<style>
	/*
	 * Assistant replies are injected with {@html}, which Svelte's style
	 * scoping does not reach — hence :global. Sizes stay close to the
	 * surrounding chat text so a formatted reply reads as part of the
	 * conversation rather than as an embedded document.
	 */
	.agent-markdown :global(> :first-child) {
		margin-top: 0;
	}
	.agent-markdown :global(> :last-child) {
		margin-bottom: 0;
	}
	.agent-markdown :global(p) {
		margin: 0.5rem 0;
	}
	.agent-markdown :global(ul),
	.agent-markdown :global(ol) {
		margin: 0.5rem 0;
		padding-left: 1.15rem;
	}
	.agent-markdown :global(ul) {
		list-style: disc;
	}
	.agent-markdown :global(ol) {
		list-style: decimal;
	}
	.agent-markdown :global(li) {
		margin: 0.2rem 0;
	}
	/*
	 * em, not rem: these size against the bubble's own text rather than the
	 * document root. As rem they came out at ~14px inside a ~15px bubble —
	 * headings smaller than the paragraphs beneath them.
	 *
	 * A chat reply is short enough that weight carries the hierarchy; only h3
	 * steps up in size, and barely.
	 */
	.agent-markdown :global(h3) {
		margin: 0.75rem 0 0.35rem;
		font-size: 1.05em;
		font-weight: 600;
	}
	.agent-markdown :global(h4),
	.agent-markdown :global(h5),
	.agent-markdown :global(h6) {
		margin: 0.75rem 0 0.35rem;
		font-size: 1em;
		font-weight: 600;
	}
	.agent-markdown :global(code) {
		border-radius: 0.25rem;
		background: color-mix(in srgb, currentColor 10%, transparent);
		padding: 0.1em 0.32em;
		font-size: 0.9em;
	}
	.agent-markdown :global(pre) {
		margin: 0.5rem 0;
		border-radius: 0.5rem;
		background: color-mix(in srgb, currentColor 10%, transparent);
		padding: 0.6rem 0.7rem;
		/* Long lines scroll inside the bubble instead of widening the panel. */
		overflow-x: auto;
	}
	.agent-markdown :global(pre code) {
		background: none;
		padding: 0;
	}
	.agent-markdown :global(blockquote) {
		margin: 0.5rem 0;
		border-left: 2px solid color-mix(in srgb, currentColor 30%, transparent);
		padding-left: 0.6rem;
		opacity: 0.85;
	}
	.agent-markdown :global(a) {
		/*
		 * Inherit rather than take the UA's link blue, which is unreadable on
		 * the dark assistant bubble and clashes on the accent-coloured user
		 * one. The underline carries the affordance in both.
		 */
		color: inherit;
		text-decoration: underline;
		text-underline-offset: 2px;
	}
	.agent-markdown :global(hr) {
		margin: 0.75rem 0;
		border: 0;
		border-top: 1px solid color-mix(in srgb, currentColor 20%, transparent);
	}
	.agent-markdown :global(table) {
		margin: 0.5rem 0;
		display: block;
		overflow-x: auto;
		border-collapse: collapse;
		/* Dense data earns a step down, relative to the bubble. */
		font-size: 0.92em;
	}
	.agent-markdown :global(th),
	.agent-markdown :global(td) {
		border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
		padding: 0.25rem 0.45rem;
		text-align: left;
	}
	.agent-markdown :global(strong) {
		font-weight: 600;
	}
</style>
