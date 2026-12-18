import { describe, expect, it } from 'vitest';
import { openaiUsage } from './openai-usage';

describe('OpenAI standard text pricing', () => {
	it('charges cached reads separately and counts reasoning only once for a dated snapshot', () => {
		const usage = openaiUsage('gpt-4.1-mini-2025-04-14', {
			input_tokens: 1000, input_tokens_details: { cached_tokens: 800 },
			output_tokens: 100, output_tokens_details: { reasoning_tokens: 50 }
		});
		expect(usage.costUsd).toBeCloseTo((200 * 0.4 + 800 * 0.1 + 100 * 1.6) / 1e6, 10);
	});

	it('applies long context rates per request, including reads and writes', () => {
		const tokens = {
			input_tokens: 272000, input_tokens_details: { cached_tokens: 200000, cache_write_tokens: 72000 }, output_tokens: 2000
		};
		expect(openaiUsage('gpt-5.6-terra', tokens).costUsd).toBeCloseTo(0.244, 9);
		expect(openaiUsage('gpt-5.6-terra', { ...tokens, input_tokens: 272001 }).costUsd).toBeCloseTo(0.476004, 9);
	});

	it('reports unknown cost for unlisted rates and missing or inconsistent usage', () => {
		const usage = { input_tokens: 50, output_tokens: 20 };
		expect(openaiUsage('gpt-5.6-terra-new', usage)).toMatchObject({ inputTokens: 50, outputTokens: 20, costUsd: null });
		expect(openaiUsage('gpt-5.6-terra', usage, 'priority').costUsd).toBeNull();
		expect(openaiUsage('gpt-5.6-terra').costUsd).toBeNull();
		expect(openaiUsage('gpt-5.6-terra', { ...usage, input_tokens_details: { cached_tokens: 51 } }).costUsd).toBeNull();
	});
});
