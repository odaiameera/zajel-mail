import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { isHttpError } from '@sveltejs/kit';

const env = vi.hoisted(() => ({}) as Record<string, string | undefined>);
vi.mock('$env/dynamic/private', () => ({ env }));

import { getDb } from '$lib/server/db/index';
import { runMigrations } from '$lib/server/db/migrate';
import { aiSettings, forgetAiSettingsForTests } from '$lib/server/ai/settings';
import { PUT } from './+server';

const user = { id: 'u1', email: 'me@example.test' };

async function put(body: Record<string, unknown>, verified = true) {
	try {
		const res = await PUT({
			locals: { user, sessionVerifiedAt: verified ? Date.now() : null },
			request: new Request('http://localhost/api/agent/assistant', { method: 'PUT', body: JSON.stringify(body) }),
			url: new URL('http://localhost/api/agent/assistant')
		} as unknown as Parameters<typeof PUT>[0]);
		return { status: res.status, body: await res.json() };
	} catch (thrown) {
		if (isHttpError(thrown)) return { status: thrown.status, body: thrown.body };
		throw thrown;
	}
}

beforeAll(() => runMigrations());

beforeEach(() => {
	for (const key of Object.keys(env)) delete env[key];
	env.ANTHROPIC_API_KEY = 'sk-ant';
	env.OLLAMA_URL = 'http://ollama:11434';
	getDb().exec('DELETE FROM ai_settings');
	forgetAiSettingsForTests();
});

describe('PUT /api/agent/assistant', () => {
	it('needs a fresh re-check, since the provider decides where mail goes', async () => {
		const res = await put({ provider: 'ollama' }, false);
		expect(res.status).toBe(403);
		expect(res.body.stepUp).toBe(true);
		expect(aiSettings().provider).toBeNull();
	});

	it('switches provider and answers with the new status', async () => {
		const res = await put({ provider: 'ollama' });
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ provider: 'ollama', available: ['anthropic', 'ollama'] });
	});

	it('refuses a provider without a key, and model ids that are not ids', async () => {
		expect((await put({ provider: 'openai' })).status).toBe(400);
		expect((await put({ expectedProvider: 'anthropic', agentModel: 'claude"; DROP' })).status).toBe(400);
		expect((await put({ expectedProvider: 'anthropic', agentEffort: 'max' })).status).toBe(400);
	});

	it('refuses fields it doesn’t know', async () => {
		expect((await put({ provider: 'ollama', junk: 'x' })).status).toBe(400);
		expect(aiSettings().provider).toBeNull();
	});

	it('requires an explicit switch when the chosen provider disappears', async () => {
		await put({ provider: 'ollama' });
		// Removing the endpoint must never reroute mail to Claude.
		delete env.OLLAMA_URL;
		expect((await put({ expectedProvider: 'ollama', model: 'qwen3:8b' })).status).toBe(409);
		const res = await put({ provider: 'anthropic', agentModel: 'claude-sonnet-5-5' });
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ provider: 'anthropic', agentModel: 'claude-sonnet-5-5' });
	});

	it('rejects a stale model or effort save without switching providers or overwriting either choice', async () => {
		env.OPENAI_API_KEY = 'test';
		await put({ provider: 'anthropic', agentModel: 'claude-sonnet-5-5' });
		await put({ provider: 'openai', agentModel: 'gpt-5.4-pro', writerModel: 'gpt-4.1', agentEffort: 'high' });
		const saved = { ...aiSettings() };
		for (const edit of [{ agentModel: 'claude-opus-5-5' }, { writerModel: 'claude-haiku-5-5' }, { agentEffort: 'low' }]) {
			expect((await put({ expectedProvider: 'anthropic', ...edit })).status).toBe(409);
		}
		expect((await put({ expectedProvider: 'ollama', model: 'qwen3:8b' })).status).toBe(409);
		expect((await put({ agentModel: 'claude-opus-5-5' })).status).toBe(400);
		forgetAiSettingsForTests();
		expect(aiSettings()).toEqual(saved);
	});

	it('keeps the two OpenAI models and effort independent of Claude across reloads', async () => {
		env.OPENAI_API_KEY = 'test';
		const openai = { provider: 'openai', agentModel: 'gpt-5.6-terra', writerModel: 'gpt-4.1', agentEffort: 'high' };
		expect((await put(openai, false)).status).toBe(403);
		expect((await put(openai)).body).toMatchObject(openai);
		expect((await put({ provider: 'anthropic' })).body).toMatchObject({ agentEffort: 'medium', agentModel: 'claude-opus-5-5' });
		forgetAiSettingsForTests();
		expect((await put({ provider: 'openai' })).body).toMatchObject(openai);
		expect((await put({ expectedProvider: 'openai', model: 'gpt-5-mini' })).body).toMatchObject({ agentModel: 'gpt-5-mini', writerModel: 'gpt-5-mini' });
		expect((await put({ expectedProvider: 'openai', agentEffort: 'invalid' })).status).toBe(400);
		expect((await put({ expectedProvider: 'openai', agentModel: 'a', model: 'b' })).status).toBe(400);
	});

	it('refuses model ids that would be path tricks', async () => {
		await put({ provider: 'ollama' });
		expect((await put({ expectedProvider: 'ollama', model: '.' })).status).toBe(400);
		expect((await put({ expectedProvider: 'ollama', model: '..' })).status).toBe(400);
		expect((await put({ expectedProvider: 'ollama', model: 'library/qwen3:8b' })).status).toBe(200);
	});

	it('sets Claude models and effort, and the plain model for other providers', async () => {
		const claude = await put({ expectedProvider: 'anthropic', agentModel: 'claude-sonnet-5-5', agentEffort: 'high' });
		expect(claude.body).toMatchObject({ provider: 'anthropic', agentModel: 'claude-sonnet-5-5', agentEffort: 'high' });
		expect(aiSettings().provider).toBeNull();
		expect((await put({ expectedProvider: 'anthropic', model: 'qwen3:8b' })).status).toBe(400);
		await put({ provider: 'ollama' });
		const ollama = await put({ expectedProvider: 'ollama', model: 'qwen3:8b' });
		expect(ollama.body).toMatchObject({ provider: 'ollama', agentModel: 'qwen3:8b' });
	});
});
