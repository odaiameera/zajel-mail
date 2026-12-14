import { get, writable } from 'svelte/store';
import type { ComposeAttachment } from '$lib/jmap/types';
import type { ImageSources } from '$lib/editor/body-html';
import { chooseOpenMode, readRememberedMode, type WritingMode } from '$lib/composer/modes';
import { readerSlot, slotUsable } from '$lib/stores/reader-slot';

/**
 * Integrated (in the empty reading pane), popup (Floating, in the corner),
 * fullscreen (Focus); minimized is the bar in the corner. See
 * $lib/composer/modes for which one a new message opens in.
 */
export type ComposerMode = 'integrated' | 'popup' | 'fullscreen' | 'minimized' | 'closed';

export interface ComposeData {
	to: string;
	cc: string;
	bcc: string;
	subject: string;
	body: string;
	inReplyTo?: string;
	references?: string;
	draftId?: string;
	isForward?: boolean;
	fromIdentityId?: string | null;
	/** Blobs already on the server: a draft's attachments, or a forward's. */
	attachments?: ComposeAttachment[];
	/**
	 * Inline parts of the message being quoted, forwarded or reopened: the
	 * pictures its body draws by Content-ID. Sent along as inline parts while
	 * the body still draws them.
	 */
	inlineParts?: ComposeAttachment[];
	/** Where the body's pictures can be shown from while it is edited. */
	images?: ImageSources;
	importance?: 'high' | 'normal' | 'low';
}

export interface ComposerState extends ComposeData {
	mode: ComposerMode;
	/** Bumped by every openCompose, so the composer can tell a new message
	 *  (Reply while already writing something) from a mode change. */
	session: number;
	signatureId: number | null;
	signatureManuallyChosen: boolean;
	fromIdentityId: string | null;
}

const defaultState: ComposerState = {
	to: '',
	cc: '',
	bcc: '',
	subject: '',
	body: '',
	mode: 'closed',
	session: 0,
	signatureId: null,
	signatureManuallyChosen: false,
	fromIdentityId: null
};

export const composer = writable<ComposerState>(defaultState);

let sessionCounter = 0;

export function openCompose(init: Partial<ComposeData> = {}, opts: { mode?: WritingMode } = {}) {
	const mode =
		opts.mode ??
		chooseOpenMode({
			remembered: readRememberedMode(),
			readerAvailable: slotUsable(get(readerSlot)),
			referencesMail: !!(init.inReplyTo || init.isForward)
		});
	composer.set({
		...defaultState,
		...init,
		session: ++sessionCounter,
		mode,
		signatureId: null,
		signatureManuallyChosen: false,
		fromIdentityId: init.fromIdentityId ?? null
	});
}

export function closeCompose() {
	composer.set(defaultState);
}

/**
 * Ask the open composer to close the way its X does: a message with anything
 * in it is saved as a draft first, an empty one just closes. A counter, so
 * the composer can tell one request from the next.
 */
export const closeRequests = writable(0);

export function requestCloseCompose() {
	closeRequests.update((n) => n + 1);
}

/**
 * Before the account in use changes. A message being written belongs to the
 * account it was started in: its draft, its attachments and the message it
 * replies to all live there, and after the switch every save would go to the
 * new account instead, replacing (destroying) whatever has the old draft's id
 * there. So the open composer saves its message as a draft, while that is
 * still the account in use, and closes.
 *
 * True at once when no composer is open. False when it couldn't save (an
 * upload still going, the server refusing): the composer says why and stays
 * open, and the caller must not switch.
 */
let leaveGuard: (() => Promise<boolean>) | null = null;

export function setComposerLeaveGuard(guard: () => Promise<boolean>): () => void {
	leaveGuard = guard;
	return () => {
		if (leaveGuard === guard) leaveGuard = null;
	};
}

export async function canLeaveComposer(): Promise<boolean> {
	return leaveGuard ? leaveGuard() : true;
}

export function setMode(mode: ComposerMode) {
	composer.update((s) => ({ ...s, mode }));
}

export function setSignature(id: number | null, manual = true) {
	composer.update((s) => ({ ...s, signatureId: id, signatureManuallyChosen: manual }));
}

export function setFromIdentity(identityId: string | null) {
	composer.update((s) => ({ ...s, fromIdentityId: identityId }));
}
