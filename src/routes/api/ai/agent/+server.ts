import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { userEmailFromAuth } from '$lib/server/user';
import {
	localDate,
	runMailAgent,
	type MailAgentAction
} from '$lib/server/ai/mail-agent';
import { agentProvider } from '$lib/server/ai/settings';
import { runAgentTurn } from '$lib/server/agent/runtime';
import { pendingView } from '$lib/server/agent/actions';
import { endTurnJournal, noteTurnProgress, startTurnJournal, takeInterruptedTurns } from '$lib/server/agent/store';
import { trackTurn, turnRunning } from '$lib/server/agent/turns';
import { aiProvider, MailAssistantError, type AIChatMessage } from '$lib/server/ai/mail-assistant';
import { taskAdapterProviders } from '$lib/server/ai/task-adapter';
import { renderAgentMarkdown } from '$lib/server/ai/markdown';
import {
	appendMessage,
	conversationExists,
	createConversation,
	listMessages
} from '$lib/server/db/queries/ai-conversations';
import { errorFields, logEvent } from '$lib/server/log';
import { heldOpen } from '$lib/server/held-open';
import { noteTimeZone } from '$lib/server/telegram/store';

const ACTIONS = new Set<MailAgentAction>([
	'chat',
	'summarize_today',
	'calendar_tomorrow',
	'summarize_current',
	'propose_task'
]);
const DAY_MS = 86_400_000;
/** How the transcript records a turn the process lost after it had changed something. */
const INTERRUPTED = 'I was interrupted before I could answer. Done before that:';

/** What the panel is told when a turn fails, with the cause in the event log. */
function failure(error: unknown, provider: string, started: number): Record<string, unknown> {
	if (error instanceof MailAssistantError) {
		logEvent('warn', 'agent', 'request_failed', { provider, status: error.status, error: error.message, ms: Date.now() - started });
		return { error: error.message };
	}
	console.error('[ai-agent] request failed', error);
	logEvent('error', 'agent', 'request_failed', { provider, ...errorFields(error), ms: Date.now() - started });
	return { error: 'The mail agent could not load your account context' };
}

/**
 * The held-open reply, with the session id and how many messages it held
 * before this turn in headers. They arrive before the turn ends, so a panel
 * whose body is cut off still knows which session to ask for the reply and
 * its cards, and can tell this turn's reply from an earlier one.
 */
function reply(conversationId: string, storedBefore: number, work: Promise<Record<string, unknown>>): Response {
	const response = heldOpen(trackTurn(conversationId, work));
	response.headers.set('X-Conversation-Id', conversationId);
	response.headers.set('X-Turn-Base', String(storedBefore));
	return response;
}

function safeTimeZone(value: unknown): string {
	if (typeof value !== 'string' || value.length > 100) return 'UTC';
	try {
		new Intl.DateTimeFormat('en', { timeZone: value }).format();
		return value;
	} catch {
		return 'UTC';
	}
}

