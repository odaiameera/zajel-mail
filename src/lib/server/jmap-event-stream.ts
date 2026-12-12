import { JMAPAuthError } from '$lib/jmap/client';
import type { AuthState } from '$lib/jmap/types';

const PING_SECONDS = 60;
/** No bytes, not even a ping, for this long: the stream is dead. */
const STALL_MS = PING_SECONDS * 3 * 1000;

/**
 * Hold an account's JMAP event stream open until it ends, stalls or is
 * aborted, calling `onChange` for each Email state change. `onOpen` runs once
 * the server has accepted it. Throws JMAPAuthError when the credentials are
 * refused, so the caller can stop instead of reconnecting.
 */
export async function listenForEmailChanges(
	auth: AuthState,
	controller: AbortController,
	onOpen: () => void,
	onChange: () => void
): Promise<void> {
	let stall: ReturnType<typeof setTimeout> | undefined;
	const resetStall = () => {
		clearTimeout(stall);
		stall = setTimeout(() => controller.abort(), STALL_MS);
		stall.unref?.();
	};
	try {
		const res = await fetch(`${auth.apiUrl}eventsource/?types=Email&closeafter=no&ping=${PING_SECONDS}`, {
			headers: { Authorization: auth.authHeader, Accept: 'text/event-stream' },
			signal: controller.signal
		});
		if (res.status === 401) throw new JMAPAuthError('Authentication failed');
		if (!res.ok || !res.body) throw new Error(`event stream ${res.status}`);
		onOpen();
		resetStall();

		const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
		let buffer = '';
		for (;;) {
			const { value, done } = await reader.read();
			if (done) break;
			resetStall();
			buffer += value.replace(/\r/g, '');
			let end: number;
			while ((end = buffer.indexOf('\n\n')) !== -1) {
				const event = buffer.slice(0, end);
				buffer = buffer.slice(end + 2);
				if (/^event:\s*state\s*$/m.test(event)) onChange();
			}
		}
	} finally {
		clearTimeout(stall);
	}
}
