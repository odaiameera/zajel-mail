export class MailAssistantError extends Error {
	constructor(
		message: string,
		public status: number,
		/** Likely to clear on its own (a rate limit, an overload, the network): scheduled jobs retry it without counting it. */
		public transient = false
	) {
		super(message);
		this.name = 'MailAssistantError';
	}
}