function range(startValue: unknown, endValue: unknown, fallbackOffset: number): [number, number] {
	const start = Date.parse(typeof startValue === 'string' ? startValue : '');
	const end = Date.parse(typeof endValue === 'string' ? endValue : '');
	if (Number.isFinite(start) && Number.isFinite(end) && end > start && end - start <= DAY_MS * 2) {
		return [start, end];
	}
	const fallbackStart = new Date();
	fallbackStart.setUTCHours(0, 0, 0, 0);
	fallbackStart.setUTCDate(fallbackStart.getUTCDate() + fallbackOffset);
	return [fallbackStart.getTime(), fallbackStart.getTime() + DAY_MS];
}

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.auth) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const action = body?.action;
	const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 1500) : '';
	if (typeof action !== 'string' || !ACTIONS.has(action as MailAgentAction) || !message) {
		return json({ error: 'A valid action and message are required' }, { status: 400 });
	}

	const userEmail = userEmailFromAuth(locals.auth);

	// Resolve the session before doing any work. An id the caller does not
	// own is treated as absent and a fresh session is started, so a guessed
	// id can neither read another account's history nor append to it.
	const requestedId = typeof body?.conversationId === 'string' ? body.conversationId : '';
	const conversationId =
		requestedId && conversationExists(requestedId, userEmail)
			? requestedId
			: createConversation(userEmail);

	// A turn this session lost (a restart mid-turn) may have changed the
	// mailbox before it could answer. What it did goes into the transcript
	// first, so the user sees it and this turn doesn't do it again.
	if (locals.user && !turnRunning(conversationId)) {
		for (const lost of takeInterruptedTurns(locals.user.id, conversationId)) {
			appendMessage(conversationId, userEmail, 'user', lost.message);
			appendMessage(conversationId, userEmail, 'assistant', `${INTERRUPTED} ${lost.done.join('; ')}.`);
		}
	}

	// History comes from storage, not from the request. The client used to
	// send the transcript back with every turn, which meant it could invent
	// assistant turns the agent had never produced.
	const stored = listMessages(conversationId, userEmail);
	const conversation: AIChatMessage[] = stored
		.slice(-12)
		.map((stored) => ({ role: stored.role, content: stored.content.slice(0, 1500) }));
	const [todayStartMs, todayEndMs] = range(body?.todayStart, body?.todayEnd, 0);
	const [tomorrowStartMs, tomorrowEndMs] = range(
		body?.tomorrowStart,
		body?.tomorrowEnd,
		1
	);

	const timeZone = safeTimeZone(body?.timeZone);
	// The Telegram chat answers on the clock the web app last saw.
	if (locals.user && timeZone !== 'UTC') noteTimeZone(locals.user.id, timeZone);
	const currentEmailId =
		typeof body?.currentEmailId === 'string' && body.currentEmailId.length <= 300 ? body.currentEmailId : null;

	const started = Date.now();
	const auth = locals.auth;

	const provider = agentProvider();
	if (provider) {
		if (!locals.user || !locals.activeAccountId) return json({ error: 'Select a mail account first' }, { status: 403 });
		const userId = locals.user.id;
		const accountRowId = locals.activeAccountId;
		return reply(
			conversationId,
			stored.length,
			(async () => {
				// Each change is journalled as it happens; the journal goes once
				// the reply is saved. A turn that never gets there leaves it for
				// the next turn to put into the transcript (takeInterruptedTurns).
				try {
					// Inside the try: a database that refuses the journal (busy,
					// locked) fails the turn with a message, not a hung reply.
					const journal = startTurnJournal({ userId, accountId: accountRowId, conversationId, message });
					const result = await runAgentTurn({
						auth,
						userId,
						userEmail,
						accountRowId,
						conversationId,
						source: 'chat',
						message,
						history: conversation,
						timeZone,
						today: localDate(todayStartMs, timeZone),
						currentEmailId,
						onProgress: (done) => noteTurnProgress(journal, done)
					});
					// A refusal stays out of the transcript: replayed as history in
					// every later turn, it would only invite another.
					if (result.outcome !== 'refused') {
						appendMessage(conversationId, userEmail, 'user', message);
						appendMessage(conversationId, userEmail, 'assistant', result.message);
					}
					endTurnJournal(journal);
					return {
						message: result.message,
						html: renderAgentMarkdown(result.message),
						done: result.done,
						taskProposal: result.taskProposal,
						pending: result.pending.map(pendingView),
						conversationId,
						taskProviders: taskAdapterProviders()
					};
				} catch (error) {
					return failure(error, provider, started);
				}
			})()
		);
	}

	if (aiProvider() !== 'ollama') return json({ error: 'The selected AI provider is unavailable' }, { status: 503 });

	return reply(
		conversationId,
		stored.length,
		(async () => {
			try {
				const result = await runMailAgent(auth, userEmail, {
					action: action as MailAgentAction,
					message,
					conversation,
					currentEmailId,
					timeZone,
					todayStartMs,
					todayEndMs,
					tomorrowStartMs,
					tomorrowEndMs,
					accountRowId: locals.activeAccountId ?? null
				});
				// Persisted only once the model has answered: a failed turn should not
				// leave a question in the transcript that was never addressed.
				appendMessage(conversationId, userEmail, 'user', message);
				appendMessage(conversationId, userEmail, 'assistant', result.message);

				return {
					...result,
					html: renderAgentMarkdown(result.message),
					conversationId,
					taskProviders: taskAdapterProviders()
				};
			} catch (error) {
				return failure(error, aiProvider() ?? 'none', started);
			}
		})()
	);
};
