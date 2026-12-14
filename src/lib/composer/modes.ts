/**
 * Where a new message opens (review §9). Three ways to write, one draft:
 *
 * - Integrated: in the reading pane, when it is open and empty.
 * - Floating: the window in the corner, the natural place when the message
 *   answers or forwards mail you may want to look at.
 * - Focus: full screen.
 *
 * Switching between them moves the same composer (and its editor) around;
 * nothing about the draft changes. The last way someone chose is remembered
 * on this device and used again when it is available, and a choice that
 * isn't available (no reading pane, a narrow window) falls back to Floating
 * without being forgotten.
 */
export type WritingMode = 'integrated' | 'popup' | 'fullscreen';

const KEY = 'zajel.composer-mode';

export function chooseOpenMode(opts: {
	remembered: WritingMode | null;
	/** The reading pane is on screen and empty. */
	readerAvailable: boolean;
	/** A reply or forward. */
	referencesMail: boolean;
}): WritingMode {
	const { remembered, readerAvailable, referencesMail } = opts;
	if (referencesMail) return remembered === 'fullscreen' ? 'fullscreen' : 'popup';
	if (remembered === 'popup' || remembered === 'fullscreen') return remembered;
	return readerAvailable ? 'integrated' : 'popup';
}

export function readRememberedMode(): WritingMode | null {
	try {
		const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
		return v === 'integrated' || v === 'popup' || v === 'fullscreen' ? v : null;
	} catch {
		return null;
	}
}

export function rememberMode(mode: WritingMode): void {
	try {
		if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, mode);
	} catch {
		/* private mode: nothing to remember with */
	}
}

const FORMATTING_KEY = 'zajel.composer-formatting';

/** Whether the formatting bar (Aa) is shown; open unless it was closed. */
export function readFormattingOpen(): boolean {
	try {
		return typeof localStorage === 'undefined' || localStorage.getItem(FORMATTING_KEY) !== 'closed';
	} catch {
		return true;
	}
}

export function rememberFormattingOpen(open: boolean): void {
	try {
		if (typeof localStorage !== 'undefined') localStorage.setItem(FORMATTING_KEY, open ? 'open' : 'closed');
	} catch {
		/* nothing to remember with */
	}
}
