import { env } from '$env/dynamic/private';
import { logEvent } from '$lib/server/log';
import type { AgentTool } from '../agent/tools';
import { MailAssistantError } from './error';
import { aiSettings, EFFORTS, MODEL_ID, type Effort } from './settings';
import { openaiUsage } from './openai-usage';

const DEFAULT_MODEL = 'gpt-5.6-terra';

export function openaiAgentModel(): string {
	return aiSettings().openaiModel || env.OPENAI_AGENT_MODEL || env.OPENAI_MODEL || DEFAULT_MODEL;
}

export function openaiWriterModel(): string {
	return aiSettings().openaiWriterModel || env.OPENAI_WRITER_MODEL || env.OPENAI_MODEL || DEFAULT_MODEL;
}

export function openaiEffort(): Effort {
	return aiSettings().openaiEffort ?? EFFORTS.find((effort) => effort === env.OPENAI_REASONING_EFFORT) ?? 'low';
}

function usesReasoning(model: string): boolean {
	return /^(gpt-[56](?:[.-]|$)|o[134](?:-|$))/.test(model) && !model.includes('-chat');
}

function supportsEffort(model: string): boolean {
	// Pro models still need encrypted reasoning for tool rounds, even when
	// they don't accept the full range of effort levels offered in Settings.
	return usesReasoning(model) && !/(?:-pro|^o1-mini|^o1-preview)/.test(model);
}

interface OutputItem {
	type: string;
	status?: string;
	call_id?: string;
	name?: string;
	arguments?: string;
	content?: { type: string; text?: string }[];
}

interface ResponseBody {
	status?: string;
	error?: unknown;
	model?: string;
	service_tier?: string;
	output?: OutputItem[];
	output_text?: string;
	usage?: Parameters<typeof openaiUsage>[1];
}

interface Request {
	model: string;
	instructions: string;
	input: unknown[];
	effort: Effort;
	tools?: AgentTool[];
	format?: Record<string, unknown>;
	timeout: number;
	purpose: 'agent' | 'writing' | 'check';
}

function failure(status: number, model: string) {
	if (status === 401 || status === 403) return new MailAssistantError('The AI service rejected its API key', 502);
	if (status === 404 || status === 410) return new MailAssistantError(`OpenAI does not serve "${model}" — choose another in Settings → Assistant`, 502);
	if (status === 429) return new MailAssistantError('OpenAI is rate limiting this account. Try again later.', 502, true);
	return new MailAssistantError(`OpenAI rejected the request for ${model} (${status})`, 502, status >= 500 || status === 408);
}

/** Stateless Responses API. Keep original output items, including encrypted reasoning, in memory for this turn only. */
export async function openaiResponse(request: Request) {
	const { model, instructions, input, tools, format, effort, purpose } = request;
	if (!env.OPENAI_API_KEY) throw new MailAssistantError('OpenAI is not configured', 503);
	const body = {
		model, instructions, input, store: false,
		...(tools && usesReasoning(model) ? { include: ['reasoning.encrypted_content'] } : {}),
		max_output_tokens: purpose === 'check' ? 1024 : 16000,
		...(supportsEffort(model) ? { reasoning: { effort } } : {}),
		...(tools ? {
			// All agent schemas are closed with required, nullable fields.
			// The runtime independently validates every call before execution.
			tools: tools.map(({ name, description, input_schema }) => ({
				type: 'function', name, description, parameters: input_schema, strict: true
			}))
		} : {}),
		...(format ? { text: { format: { type: 'json_schema', name: 'answer', schema: format, strict: false } } } : {})
	};
	let data: ResponseBody;
	try {
		const response = await fetch('https://api.openai.com/v1/responses', {
			method: 'POST',
			redirect: 'error',
			headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY}` },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(request.timeout)
		});
		if (!response.ok) throw failure(response.status, model);
		data = await response.json();
	} catch (err) {
		// No response bodies or transport errors in logs. They can contain credentials or mail.
		if (err instanceof MailAssistantError) throw err;
		throw new MailAssistantError(err instanceof Error && err.name === 'TimeoutError' ? 'OpenAI timed out' : 'Could not get a response from OpenAI', 502, true);
	}
	const actual = typeof data?.model === 'string' && MODEL_ID.test(data.model) ? data.model : model;
	const usage = openaiUsage(actual, data?.usage, data?.service_tier);
	logEvent('info', 'ai', 'openai_usage', { purpose, model: actual, ...usage });
	const invalid = new MailAssistantError('OpenAI returned an invalid response', 502);
	if (!data || data.error || (data.status && data.status !== 'completed')) {
		throw new MailAssistantError('OpenAI did not complete the response', 502, data?.status === 'failed');
	}
	const output = data.output ?? [];
	if (!Array.isArray(output)) throw invalid;
	const calls: { id: string; name: string; input: unknown }[] = [];
	const text: string[] = [];
	let refused = false;
	for (const item of output) {
		if (!item || (item.status && item.status !== 'completed')) throw invalid;
		if (item.type === 'message') {
			if (!Array.isArray(item.content)) throw invalid;
			for (const part of item.content) {
				if (part?.type === 'refusal') refused = true;
				else if (part?.type === 'output_text' && typeof part.text === 'string') text.push(part.text);
				else throw invalid;
			}
		} else if (item.type === 'function_call') {
			const { call_id: id, name } = item;
			if (!tools || typeof id !== 'string' || !id || typeof name !== 'string' || typeof item.arguments !== 'string') throw invalid;
			let args: unknown;
			try {
				args = JSON.parse(item.arguments);
			} catch {
				// Return a validation error to the model. Never substitute empty arguments.
				args = null;
			}
			calls.push({ id, name, input: args });
		} else if (item.type !== 'reasoning') throw invalid;
	}
	const answer = (text.join('') || (typeof data.output_text === 'string' ? data.output_text : '')).trim();
	if (!refused && !calls.length && !answer) throw new MailAssistantError('The assistant returned an empty answer', 502);
	return { output, calls, text: answer, refused, usage };
}

export async function runOpenAIWriting(input: { system: string; messages: unknown[]; format?: Record<string, unknown> }) {
	const response = await openaiResponse({
		model: openaiWriterModel(), instructions: input.system, input: input.messages,
		format: input.format, effort: 'low', purpose: 'writing', timeout: 45_000
	});
	if (response.refused) throw new MailAssistantError('OpenAI declined the writing request', 502);
	return response.text.slice(0, 12_000);
}
