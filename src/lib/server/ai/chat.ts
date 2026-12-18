import { claudeConfigured, runClaudeWriting } from './claude';
import { runAIChat, type AIChatMessage } from './mail-assistant';
import { chosenProvider } from './settings';

/**
 * One way in for every AI call that isn't the tool-using agent: the
 * selected provider's writing model.
 */

export function assistantConfigured(): boolean {
	return chosenProvider() !== null;
}

export function runChat(input: {
	system: string;
	messages: AIChatMessage[];
	temperature?: number;
	format?: Record<string, unknown>;
}): Promise<string> {
	return claudeConfigured() ? runClaudeWriting(input) : runAIChat(input);
}
