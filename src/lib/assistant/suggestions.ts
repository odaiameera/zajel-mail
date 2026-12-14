import type { IconName } from '$lib/icons';

/**
 * Starting points for Ask Zajel (review §16), chosen by where you are:
 * the Inbox, a conversation you have open, or the calendar. Only what the
 * assistant can actually do is offered. Nothing is sent until one is chosen.
 *
 * Left out on purpose: "find messages needing replies" (search can't tell
 * which are waiting for a reply) and composer suggestions (the composer has
 * no assistant to propose an edit with yet).
 */
export type AssistantContext = 'inbox' | 'conversation' | 'calendar';
export type SuggestionAction = 'chat' | 'summarize_today' | 'calendar_tomorrow' | 'summarize_current';

export interface Suggestion {
	id: string;
	action: SuggestionAction;
	icon: IconName;
	label: string;
	prompt: string;
}

/** Where Ask Zajel is being asked from. */
export function contextOf(pathname: string, emailOpen: boolean): AssistantContext {
	if (pathname.startsWith('/calendar')) return 'calendar';
	return emailOpen ? 'conversation' : 'inbox';
}

export const CONTEXT_LABEL: Record<AssistantContext, string> = {
	inbox: 'For your inbox',
	conversation: 'For the open message',
	calendar: 'For your calendar'
};

const SUGGESTIONS: Record<AssistantContext, Suggestion[]> = {
	inbox: [
		{ id: 'summarize-today', action: 'summarize_today', icon: 'inbox', label: 'Summarize today', prompt: "Summarize today's email and highlight anything that needs my attention." },
		{ id: 'important-updates', action: 'chat', icon: 'importance', label: 'Show important updates', prompt: 'Show me the important updates from the last few days: mail from people, not newsletters or promotions.' }
	],
	conversation: [
		{ id: 'summarize-current', action: 'summarize_current', icon: 'mail', label: 'Summarize', prompt: 'Summarize this email and tell me what I need to do.' },
		{ id: 'extract-actions', action: 'chat', icon: 'task', label: 'Extract actions', prompt: 'List the actions this email asks of me, with any dates, as a short checklist.' },
		{ id: 'draft-reply', action: 'chat', icon: 'reply', label: 'Draft a reply', prompt: 'Draft a reply to this email for me to review. Don’t send it.' },
		{ id: 'translate', action: 'chat', icon: 'direction-rtl', label: 'Translate', prompt: 'Translate this email into English, or into Arabic if it is already in English.' }
	],
	calendar: [
		{ id: 'prepare-today', action: 'chat', icon: 'calendar', label: 'Prepare for today', prompt: 'Check my calendar for today and help me prepare.' },
		{ id: 'free-time', action: 'chat', icon: 'time', label: 'Find available time', prompt: 'Find free time in my calendar this week for a 30-minute meeting.' },
		{ id: 'summarize-tomorrow', action: 'calendar_tomorrow', icon: 'calendar', label: 'Summarize tomorrow', prompt: 'Check my calendar for tomorrow and help me prepare.' }
	]
};

export function suggestionsFor(context: AssistantContext): Suggestion[] {
	return SUGGESTIONS[context];
}
