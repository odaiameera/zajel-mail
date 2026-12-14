import { describe, expect, it, vi } from 'vitest';
import { SaveQueue, saveStatusText, type SaveResult } from './save-queue';

/** A write the test settles by hand, to put responses in any order. */
function deferredWrites() {
	const calls: { payload: unknown; generation: number; resolve: (r: SaveResult) => void; reject: (e: unknown) => void }[] = [];
	const write = vi.fn(
		(payload: unknown, generation: number) =>
			new Promise<SaveResult>((resolve, reject) => calls.push({ payload, generation, resolve, reject }))
	);
	return { calls, write };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('SaveQueue', () => {
	it('never marks newer edits as saved when an older save comes back', async () => {
		const { calls, write } = deferredWrites();
		const q = new SaveQueue({ write });
		let content = 'v1';
		const saving = q.save(() => ({ snapshot: content, payload: content }));
		await tick();
		content = 'v2'; // typed while the save is on its way
		calls[0].resolve({ ok: true, draftId: 'd1' });
		expect(await saving).toBe(true);
		expect(q.state.savedSnapshot).toBe('v1');
		expect(q.isDirty(content)).toBe(true);
		expect(saveStatusText(q.state, q.isDirty(content), new Date())).toBe('');
	});

	it('runs one save at a time, and the waiting one writes the latest content with the first draft id', async () => {
		const { calls, write } = deferredWrites();
		let draftId: string | undefined;
		let content = 'v1';
		const q = new SaveQueue<{ content: string; draftId?: string }>({
			write: async (payload, generation) => {
				const r = await write(payload, generation);
				if (r.ok) draftId = r.draftId;
				return r;
			}
		});
		const take = () => ({ snapshot: content, payload: { content, draftId } });
		const first = q.save(take);
		await tick();
		content = 'v2';
		const second = q.save(take); // e.g. Save draft pressed during an autosave
		await tick();
		expect(write).toHaveBeenCalledTimes(1); // the second waits
		calls[0].resolve({ ok: true, draftId: 'd1' });
		await first;
		await tick();
		expect(write).toHaveBeenCalledTimes(2);
		expect(calls[1].payload).toEqual({ content: 'v2', draftId: 'd1' }); // one draft, replaced
		calls[1].resolve({ ok: true, draftId: 'd1' });
		expect(await second).toBe(true);
		expect(q.isDirty('v2')).toBe(false);
		expect(q.state.status).toBe('saved');
	});

	it('lets two saves that waited on the same one write once between them, never as two drafts', async () => {
		const { calls, write } = deferredWrites();
		let draftId: string | undefined;
		let content = 'v1';
		const q = new SaveQueue<{ content: string; draftId?: string }>({
			write: async (payload, generation) => {
				const r = await write(payload, generation);
				if (r.ok) draftId = r.draftId;
				return r;
			}
		});
		const take = () => ({ snapshot: content, payload: { content, draftId } });
		const autosave = q.save(take);
		await tick();
		content = 'v2';
		// Close pressed twice (or close plus an account switch) during the autosave.
		const closeA = q.save(take);
		const closeB = q.save(take);
		calls[0].resolve({ ok: true, draftId: 'd1' });
		await autosave;
		await tick();
		expect(write).toHaveBeenCalledTimes(2);
		expect(calls[1].payload).toEqual({ content: 'v2', draftId: 'd1' });
		calls[1].resolve({ ok: true, draftId: 'd2' });
		expect(await closeA).toBe(true);
		expect(await closeB).toBe(true);
		expect(write).toHaveBeenCalledTimes(2);
	});

	it('cannot be given responses out of order, because the second write starts after the first answers', async () => {
		const { calls, write } = deferredWrites();
		const q = new SaveQueue({ write });
		let content = 'a';
		const p1 = q.save(() => ({ snapshot: content, payload: content }));
		await tick();
		content = 'b';
		const p2 = q.save(() => ({ snapshot: content, payload: content }));
		await tick();
		expect(calls).toHaveLength(1);
		calls[0].resolve({ ok: true });
		await p1;
		await tick();
		calls[1].resolve({ ok: true });
		await p2;
		expect(q.state.savedSnapshot).toBe('b');
	});

	it('reports a failed save as an error, and a retry that works as saved', async () => {
		const { calls, write } = deferredWrites();
		const q = new SaveQueue({ write });
		const take = () => ({ snapshot: 'v1', payload: 'v1' });
		const failing = q.save(take);
		await tick();
		calls[0].resolve({ ok: false, error: 'server said no' });
		expect(await failing).toBe(false);
		expect(q.state.status).toBe('error');
		expect(saveStatusText(q.state, true, new Date())).toBe('Couldn’t save');
		expect(q.isDirty('v1')).toBe(true);

		const retry = q.save(take);
		await tick();
		calls[1].resolve({ ok: true, draftId: 'd1' });
		expect(await retry).toBe(true);
		expect(q.state.status).toBe('saved');
	});

	it('treats an unreachable server (offline) as a failure, never a success', async () => {
		const q = new SaveQueue({ write: () => Promise.reject(new TypeError('Failed to fetch')) });
		expect(await q.save(() => ({ snapshot: 'v1', payload: 'v1' }))).toBe(false);
		expect(q.state.status).toBe('error');
		expect(q.state.savedAt).toBeNull();
	});

	it('lets a save for a message no longer open change nothing about the new one', async () => {
		const { calls, write } = deferredWrites();
		const q = new SaveQueue({ write });
		const old = q.save(() => ({ snapshot: 'old message', payload: 'old' }));
		await tick();
		q.reset('reply as opened'); // Reply pressed while the old message was saving
		calls[0].resolve({ ok: true, draftId: 'old-draft' });
		expect(await old).toBe(true);
		expect(q.state.generation).toBe(1);
		expect(q.state.savedSnapshot).toBe('reply as opened');
		expect(q.state.status).toBe('idle');
		expect(calls[0].generation).toBe(0);
	});

	it('waits for a save under way before closing, then writes the last keystrokes', async () => {
		const { calls, write } = deferredWrites();
		const q = new SaveQueue({ write });
		let content = 'draft';
		void q.save(() => ({ snapshot: content, payload: content }));
		await tick();
		content = 'draft, finished';
		const settled = q.settle();
		calls[0].resolve({ ok: true });
		await settled;
		expect(q.busy).toBe(false);
		const closing = q.save(() => ({ snapshot: content, payload: content }));
		await tick();
		calls[1].resolve({ ok: true });
		expect(await closing).toBe(true);
		expect(q.isDirty(content)).toBe(false);
	});

	it('writes nothing when the composer declines (a file still uploading)', async () => {
		const write = vi.fn();
		const q = new SaveQueue({ write });
		expect(await q.save(() => null)).toBe(false);
		expect(write).not.toHaveBeenCalled();
		expect(q.state.status).toBe('idle');
	});

	it('does not write again when nothing changed since the last save', async () => {
		const write = vi.fn(async () => ({ ok: true }));
		const q = new SaveQueue({ write });
		await q.save(() => ({ snapshot: 'same', payload: 'same' }));
		await q.save(() => ({ snapshot: 'same', payload: 'same' }));
		expect(write).toHaveBeenCalledTimes(1);
	});
});

describe('saveStatusText', () => {
	const at = new Date('2026-12-14T10:00:00Z');
	const saved = { status: 'saved' as const, savedAt: at, savedSnapshot: 'x', generation: 0 };

	it('says Saving… while a write is on its way', () => {
		expect(saveStatusText({ ...saved, status: 'saving' }, true, at)).toBe('Saving…');
	});

	it('says Saved just now, then how long ago', () => {
		expect(saveStatusText(saved, false, new Date(at.getTime() + 20_000))).toBe('Saved just now');
		expect(saveStatusText(saved, false, new Date(at.getTime() + 61_000))).toBe('Saved 1 minute ago');
		expect(saveStatusText(saved, false, new Date(at.getTime() + 5 * 60_000))).toBe('Saved 5 minutes ago');
	});

	it('says nothing about saving once there are newer edits', () => {
		expect(saveStatusText(saved, true, at)).toBe('');
	});
});
