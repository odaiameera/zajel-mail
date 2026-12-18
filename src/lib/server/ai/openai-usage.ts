// Standard text prices in USD per million tokens, December 2026.
// https://developers.openai.com/api/docs/pricing and individual model pages.
// Match complete IDs (including dated snapshots), never a similarly named tier.
type Rates = [input: number, cached: number, output: number];
const rates = new Map<string, Rates>([
	['gpt-6.3-astra', [8, 0.4, 40]],
	['gpt-6.2-astra', [8, 0.4, 40]],
	['gpt-6.2-sol', [2, 0.1, 10]],
	['gpt-6.1-terra', [1, 0.05, 5]],
	['gpt-6-astra', [10, 1, 50]],
	['gpt-6.1-sol', [2, 0.1, 10]],
	['gpt-6-sol', [2, 0.2, 10]],
	['gpt-6-luna', [0.1, 0.01, 0.5]],
	['gpt-5.6-sol', [5, 0.5, 30]],
	['gpt-5.6-terra', [2, 0.2, 12]],
	['gpt-5.6-luna', [0.2, 0.02, 1.2]],
	['gpt-5.5-pro', [30, 0, 180]],
	['gpt-5.4-pro', [30, 0, 180]],
	['gpt-5.2-pro', [21, 0, 168]],
	['gpt-5.5', [5, 0.5, 30]],
	['gpt-5.4', [2.5, 0.25, 15]],
	['gpt-5.4-mini', [0.75, 0.075, 4.5]],
	['gpt-5.4-nano', [0.2, 0.02, 1.25]],
	['gpt-5.2', [1.75, 0.175, 14]],
	['gpt-5.1', [1.25, 0.125, 10]],
	['gpt-5', [1.25, 0.125, 10]],
	['gpt-5-mini', [0.25, 0.025, 2]],
	['gpt-5-nano', [0.05, 0.005, 0.4]],
	['gpt-4.1', [2, 0.5, 8]],
	['gpt-4.1-mini', [0.4, 0.1, 1.6]],
	['gpt-4o', [2.5, 1.25, 10]],
	['gpt-4o-mini', [0.15, 0.075, 0.6]],
	['o3', [2, 0.5, 8]],
	['o4-mini', [1.1, 0.275, 4.4]]
]);

interface Usage {
	input_tokens: number;
	input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
	output_tokens: number;
	output_tokens_details?: { reasoning_tokens?: number };
}

export function openaiUsage(model: string, usage?: Usage, tier = 'default') {
	const inputTokens = usage?.input_tokens ?? 0;
	const cacheReadTokens = usage?.input_tokens_details?.cached_tokens ?? 0;
	const cacheWriteTokens = usage?.input_tokens_details?.cache_write_tokens ?? 0;
	const outputTokens = usage?.output_tokens ?? 0;
	const reasoningTokens = usage?.output_tokens_details?.reasoning_tokens ?? 0;
	const ordinary = inputTokens - cacheReadTokens - cacheWriteTokens;
	const base = model.replace(/-\d{4}-\d{2}-\d{2}$/, '');
	const rate = rates.get(base);
	let costUsd: number | null = null;
	// Cached reads and writes are subsets of input. Reasoning is already in output.
	// We never request extended cache retention. Don't guess an unlisted rate.
	const valid = usage && [usage.input_tokens, usage.output_tokens, cacheReadTokens, cacheWriteTokens, reasoningTokens]
		.every((n) => Number.isSafeInteger(n) && n >= 0);
	if (valid && rate && tier === 'default' && ordinary >= 0 && reasoningTokens <= outputTokens && (!cacheReadTokens || rate[1])) {
		const [input, cached, output] = rate;
		const write = /^(gpt-6|gpt-5\.6)/.test(base) ? 1.25 : 1;
		const long = inputTokens > 272_000 && /^(gpt-6|gpt-5\.6|gpt-5\.[45](-pro)?$)/.test(base);
		const inputs = ((ordinary + cacheWriteTokens * write) * input + cacheReadTokens * cached) * (long ? 2 : 1);
		costUsd = (inputs + outputTokens * output * (long ? 1.5 : 1)) / 1_000_000;
	}
	return { inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens, reasoningTokens, costUsd };
}
