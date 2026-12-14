/**
 * The saves of the message open in the composer, one at a time.
 *
 * - A save asked for while another is on its way waits for it, then writes
 *   whatever the message holds by then (if that differs from what was
 *   saved). Two saves never race, so a second one can carry the draft id
 *   the first was given instead of making a second draft.
 * - A save only marks as saved the content it carried (its snapshot). A
 *   response that arrives after newer edits never says those edits are
 *   saved: the message stays dirty until a save carrying them succeeds.
 * - A save that belongs to a message no longer open (the composer moved on
 *   to a reply, a reopened draft) changes nothing about the new one.
 * - A failed or unreachable save is reported as an error, never as saved.
 *
 * The composer supplies what to write (`take`, which can decline: an upload
 * still going) and how (`write`); it reads the state back through
 * `onChange`.
 */
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface SaveResult {
	ok: boolean;
	draftId?: string;
	error?: string;
}

export interface SaveRequest<P> {
	snapshot: string;
	payload: P;
}

export interface SaveQueueState {
	status: SaveStatus;
	savedAt: Date | null;
	savedSnapshot: string;
	/** Which message the state is about; bumped by reset(). */
	generation: number;
}

export interface SaveQueueOptions<P> {
	/** Write one save. `generation` says which message it belongs to. */
	write: (payload: P, generation: number) => Promise<SaveResult>;
	onChange?: (state: SaveQueueState) => void;
	now?: () => Date;
}

export class SaveQueue<P> {
	#state: SaveQueueState = { status: 'idle', savedAt: null, savedSnapshot: '', generation: 0 };
	#inFlight: Promise<boolean> | null = null;
	readonly #opts: SaveQueueOptions<P>;

	constructor(opts: SaveQueueOptions<P>) {
		this.#opts = opts;
	}

	get state(): SaveQueueState {
		return this.#state;
	}

	/** A save is on its way. */
	get busy(): boolean {
		return this.#inFlight !== null;
	}

	isDirty(snapshot: string): boolean {
		return snapshot !== this.#state.savedSnapshot;
	}

	/** Another message is in the composer now; what it opened with counts as saved. */
	reset(snapshot: string): void {
		this.#set({ status: 'idle', savedAt: null, savedSnapshot: snapshot, generation: this.#state.generation + 1 });
	}

	/** Content the server holds already (a draft kept by a failed send): count it as saved. */
	markSaved(snapshot: string): void {
		this.#set({ ...this.#state, savedSnapshot: snapshot });
	}

	/** Resolves once no save is on its way. */
	async settle(): Promise<void> {
		while (this.#inFlight) await this.#inFlight.catch(() => false);
	}

	/**
	 * Save the message as it is now. True once its current content is on the
	 * server; false when `take` declined or the write failed.
	 */
	async save(take: () => SaveRequest<P> | null): Promise<boolean> {
		// One at a time: wait for the save on its way, whatever its outcome,
		// then write what the message holds by then. The wait is inline, not
		// `await this.settle()`: an await that finds nothing in flight still
		// yields, and two callers woken together would both write. From the
		// loop's exit to `this.#inFlight = run` there must be no await, so the
		// first caller claims the slot before the next one looks.
		while (this.#inFlight) await this.#inFlight.catch(() => false);
		const generation = this.#state.generation;
		const request = take();
		if (!request) return false;
		if (!this.isDirty(request.snapshot) && this.#state.status === 'saved') return true;

		this.#set({ ...this.#state, status: 'saving' });
		const run = (async () => {
			let result: SaveResult;
			try {
				result = await this.#opts.write(request.payload, generation);
			} catch {
				result = { ok: false, error: 'network' };
			}
			// Saved for a message that is no longer the one open: its draft is
			// on the server, and none of this is about the new one.
			if (generation !== this.#state.generation) return result.ok;
			if (!result.ok) {
				this.#set({ ...this.#state, status: 'error' });
				return false;
			}
			this.#set({
				...this.#state,
				status: 'saved',
				savedAt: (this.#opts.now ?? (() => new Date()))(),
				savedSnapshot: request.snapshot
			});
			return true;
		})();
		this.#inFlight = run;
		try {
			return await run;
		} finally {
			if (this.#inFlight === run) this.#inFlight = null;
		}
	}

	#set(next: SaveQueueState) {
		this.#state = next;
		this.#opts.onChange?.(next);
	}
}

/**
 * What the composer's save status says. Nothing while the message has
 * changes no save has carried yet (the Save draft button is the call to
 * action then), so it never claims newer edits are saved.
 */
export function saveStatusText(state: SaveQueueState, dirty: boolean, now: Date): string {
	if (state.status === 'saving') return 'Saving…';
	if (state.status === 'error') return 'Couldn’t save';
	if (state.status === 'saved' && state.savedAt && !dirty) {
		const seconds = (now.getTime() - state.savedAt.getTime()) / 1000;
		if (seconds < 60) return 'Saved just now';
		const minutes = Math.floor(seconds / 60);
		if (minutes < 60) return minutes === 1 ? 'Saved 1 minute ago' : `Saved ${minutes} minutes ago`;
		return `Saved at ${state.savedAt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
	}
	return '';
}
