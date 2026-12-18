import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { stepUpRequired } from '$lib/server/auth/step-up';
import { assistantStatus } from '$lib/server/ai/status';
import {
	aiSettings,
	availableProviders,
	chosenProvider,
	EFFORTS,
	MODEL_ID,
	PROVIDERS,
	saveAiSettings,
	type AiSettings,
	type Effort,
	type ProviderName
} from '$lib/server/ai/settings';
import { logEvent } from '$lib/server/log';

const FIELDS = new Set(['provider', 'expectedProvider', 'agentModel', 'writerModel', 'agentEffort', 'model']);

/**
 * Settings → Assistant: choose the provider, its models and the agent's effort.
 * The provider decides where mail content is sent, so every change needs a
 * fresh re-check. The reply is the status as it now stands.
 */
export const PUT: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) error(401, 'Not signed in');
	const refused = stepUpRequired(locals);
	if (refused) return refused;

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body || typeof body !== 'object') error(400, 'Expected JSON');
	const unknown = Object.keys(body).filter((key) => !FIELDS.has(key));
	if (unknown.length) error(400, `Unknown setting: ${unknown.slice(0, 3).join(', ').slice(0, 80)}`);
	const next: AiSettings = { ...aiSettings() };
	const model = (key: string): string => {
		const value = body[key];
		if (typeof value !== 'string' || !MODEL_ID.test(value)) error(400, `${key} isn't a model id`);
		return value;
	};

	// Only an explicit switch changes the provider. A model edit belongs to
	// the provider the form was showing, even if another tab switched since.
	let provider: ProviderName;
	if (body.provider !== undefined) {
		if (body.expectedProvider !== undefined) error(400, 'Choose either a provider switch or a model edit');
		if (!availableProviders().includes(body.provider as ProviderName)) error(400, 'That provider has no key on this server');
		provider = body.provider as ProviderName;
		next.provider = provider;
	} else {
		if (!PROVIDERS.includes(body.expectedProvider as ProviderName)) error(400, 'Reload Settings before editing the model');
		provider = body.expectedProvider as ProviderName;
		if (provider !== chosenProvider()) error(409, 'The AI provider changed. Reload Settings and try again.');
	}
	if (body.agentModel !== undefined || body.writerModel !== undefined || body.agentEffort !== undefined) {
		if (provider !== 'anthropic' && provider !== 'openai') error(400, 'Choose Claude or OpenAI for separate models');
		if (body.model !== undefined) error(400, 'Choose one model or separate model settings');
		const openai = provider === 'openai';
		if (body.agentModel !== undefined) next[openai ? 'openaiModel' : 'agentModel'] = model('agentModel');
		if (body.writerModel !== undefined) next[openai ? 'openaiWriterModel' : 'writerModel'] = model('writerModel');
		if (body.agentEffort !== undefined) {
			if (!EFFORTS.includes(body.agentEffort as Effort)) error(400, 'Effort must be low, medium or high');
			next[openai ? 'openaiEffort' : 'agentEffort'] = body.agentEffort as Effort;
		}
	}
	if (body.model !== undefined) {
		if (provider === 'openai') next.openaiModel = next.openaiWriterModel = model('model');
		else if (provider === 'ollama') next.ollamaModel = model('model');
		else error(400, 'Choose a provider that accepts model');
	}

	saveAiSettings(next);
	logEvent('info', 'ai', 'settings_changed', { changed: Object.keys(body).join(','), provider });
	return json(assistantStatus());
};
