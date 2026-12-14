<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { onDestroy, untrack } from 'svelte';
	import { cornerWindow } from '$lib/transitions';
	import { DURATION, EASE } from '$lib/motion';
	import { MailEditor, NO_FORMAT, type FormatFlags } from '$lib/editor/mail-editor';
	import {
		applySignature,
		drawnInlineParts,
		hasWrittenContent,
		incomingBody,
		isLegacyDraft,
		outgoingBody
	} from '$lib/editor/body-html';
	import type { IconName } from '$lib/icons';

	import {
		composer,
		setMode,
		setSignature,
		setFromIdentity,
		closeCompose,
		closeRequests,
		setComposerLeaveGuard
	} from '$lib/stores/compose';
	import { userState } from '$lib/stores/userState';
	import { resolveSignatureForIdentity, getSignatureById } from '$lib/utils/signatures';
	import { compressImageForBody } from '$lib/utils/image-compress';
	import { showToast } from '$lib/stores/toast';
	import { afterScheduling, type ScheduledSend } from '$lib/stores/outbox';
	import {
		formatSendDate,
		fromInputValues,
		sendLaterPresets,
		toInputValues,
		type SendLaterPreset
	} from '$lib/utils/send-later';
	import { rememberRecipients } from '$lib/utils/recent-recipients';
	import type { ComposeAttachment } from '$lib/jmap/types';
	import SignaturePicker from './SignaturePicker.svelte';
	import FromPicker from './FromPicker.svelte';
	import RecipientInput from './RecipientInput.svelte';
	import { page } from '$app/state';
	import { shortcutLabel } from '$lib/utils/platform';
	import { SaveQueue, saveStatusText, type SaveQueueState } from '$lib/composer/save-queue';
	import { now } from '$lib/stores/now';
	import { readerSlot, slotUsable } from '$lib/stores/reader-slot';
	import {
		readFormattingOpen,
		rememberFormattingOpen,
		rememberMode,
		type WritingMode
	} from '$lib/composer/modes';
	import type { ComposerMode } from '$lib/stores/compose';

	let to = $state('');
	let cc = $state('');
	let bcc = $state('');
	let subject = $state('');
	let body = $state('');
	let inReplyTo = $state('');
	let references = $state('');
	let draftId = $state<string | undefined>(undefined);
	let isForward = $state(false);
	let showCc = $state(false);
	let showBcc = $state(false);
	let sending = $state(false);
	let savingDraft = $state(false);
	let discarding = $state(false);
	let error = $state('');
	let importance = $state<'high' | 'normal' | 'low'>('normal');
	let confirmingDiscard = $state(false);

	// --- Draft saving ---
	// One save at a time, through the queue (see $lib/composer/save-queue):
	// it remembers what was last written to the server (or loaded from it) as
	// a snapshot string, and the composer is "dirty" when the current snapshot
	// differs. A save only ever counts the content it carried as saved.
	let saveState = $state<SaveQueueState>({ status: 'idle', savedAt: null, savedSnapshot: '', generation: 0 });
	const queue = new SaveQueue<Record<string, unknown>>({
		write: async (payload) => {
			// The message this save belongs to: called right after `take`, so
			// it is the one that was open when the save started.
			const gen = messageGen;
			const result = await postApi('/api/draft', payload);
			if (result.ok && result.draftId) savedDraftIds.set(gen, result.draftId);
			if (result.ok && gen === messageGen) draftId = result.draftId;
			return result;
		},
		onChange: (state) => (saveState = state)
	});
	let lastSession = 0;

	// --- Attachments ---
	let attachments = $state<ComposeAttachment[]>([]);
	/** Inline parts of the quoted or forwarded message (see inlineAttachments). */
	let inlineParts = $state<ComposeAttachment[]>([]);
	let pendingUploads = $state<{ id: number; name: string; size: number }[]>([]);
	let nextUploadId = 0;
	/**
	 * Which message the composer holds: bumped each time another one is put in
	 * it (Reply while writing, a draft reopened). Uploads and saves take a
	 * while, and one that finishes after the switch belongs to the message
	 * that started it: an upload used to land on the next message (a reply to
	 * someone else), and a save gave it the first message's draft id, so its
	 * own next save deleted that draft.
	 */
	let messageGen = 0;
	/** The draft each message's last finished save made, for the save that follows it. */
	const savedDraftIds = new Map<number, string>();
	let fileInputEl = $state<HTMLInputElement | undefined>();
	/** The composer window itself; keyboard shortcuts act only while focus is inside it. */
	let shellEl = $state<HTMLDivElement | undefined>();

	// --- Inline link popover (replaces window.prompt) ---
	// Toolbar menus and popovers: one open at a time, closed by any click
	// outside a [data-menu-root].
	type MenuName = 'size' | 'color' | 'align' | 'more' | 'emoji' | 'link' | 'importance' | 'schedule';
	let openMenu = $state<MenuName | null>(null);

	// --- Send later ---
	let presets = $state<SendLaterPreset[]>([]);
	let pickingTime = $state(false);
	let pickDate = $state('');
	let pickTime = $state('');
	let pickError = $state('');
	let linkUrl = $state('');

	const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

	function formatBytes(n: number): string {
		if (n < 1024) return `${n} B`;
		if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
		return `${(n / (1024 * 1024)).toFixed(1)} MB`;
	}

	let editorEl = $state<HTMLDivElement | undefined>();
	let editor: MailEditor | null = $state(null);
	// What the toolbar shows as pressed, for the text at the cursor. Set on
	// every change of content or selection.
	let fmt = $state<FormatFlags>(NO_FORMAT);
	let lastMode: ComposerMode = 'closed';
	// The signature the body holds now: 'unset' until the first one is put in,
	// 'kept' for a draft or an undone send, whose own signature stays.
	let lastAppliedSignatureId: number | null | 'unset' | 'kept' = 'unset';

	const EMOJIS = ['😀','😂','🙂','😊','😉','😍','🤔','😅','🙏','👍','👎','👏','🙌','💪','❤️','🎉','🔥','✨','✅','❌','⚠️','💡','🚀','⭐'];

	// Subject shown in minimized title bar / header
	// "Draft" only for a draft you opened, not once auto-save has given a
	// new message a draft id.
	let openedDraft = $state(false);
	let displayTitle = $derived(subject || (inReplyTo ? 'Reply' : isForward ? 'Forward' : openedDraft ? 'Draft' : 'New message'));

	onDestroy(() => editor?.dispose());

	// Build the editor on first open. It stays alive across mode switches
	// (popup, full screen, minimized) so the selection, the undo history and
	// the scroll position survive them.
	function initEditor(initialContent: string) {
		if (editor || !editorEl) return;
		editor = new MailEditor(editorEl, {
			html: initialContent,
			fontFamily: composerFont,
			fontSize: composerFontSize,
			onChange: (html) => {
				body = html;
			},
			onUpdate: () => {
				fmt = editor?.format() ?? NO_FORMAT;
				updateBubble();
			},
			onPasteImage: pastedImage
		});
		// A reply is written on the first line, above what it answers.
		editor.cursorToStart();
		fmt = editor.format();
		placeFocus();
	}

	// Where typing starts when a message opens: in the body when it already
	// has someone to go to (a reply, a mail link, a draft), in To when it
	// doesn't (a new message, a forward).
	function placeFocus() {
		if (to.trim()) editor?.focus();
		else shellEl?.querySelector<HTMLInputElement>('input[aria-label="To"]')?.focus();
	}

	// A picture pasted into the message: made small enough to send in the
	// body rather than going in at the size the screenshot was taken.
	async function pastedImage(file: File): Promise<string | null> {
		if (file.size > 15 * 1024 * 1024) {
			showToast({ message: 'Image too large (15MB max)' });
			return null;
		}
		try {
			return await compressImageForBody(file);
		} catch (err) {
			console.error('paste image compression failed', err);
			showToast({ message: 'Could not paste image' });
			return null;
		}
	}

	// The body as the editor has it this instant. `body` follows the editor
	// a frame behind (see MailEditor), which is soon enough for the screen
	// but not for a send or a save made right after the last keystroke.
	function syncBody(): string {
		if (editor) body = editor.getHTML();
		return body;
	}

	// Which way the line at the cursor reads: what the direction button
	// shows, and which side a line with no alignment of its own sits on.
	const isRtl = $derived(fmt.direction === 'rtl');

	function alignIcon(): IconName {
		if (fmt.align === 'center') return 'align-center';
		if (fmt.align === 'right') return 'align-right';
		if (fmt.align === 'left') return 'align-left';
		return isRtl ? 'align-right' : 'align-left';
	}

	function openLinkPopover() {
		// Takes in the whole link when the cursor is in one, so it is the
		// link that is changed and not a new one put inside it.
		linkUrl = editor?.currentLink() ?? '';
		openMenu = 'link';
	}

	function applyLink() {
		const url = linkUrl.trim();
		if (!url) {
			editor?.setLink(null);
		} else {
			const href = /^[a-z]+:|^\//i.test(url) ? url : `https://${url}`;
			editor?.setLink(href);
		}
		openMenu = null;
	}

	function insertEmoji(emoji: string) {
		editor?.insertText(emoji);
		openMenu = null;
	}

	function toggleMenu(name: MenuName) {
		if (name === 'link') return openMenu === 'link' ? (openMenu = null) : openLinkPopover();
		openMenu = openMenu === name ? null : name;
	}

	function toggleSendLater() {
		if (openMenu === 'schedule') {
			openMenu = null;
			return;
		}
		presets = sendLaterPresets(new Date());
		({ date: pickDate, time: pickTime } = toInputValues(presets[0].at));
		pickingTime = false;
		pickError = '';
		openMenu = 'schedule';
	}

	function sendAtPicked() {
		const at = fromInputValues(pickDate, pickTime);
		if (!at || at.getTime() < Date.now() + 60_000) {
			pickError = 'Pick a time in the future';
			return;
		}
		void handleSend(at);
	}

	function closeMenusOnOutsideClick(e: PointerEvent) {
		if (openMenu && !(e.target as Element | null)?.closest('[data-menu-root]')) openMenu = null;
	}

	// Text size: four steps, like Gmail, instead of an 8-72pt list.
	const TEXT_SIZES = [
		{ label: 'Small', size: '10pt' },
		{ label: 'Normal', size: null },
		{ label: 'Large', size: '14pt' },
		{ label: 'Huge', size: '18pt' }
	] as const;

	function setTextSize(size: string | null) {
		editor?.setTextSize(size);
		openMenu = null;
	}

	const TEXT_COLORS = ['#d1242f', '#bc4c00', '#9a6700', '#1a7f37', '#0969da', '#8250df', '#bf3989', '#6e7781'];

	function setTextColor(color: string | null) {
		editor?.setTextColor(color);
		openMenu = null;
	}

	function setAlign(align: 'left' | 'center' | 'right') {
		editor?.setAlign(align);
		openMenu = null;
	}

	function run(command: (e: MailEditor) => void) {
		if (editor) command(editor);
		openMenu = null;
	}

	// --- Selection menu ---
	// Bold, italic, link and the like float over selected text, so the
	// common formatting is where you're looking rather than in the toolbar.
	let bodyEl = $state<HTMLDivElement | undefined>();
	let bubble = $state<{ x: number; y: number; below: boolean } | null>(null);

	function updateBubble() {
		const rect = bodyEl ? editor?.selectionRect() : null;
		if (!rect || !bodyEl) return (bubble = null);
		const box = bodyEl.getBoundingClientRect();
		const half = 110;
		const x = Math.min(Math.max((rect.left + rect.right) / 2 - box.left, half), box.width - half);
		// Above the selection, unless that would put it outside the scrolling
		// body (the first lines), where it would be clipped; then below.
		const top = rect.top - box.top;
		const below = top < 48;
		const y = below ? rect.bottom - box.top + 6 : top - 6;
		bubble = { x, y: y + bodyEl.scrollTop, below };
	}

	// --- Attachment upload ---
	function triggerFilePick() {
		fileInputEl?.click();
	}

	async function handleFiles(list: FileList | null) {
		if (!list || list.length === 0) return;
		for (const file of Array.from(list)) {
			if (file.size > MAX_ATTACHMENT_BYTES) {
				showToast({ message: `"${file.name}" exceeds the 25MB limit` });
				continue;
			}
			// Use a stable primitive ID rather than object identity. Values placed
			// inside a Svelte $state array may be exposed through a proxy, so the
			// original object is not a reliable removal key in the finally block.
			const marker = { id: nextUploadId++, name: file.name, size: file.size };
			const gen = messageGen;
			pendingUploads = [...pendingUploads, marker];
			try {
				const fd = new FormData();
				fd.append('file', file);
				const res = await fetch('/api/upload', { method: 'POST', body: fd });
				const data = await res.json();
				if (gen !== messageGen) {
					// Another message is open now; this file was for the one before.
					if (res.ok && data.blobId) showToast({ message: `"${file.name}" finished uploading after you left that message, so it wasn't attached` });
				} else if (res.ok && data.blobId) {
					attachments = [...attachments, data as ComposeAttachment];
				} else {
					showToast({ message: data.error ?? `Could not upload "${file.name}"` });
				}
			} catch {
				showToast({ message: `Could not upload "${file.name}"` });
			} finally {
				pendingUploads = pendingUploads.filter((p) => p.id !== marker.id);
			}
		}
		if (fileInputEl) fileInputEl.value = '';
	}

	function removeAttachment(blobId: string) {
		attachments = attachments.filter((a) => a.blobId !== blobId);
	}

	let dragOver = $state(false);

	function handleDragOver(e: DragEvent) {
		if (!e.dataTransfer?.types.includes('Files')) return;
		e.preventDefault();
		dragOver = true;
	}

	function handleDrop(e: DragEvent) {
		if (!e.dataTransfer?.types.includes('Files')) return;
		e.preventDefault();
		dragOver = false;
		handleFiles(e.dataTransfer.files);
	}

	const totalAttachmentBytes = $derived(attachments.reduce((sum, a) => sum + (a.size ?? 0), 0));

	// The account's default composer font, as a CSS font stack.
	const composerFont = $derived(fontStack(String(page.data.composerFont ?? 'Calibri')));
	const composerFontSize = $derived(`${Number(page.data.composerFontSize) || 12}pt`);

	function fontStack(name: string): string {
		const quoted = /\s/.test(name) ? `'${name}'` : name;
		const generic = /georgia|times|garamond|serif$/i.test(name) && !/sans/i.test(name) ? 'serif' : 'sans-serif';
		return `${quoted}, ${generic}`;
	}


	// The pictures the body still draws from the message it quotes or
	// forwards, sent along as inline parts so they show for the reader too.
	// One that was deleted from the body isn't sent.
	function inlineAttachments(html: string): ComposeAttachment[] {
		return drawnInlineParts(html, inlineParts);
	}

	function buildPayload() {
		const html = syncBody();
		return {
			to,
			cc,
			bcc,
			subject,
			// As sent: wrapped in the default font and the editor's line
			// height, so recipients see what the editor showed and not their
			// own mail client's defaults.
			body: outgoingBody(html, composerFont, composerFontSize),
			inReplyTo,
			references,
			draftId,
			fromIdentityId: $composer.fromIdentityId,
			attachments: [...attachments, ...inlineAttachments(html)],
			importance
		};
	}

	function snapshot(): string {
		return JSON.stringify([to, cc, bcc, subject, body, importance, attachments.map((a) => a.blobId), $composer.fromIdentityId]);
	}

	const isDirty = $derived(snapshot() !== saveState.savedSnapshot);

	// What was written, not counting the signature or the quoted message: a
	// fresh composer holding only the auto-inserted signature isn't worth a
	// draft.
	function bodyHasUserText(): boolean {
		return hasWrittenContent(body);
	}

	function hasContent(): boolean {
		return !!(to.trim() || cc.trim() || bcc.trim() || subject.trim() || attachments.length > 0 || bodyHasUserText());
	}

	async function postApi(
		endpoint: string,
		payload: Record<string, unknown> = buildPayload()
	): Promise<{ ok: boolean; error?: string; draftId?: string; scheduled?: ScheduledSend }> {
		const res = await fetch(endpoint, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload)
		});
		const result = await res.json();
		if (result.success) return { ok: true, draftId: result.draftId, scheduled: result.scheduled };
		return { ok: false, error: result.error ?? `Server error (${res.status})`, draftId: result.draftId };
	}

	/**
	 * Save the open message as a draft without closing. True when what it
	 * holds now is saved. Asked for while a save is on its way (Save draft
	 * during an autosave), it waits for that one and then writes the latest.
	 */
	async function saveDraftNow(): Promise<boolean> {
		return queue.save(() => {
			if (pendingUploads.length > 0) return null;
			// The editor's latest first: the snapshot is what this save writes, so
			// a keystroke from just now isn't counted as saved without being sent.
			syncBody();
			return { snapshot: snapshot(), payload: buildPayload() };
		});
	}

	// Auto-save on the interval from Settings > Composer, which used to be
	// stored and never read.
	$effect(() => {
		if ($composer.mode === 'closed') return;
		const seconds = Math.min(300, Math.max(5, Number(page.data.autoSaveInterval) || 10));
		const timer = setInterval(() => {
			if (sending || savingDraft || discarding || queue.busy || !isDirty || !hasContent()) return;
			void saveDraftNow();
		}, seconds * 1000);
		return () => clearInterval(timer);
	});

	// Beside Save draft, what the last save did: Saving…, Saved just now (only
	// while nothing has changed since), or Couldn't save with a Retry.
	const saveStatusLine = $derived(saveStatusText(saveState, isDirty, new Date($now)));

	/**
	 * Send now, or at `sendAt`. With Undo send on, "now" is a few seconds
	 * out; either way the server holds the message and sends it, and Undo
	 * brings it back here as it is now.
	 */
	async function handleSend(sendAt?: Date) {
		openMenu = null;
		if (!to.trim() && !cc.trim() && !bcc.trim()) {
			error = 'Recipient is required';
			return;
		}
		if (pendingUploads.length > 0) {
			error = 'Wait for attachments to finish uploading';
			return;
		}
		sending = true;
		error = '';
		// An auto-save may be on its way. Sent alongside it, both started from
		// the same old draft: the message went out and a copy of it stayed in
		// Drafts. Send once it is done, replacing the draft it made.
		await queue.settle();
		const restore = {
			to,
			cc,
			bcc,
			subject,
			body: syncBody(),
			inReplyTo,
			references,
			attachments: [...attachments],
			inlineParts: [...inlineParts],
			importance,
			fromIdentityId: $composer.fromIdentityId
		};
		try {
			const result = await postApi('/api/send', {
				...buildPayload(),
				...(sendAt && { sendAt: sendAt.toISOString() })
			});
			if (result.ok) {
				rememberRecipients([
					...to.split(','),
					...cc.split(','),
					...bcc.split(',')
				]);
				closeCompose();
				if (result.scheduled) afterScheduling(result.scheduled, restore);
				else showToast({ message: 'Message sent' });
			} else {
				// A failed send is kept as a draft; carry on with that one.
				if (result.draftId) {
					draftId = result.draftId;
					queue.markSaved(snapshot());
				}
				error = result.error ?? 'Failed to send';
			}
		} catch {
			error = 'Network error';
		} finally {
			sending = false;
		}
	}

	async function handleSaveDraft() {
		if (pendingUploads.length > 0) {
			error = 'Wait for attachments to finish uploading';
			return;
		}
		savingDraft = true;
		error = '';
		try {
			// Saves and stays open; closing is the X (which also saves). A failure
			// shows beside the button (Couldn't save, with Retry), not twice.
			await saveDraftNow();
		} finally {
			savingDraft = false;
		}
	}

	/**
	 * The X. It used to run Discard, which deleted a saved draft and threw
	 * away anything unsaved. Now it saves first and only closes once the
	 * draft is safe; if saving fails the composer stays open.
	 */
	// The corner's Compose button closes an open composer the same way.
	let seenCloseRequest = 0;
	$effect(() => {
		const n = $closeRequests;
		if (n === seenCloseRequest) return;
		seenCloseRequest = n;
		untrack(() => void closeComposer());
	});

	/** Save (when there is anything to keep) and close. True once closed. */
	async function closeComposer(): Promise<boolean> {
		if ($composer.mode === 'closed') return true;
		if (sending || discarding) return false;
		confirmingDiscard = false;
		// An auto-save under way may have started before the last keystrokes.
		await queue.settle();
		if (isDirty && hasContent()) {
			if (pendingUploads.length > 0) {
				error = 'Wait for attachments to finish uploading';
				return false;
			}
			if (!(await saveDraftNow())) {
				error = 'Could not save the draft. Try again, or use Discard to throw it away.';
				return false;
			}
			showToast({ message: 'Draft saved' });
		}
		closeCompose();
		return true;
	}

	// Switching account saves and closes the message first (see
	// canLeaveComposer). If it can't, it comes out of the corner to say why.
	$effect(() =>
		setComposerLeaveGuard(async () => {
			const closed = await closeComposer();
			if (!closed && $composer.mode === 'minimized') setMode('popup');
			return closed;
		})
	);

	function requestDiscard() {
		// Nothing to lose: discard straight away.
		if (!draftId && !hasContent()) return handleDiscard();
		confirmingDiscard = true;
	}

	async function handleDiscard() {
		if (draftId) {
			discarding = true;
			try {
				await fetch('/api/discard', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ draftId })
				});
			} catch {
				/* best effort */
			} finally {
				discarding = false;
			}
		}
		closeCompose();
	}

	// --- Writing modes: Integrated, Floating (popup), Focus (fullscreen) ---
	//
	// One composer and one editor throughout: a mode only moves this window,
	// so the draft, its selection and its undo history go along unchanged.

	/** The way of writing to come back to from Focus or the minimised bar. */
	let lastOpenMode = $state<WritingMode>('popup');
	$effect(() => {
		const mode = $composer.mode;
		if (mode === 'integrated' || mode === 'popup') untrack(() => (lastOpenMode = mode));
	});

	/** Integrated, when the empty reading pane is there to write in; otherwise Floating. */
	function openModeFor(wanted: WritingMode): WritingMode {
		return wanted === 'integrated' && !slotUsable($readerSlot) ? 'popup' : wanted;
	}

	/** A way of writing picked with the header buttons: used, and remembered. */
	function chooseMode(mode: WritingMode) {
		const next = openModeFor(mode);
		setMode(next);
		rememberMode(next);
	}

	function toggleFullscreen() {
		if ($composer.mode === 'fullscreen') chooseMode(lastOpenMode);
		else chooseMode('fullscreen');
	}

	function minimize() {
		setMode('minimized');
	}

	function restoreFromMinimized() {
		setMode(openModeFor(lastOpenMode));
	}

	// Integrated mode lays this window over the empty reading pane. When the
	// pane goes (a message opened in it, the pane switched off, the window
	// narrowed), the message moves to Floating; that isn't a choice, so the
	// remembered mode stays.
	let slotRect = $state<{ top: number; left: number; width: number; height: number } | null>(null);
	$effect(() => {
		if ($composer.mode !== 'integrated') {
			slotRect = null;
			return;
		}
		const node = $readerSlot;
		if (!slotUsable(node)) {
			untrack(() => setMode('popup'));
			return;
		}
		const measure = () => {
			if (!slotUsable(node)) {
				setMode('popup');
				return;
			}
			const r = node.getBoundingClientRect();
			slotRect = { top: r.top, left: r.left, width: r.width, height: r.height };
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(node);
		window.addEventListener('resize', measure);
		// The pane can move without changing size (the sidebar folding away).
		const timer = setInterval(measure, 500);
		return () => {
			observer.disconnect();
			window.removeEventListener('resize', measure);
			clearInterval(timer);
		};
	});

	// The formatting bar (Aa): shown or hidden as last left, on this device.
	let formattingOpen = $state(readFormattingOpen());
	function toggleFormatting() {
		formattingOpen = !formattingOpen;
		rememberFormattingOpen(formattingOpen);
	}

	// From, when there is only one address to send from: nothing to choose,
	// so it stays folded away until asked for.
	let showFrom = $state(false);
	const singleIdentity = $derived($userState.identities.length === 1 ? $userState.identities[0] : null);

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && confirmingDiscard) {
			confirmingDiscard = false;
			return;
		}
		if (e.key === 'Escape' && openMenu) {
			openMenu = null;
			return;
		}
		if (e.key === 'Escape' && $composer.mode === 'fullscreen') {
			chooseMode(lastOpenMode);
			return;
		}
		// Cmd/Ctrl+Enter sends from anywhere in the composer: the editor, the
		// recipients, the subject. Not from the rest of the page, where the
		// search box or Zajel's prompt may have the focus while a draft sits
		// open in the corner.
		if (
			(e.metaKey || e.ctrlKey) &&
			e.key === 'Enter' &&
			$composer.mode !== 'closed' &&
			$composer.mode !== 'minimized' &&
			shellEl?.contains(document.activeElement) &&
			!sending &&
			!savingDraft
		) {
			e.preventDefault();
			handleSend();
		}
	}

	// Sync local state from the store on each fresh open.
	// We detect "open" as a transition from `closed` → anything else and
	// avoid clobbering local edits on subsequent mode toggles.
	function loadFromStore() {
		const s = $composer;
		messageGen++;
		to = s.to;
		cc = s.cc;
		bcc = s.bcc;
		subject = s.subject;
		// Cleaned before the editor sees it: a quoted message is someone
		// else's HTML. A draft from the old editor opens with its spacing.
		body = incomingBody(s.body, {
			images: s.images,
			legacyParagraphs: !!s.draftId && isLegacyDraft(s.body)
		});
		inReplyTo = s.inReplyTo ?? '';
		references = s.references ?? '';
		draftId = s.draftId;
		openedDraft = !!s.draftId;
		isForward = !!s.isForward;
		showCc = !!s.cc;
		showBcc = !!s.bcc;
		error = '';
		importance = s.importance ?? 'normal';
		attachments = [...(s.attachments ?? [])];
		inlineParts = [...(s.inlineParts ?? [])];
		pendingUploads = [];
		openMenu = null;
		bubble = null;
		confirmingDiscard = false;
		// A draft, or a send being undone, comes with the signature it was
		// written with; that one stays until another is picked.
		lastAppliedSignatureId = s.draftId ? 'kept' : 'unset';
		// What was opened counts as saved: an untouched reply or draft isn't
		// written back just for being opened.
		queue.reset(snapshot());
	}

	$effect(() => {
		const mode = $composer.mode;
		const session = $composer.session;
		if (lastMode === 'closed' && mode !== 'closed') {
			loadFromStore();
		} else if (mode !== 'closed' && session !== lastSession && lastSession !== 0) {
			// Reply (or New message) while already writing one: this used to be
			// ignored, leaving the old message in place. Keep the old one as a
			// draft, then switch to the new one.
			if (isDirty && hasContent()) {
				// Saved even with a file still uploading (it can't come along):
				// skipping the save lost what was written, and left the draft
				// to be deleted by the next message's save.
				const payload = buildPayload();
				const gen = messageGen;
				const settled = queue.settle();
				const leftBehind = pendingUploads.map((p) => p.name);
				void (async () => {
					// After a save of it already under way, replacing the draft that made.
					await settled;
					const r = await postApi('/api/draft', { ...payload, draftId: savedDraftIds.get(gen) ?? payload.draftId });
					savedDraftIds.delete(gen);
					if (r.ok) {
						showToast({
							message: leftBehind.length
								? `Your other message was saved as a draft, without ${leftBehind.join(', ')} (still uploading)`
								: 'Your other message was saved as a draft'
						});
					} else {
						showToast({ message: 'Your other message could not be saved as a draft' });
					}
				})();
			}
			loadFromStore();
			editor?.setHTML(body);
			placeFocus();
		} else if (lastMode !== 'closed' && mode === 'closed') {
			// Tear the editor down when the composer fully closes: its mount
			// node goes with the {#if}, so an instance left alive would point
			// at a detached element and the next open wouldn't start one.
			editor?.dispose();
			editor = null;
			fmt = NO_FORMAT;
			bubble = null;
		}
		lastMode = mode;
		lastSession = session;
	});

	// Start the editor as soon as its mount node exists. Re-fires on every
	// open, because closing disposed of it.
	$effect(() => {
		if ($composer.mode === 'closed') return;
		if (!editorEl) return;
		if (editor) return;
		initEditor(body);
	});

	// Pick a default From identity (primary, or the first one we have) the
	// first time the composer opens with no explicit fromIdentityId set.
	$effect(() => {
		if ($composer.mode === 'closed') return;
		if (!$userState.loaded) return;
		if ($composer.fromIdentityId !== null) return;
		const ids = $userState.identities;
		if (ids.length === 0) return;
		const primary = ids.find((i) => i.isPrimary) ?? ids[0];
		const wasClean = !isDirty;
		setFromIdentity(primary.jmapId);
		// Filled in by the app, not chosen: an untouched message stays clean.
		if (wasClean) queue.markSaved(snapshot());
	});

	// Auto-resolve signature based on the current From identity. Re-runs
	// whenever fromIdentityId changes (so switching aliases swaps to the
	// per-identity override) UNLESS the user has manually picked one — in
	// which case their choice is respected for the rest of the session.
	$effect(() => {
		if ($composer.mode === 'closed') return;
		if (!$userState.loaded) return;
		if ($composer.signatureManuallyChosen) return;
		// A new message, a reply and a forward all get one. A draft keeps
		// the signature it was saved with.
		if (draftId && lastAppliedSignatureId === 'kept') return;
		const id = resolveSignatureForIdentity($composer.fromIdentityId);
		if (id !== $composer.signatureId) setSignature(id, false);
	});

	// Whenever the chosen signature changes, put it in the body in place of
	// the one there: under what is being written, which in a reply or a
	// forward is above the quoted message (see applySignature).
	$effect(() => {
		const sigId = $composer.signatureId;
		const manual = $composer.signatureManuallyChosen;
		if ($composer.mode === 'closed') return;
		if (!editor) return;
		if (sigId === lastAppliedSignatureId) return;
		// A reopened draft has its signature already; leave it until one is
		// picked from the menu. Applying "none" here used to strip it.
		if (lastAppliedSignatureId === 'kept' && !manual) return;
		untrack(() => {
			if (!editor) return;
			const sig = getSignatureById(sigId);
			const current = syncBody();
			const next = applySignature(current, sig?.html ?? null);
			if (next !== current) {
				const wasClean = !isDirty;
				editor.setHTML(next);
				body = editor.getHTML();
				// Inserted by the app, not typed: an untouched message stays clean.
				if (wasClean) queue.markSaved(snapshot());
			}
			lastAppliedSignatureId = sigId;
		});
	});
</script>

<svelte:window onkeydown={handleKeydown} onpointerdown={closeMenusOnOutsideClick} />

{#snippet markButtons()}
	<button type="button" onclick={() => run((e) => e.toggleBold())} class="fc-btn {fmt.bold ? 'fc-active' : ''}" title="Bold" aria-label="Bold" aria-pressed={fmt.bold}><Icon name="bold" /></button>
	<button type="button" onclick={() => run((e) => e.toggleItalic())} class="fc-btn {fmt.italic ? 'fc-active' : ''}" title="Italic" aria-label="Italic" aria-pressed={fmt.italic}><Icon name="italic" /></button>
	<button type="button" onclick={() => run((e) => e.toggleUnderline())} class="fc-btn {fmt.underline ? 'fc-active' : ''}" title="Underline" aria-label="Underline" aria-pressed={fmt.underline}><Icon name="underline" /></button>
	<button type="button" onclick={() => run((e) => e.toggleStrike())} class="fc-btn {fmt.strike ? 'fc-active' : ''}" title="Strikethrough" aria-label="Strikethrough" aria-pressed={fmt.strike}><Icon name="strikethrough" /></button>
{/snippet}

{#if $composer.mode === 'fullscreen'}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="fixed inset-0 bg-black/60 z-40 animate-compose-backdrop-in" onclick={() => setMode('popup')}></div>
{/if}

{#if $composer.mode !== 'closed'}
	<!-- Single hidden file input drives every attach button across modes. -->
	<input
		bind:this={fileInputEl}
		type="file"
		multiple
		class="hidden"
		onchange={(e) => handleFiles((e.target as HTMLInputElement).files)}
	/>
	<div
		bind:this={shellEl}
		class="composer-shell bg-bg border border-border shadow-[0_16px_48px_rgba(0,0,0,0.5)] flex flex-col z-50"
		in:cornerWindow={{ duration: DURATION.drawer, easing: EASE.enter }}
		out:cornerWindow={{ duration: DURATION.control, easing: EASE.exit }}
		class:composer--integrated={$composer.mode === 'integrated'}
		class:composer--popup={$composer.mode === 'popup'}
		class:composer--fullscreen={$composer.mode === 'fullscreen'}
		class:composer--minimized={$composer.mode === 'minimized'}
		data-composer-mode={$composer.mode}
		style={$composer.mode === 'integrated' && slotRect
			? `top: ${slotRect.top}px; left: ${slotRect.left}px; width: ${slotRect.width}px; height: ${slotRect.height}px;`
			: undefined}
		role="dialog"
		aria-label="Compose email"
		aria-modal={$composer.mode === 'fullscreen'}
	>
		<!-- Title bar. Minimized, it is the whole composer and restores on click. -->
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div
			class="flex items-center justify-between pl-4 pr-2 h-10 bg-surface border-b border-border shrink-0 {$composer.mode === 'minimized' ? 'cursor-pointer' : ''}"
			onclick={() => { if ($composer.mode === 'minimized') restoreFromMinimized(); }}
		>
			<span class="text-sm font-medium text-text truncate flex-1">{displayTitle}</span>
			<div class="flex items-center gap-0.5 shrink-0 ml-2">
				{#if $composer.mode === 'minimized'}
					<button onclick={(e) => { e.stopPropagation(); restoreFromMinimized(); }} aria-label="Restore" title="Restore" class="header-btn">
						<Icon name="restore" size={14} />
					</button>
				{:else}
					<!-- The title bar restores a minimized composer on click, so these
					     must not reach it: Minimize used to restore straight away. -->
					<button onclick={(e) => { e.stopPropagation(); minimize(); }} aria-label="Minimize" title="Minimize" class="header-btn">
						<Icon name="minimize" size={14} />
					</button>
					{#if $composer.mode === 'popup' && slotUsable($readerSlot)}
						<button onclick={(e) => { e.stopPropagation(); chooseMode('integrated'); }} aria-label="Write in the reading pane" title="Write in the reading pane" class="header-btn">
							<Icon name="reading-pane" size={14} />
						</button>
					{:else if $composer.mode === 'integrated'}
						<button onclick={(e) => { e.stopPropagation(); chooseMode('popup'); }} aria-label="Pop out" title="Pop out" class="header-btn">
							<Icon name="restore" size={14} />
						</button>
					{/if}
					<button
						onclick={(e) => { e.stopPropagation(); toggleFullscreen(); }}
						aria-label={$composer.mode === 'fullscreen' ? 'Leave focus' : 'Focus'}
						title={$composer.mode === 'fullscreen' ? 'Leave focus' : 'Focus (full screen)'}
						class="header-btn"
					>
						{#if $composer.mode === 'fullscreen'}
							<Icon name="exit-full-screen" size={14} />
						{:else}
							<Icon name="full-screen" size={14} />
						{/if}
					</button>
				{/if}
				<button onclick={(e) => { e.stopPropagation(); void closeComposer(); }} aria-label="Save draft and close" title="Save draft and close" class="header-btn">
					<Icon name="close" size={14} />
				</button>
			</div>
		</div>

		<!-- Recipient fields -->
		<div class="shrink-0 border-b border-border" class:hidden={$composer.mode === 'minimized'}>
			<FromPicker />
			{#if singleIdentity && showFrom}
				<!-- The only address there is: shown when asked for, nothing to choose. -->
				<div class="flex items-center pl-3 pr-2 py-1.5 border-b border-border/50">
					<span class="text-xs text-text-tertiary w-12 shrink-0">From</span>
					<span class="text-sm text-text-secondary truncate">{singleIdentity.name ? `${singleIdentity.name} <${singleIdentity.email}>` : singleIdentity.email}</span>
					<button type="button" onclick={() => (showFrom = false)} class="ml-auto shrink-0 w-6 h-6 grid place-items-center rounded-md text-text-tertiary hover:text-text hover:bg-surface-hover cursor-pointer" aria-label="Hide From" title="Hide From">
						<Icon name="close" size={12} />
					</button>
				</div>
			{/if}
			<div class="relative">
				<RecipientInput bind:value={to} label="To" />
				{#if !showCc || !showBcc || (singleIdentity && !showFrom)}
					<div class="absolute right-3 top-1.5 flex items-center gap-2">
						{#if singleIdentity && !showFrom}<button type="button" onclick={() => (showFrom = true)} class="text-xs text-text-tertiary hover:text-text cursor-pointer">From</button>{/if}
						{#if !showCc}<button type="button" onclick={() => (showCc = true)} class="text-xs text-text-tertiary hover:text-text cursor-pointer">Cc</button>{/if}
						{#if !showBcc}<button type="button" onclick={() => (showBcc = true)} class="text-xs text-text-tertiary hover:text-text cursor-pointer">Bcc</button>{/if}
					</div>
				{/if}
			</div>
			{#if showCc}
				<RecipientInput bind:value={cc} label="Cc" />
			{/if}
			{#if showBcc}
				<RecipientInput bind:value={bcc} label="Bcc" />
			{/if}
			<div class="flex items-center pl-3 pr-3 py-2">
				<span class="text-xs text-text-tertiary w-12 shrink-0">Subject</span>
				<input bind:value={subject} type="text" dir="auto" aria-label="Subject" class="flex-1 bg-transparent text-[0.9375rem] font-semibold text-text outline-none focus-visible:outline-none!" />
			</div>
		</div>

		{#if error}
			<div class="px-4 py-1.5 bg-danger/10 border-b border-danger/20 shrink-0" class:hidden={$composer.mode === 'minimized'}>
				<p class="text-xs text-danger">{error}</p>
			</div>
		{/if}

		<!-- Editor body — always rendered, hidden when minimized -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			bind:this={bodyEl}
			class="relative flex-1 overflow-y-auto px-5 py-4 min-h-0"
			class:hidden={$composer.mode === 'minimized'}
			ondragover={handleDragOver}
			ondragleave={() => (dragOver = false)}
			ondrop={handleDrop}
		>
			<div
				bind:this={editorEl}
				class="min-h-full mail-editor composer-editor"
				dir="auto"
				style="--composer-font: {composerFont}; --composer-size: {composerFontSize};"
			></div>

			{#if bubble}
				<div
					class="absolute z-30 flex items-center gap-0.5 p-1 rounded-lg border border-border bg-surface shadow-[0_8px_24px_rgba(0,0,0,0.35)] -translate-x-1/2 {bubble.below ? '' : '-translate-y-full'}"
					style="left: {bubble.x}px; top: {bubble.y}px;"
					onmousedown={(e) => e.preventDefault()}
					role="toolbar"
					tabindex="-1"
					aria-label="Format selection"
				>
					{@render markButtons()}
					<div class="fc-sep"></div>
					<button type="button" onclick={openLinkPopover} class="fc-btn {fmt.link ? 'fc-active' : ''}" title="Link" aria-label="Link">
						<Icon name="link" size={16} />
					</button>
					<button type="button" onclick={() => run((e) => e.toggleHighlight())} class="fc-btn {fmt.highlight ? 'fc-active' : ''}" title="Highlight" aria-label="Highlight">
						<Icon name="highlight" size={16} />
					</button>
					<button type="button" onclick={() => run((e) => e.clearFormatting())} class="fc-btn" title="Clear formatting" aria-label="Clear formatting">
						<Icon name="clear-formatting" size={16} />
					</button>
				</div>
			{/if}

			{#if dragOver}
				<div class="absolute inset-2 z-20 flex items-center justify-center rounded-lg border-2 border-dashed border-accent bg-accent/10 pointer-events-none">
					<span class="text-sm font-medium text-accent-fg">Drop files to attach</span>
				</div>
			{/if}
		</div>

		<!-- Attachment tray -->
		{#if attachments.length > 0 || pendingUploads.length > 0}
			<div class="shrink-0 px-4 py-2 flex flex-wrap gap-1.5" class:hidden={$composer.mode === 'minimized'}>
				{#each attachments as a (a.blobId)}
					<span class="inline-flex items-center gap-1.5 h-8 pl-2.5 pr-1 rounded-lg bg-surface border border-border text-xs text-text max-w-[240px]">
						<span class="shrink-0 text-text-tertiary"><Icon name="attachment" size={14} /></span>
						<span class="truncate" title={a.name}>{a.name}</span>
						<span class="shrink-0 text-text-tertiary tabular-nums">{formatBytes(a.size)}</span>
						<button type="button" onclick={() => removeAttachment(a.blobId)} class="shrink-0 w-5 h-5 grid place-items-center rounded-md text-text-tertiary hover:text-text hover:bg-surface-hover cursor-pointer" aria-label={`Remove ${a.name}`}>
							<Icon name="close" size={14} />
						</button>
					</span>
				{/each}
				{#each pendingUploads as u (u.id)}
					<span class="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-surface border border-border text-xs text-text-tertiary max-w-[240px]">
						<Icon name="loading" size={14} class="animate-spin" />
						<span class="truncate">{u.name}</span>
					</span>
				{/each}
				{#if attachments.length > 1}
					<span class="self-center text-xs text-text-tertiary tabular-nums">{formatBytes(totalAttachmentBytes)}</span>
				{/if}
			</div>
		{/if}

		<!-- Formatting bar: the same in the popup and full screen. -->
		<div
			class="shrink-0 flex items-center gap-0.5 flex-wrap px-2 py-1 border-t border-border"
			class:hidden={$composer.mode === 'minimized' || !formattingOpen}
			id="composer-formatting"
			role="toolbar"
			tabindex="-1"
			aria-label="Formatting"
			onmousedown={(e) => {
				// A press on a button here must not take the cursor out of the
				// text: the editor would have to put it back, and a format
				// switched on for the next letters is forgotten when it does.
				if ((e.target as Element).closest('button')) e.preventDefault();
			}}
		>
			<div class="relative" data-menu-root>
				<button type="button" onclick={() => toggleMenu('size')} class="fc-btn {openMenu === 'size' ? 'fc-active' : ''}" title="Text size" aria-label="Text size" aria-haspopup="menu" aria-expanded={openMenu === 'size'}>
					<Icon name="text-size" size={16} />
				</button>
				{#if openMenu === 'size'}
					<div class="absolute bottom-full mb-1 left-0 z-50 w-36 py-1 rounded-lg border border-border bg-surface shadow-[0_8px_24px_rgba(0,0,0,0.35)]" role="menu">
						{#each TEXT_SIZES as t (t.label)}
							<button type="button" role="menuitem" onclick={() => setTextSize(t.size)} class="w-full text-left px-3 py-1.5 text-text hover:bg-surface-hover cursor-pointer" style={t.size ? `font-size: ${t.size}` : ''}>{t.label}</button>
						{/each}
					</div>
				{/if}
			</div>
			<div class="fc-sep"></div>
			{@render markButtons()}
			<div class="relative" data-menu-root>
				<button type="button" onclick={() => toggleMenu('color')} class="fc-btn {openMenu === 'color' ? 'fc-active' : ''}" title="Text color" aria-label="Text color" aria-haspopup="menu" aria-expanded={openMenu === 'color'}>
					<span class="flex flex-col items-center leading-none">
						<Icon name="text-color" size={14} />
						<span class="mt-0.5 h-0.5 w-3.5 rounded-full" style="background: {fmt.textColor ?? 'currentColor'}"></span>
					</span>
				</button>
				{#if openMenu === 'color'}
					<div class="absolute bottom-full mb-1 left-0 z-50 p-2 rounded-lg border border-border bg-surface shadow-[0_8px_24px_rgba(0,0,0,0.35)]" role="menu" aria-label="Text color">
						<div class="grid grid-cols-4 gap-1.5">
							{#each TEXT_COLORS as color}
								<button type="button" role="menuitem" onclick={() => setTextColor(color)} class="w-6 h-6 rounded-full cursor-pointer ring-offset-2 ring-offset-surface hover:ring-2 hover:ring-border" style="background: {color}" aria-label="Color {color}"></button>
							{/each}
						</div>
						<button type="button" role="menuitem" onclick={() => setTextColor(null)} class="mt-2 w-full text-left px-1 py-1 text-xs text-text-secondary hover:text-text cursor-pointer">Default color</button>
					</div>
				{/if}
			</div>
			<button type="button" onclick={() => run((e) => e.toggleHighlight())} class="fc-btn {fmt.highlight ? 'fc-active' : ''}" title="Highlight" aria-label="Highlight" aria-pressed={fmt.highlight}>
				<Icon name="highlight" size={16} />
			</button>
			<div class="fc-sep"></div>
			<button type="button" onclick={() => run((e) => e.toggleBulletList())} class="fc-btn {fmt.bulletList ? 'fc-active' : ''}" title="Bulleted list" aria-label="Bulleted list" aria-pressed={fmt.bulletList}>
				<Icon name="bulleted-list" size={16} />
			</button>
			<button type="button" onclick={() => run((e) => e.toggleNumberedList())} class="fc-btn {fmt.numberedList ? 'fc-active' : ''}" title="Numbered list" aria-label="Numbered list" aria-pressed={fmt.numberedList}>
				<Icon name="numbered-list" size={16} />
			</button>
			<button type="button" onclick={() => run((e) => e.toggleQuote())} class="fc-btn {fmt.quote ? 'fc-active' : ''}" title="Quote" aria-label="Quote" aria-pressed={fmt.quote}>
				<Icon name="quote" size={16} />
			</button>
			<div class="relative" data-menu-root>
				<button type="button" onclick={() => toggleMenu('align')} class="fc-btn {openMenu === 'align' ? 'fc-active' : ''}" title="Align" aria-label="Align" aria-haspopup="menu" aria-expanded={openMenu === 'align'}>
					<Icon name={alignIcon()} size={16} />
				</button>
				{#if openMenu === 'align'}
					<div class="absolute bottom-full mb-1 left-0 z-50 flex gap-0.5 p-1 rounded-lg border border-border bg-surface shadow-[0_8px_24px_rgba(0,0,0,0.35)]" role="menu" aria-label="Align">
						<button type="button" role="menuitem" onclick={() => setAlign('left')} class="fc-btn" title="Align left" aria-label="Align left"><Icon name="align-left" size={16} /></button>
						<button type="button" role="menuitem" onclick={() => setAlign('center')} class="fc-btn" title="Center" aria-label="Center"><Icon name="align-center" size={16} /></button>
						<button type="button" role="menuitem" onclick={() => setAlign('right')} class="fc-btn" title="Align right" aria-label="Align right"><Icon name="align-right" size={16} /></button>
					</div>
				{/if}
			</div>
			<div class="fc-sep"></div>
			<button type="button" onclick={() => run((e) => e.clearFormatting())} class="fc-btn" title="Clear formatting" aria-label="Clear formatting">
				<Icon name="clear-formatting" size={16} />
			</button>
			<div class="relative" data-menu-root>
				<button type="button" onclick={() => toggleMenu('more')} class="fc-btn {openMenu === 'more' ? 'fc-active' : ''}" title="More formatting" aria-label="More formatting" aria-haspopup="menu" aria-expanded={openMenu === 'more'}>
					<Icon name="more" size={16} />
				</button>
				{#if openMenu === 'more'}
					<div class="absolute bottom-full mb-1 left-0 z-50 w-48 py-1 rounded-lg border border-border bg-surface shadow-[0_8px_24px_rgba(0,0,0,0.35)] text-sm" role="menu">
						{#if fmt.inTable}
							<button type="button" role="menuitem" onclick={() => run((e) => e.tableOperation('insertBelow'))} class="w-full text-left px-3 py-1.5 text-text hover:bg-surface-hover cursor-pointer">Add row</button>
							<button type="button" role="menuitem" onclick={() => run((e) => e.tableOperation('insertRight'))} class="w-full text-left px-3 py-1.5 text-text hover:bg-surface-hover cursor-pointer">Add column</button>
							<button type="button" role="menuitem" onclick={() => run((e) => e.tableOperation('deleteRow'))} class="w-full text-left px-3 py-1.5 text-text hover:bg-surface-hover cursor-pointer">Delete row</button>
							<button type="button" role="menuitem" onclick={() => run((e) => e.tableOperation('deleteColumn'))} class="w-full text-left px-3 py-1.5 text-text hover:bg-surface-hover cursor-pointer">Delete column</button>
							<button type="button" role="menuitem" onclick={() => run((e) => e.tableOperation('deleteTable'))} class="w-full text-left px-3 py-1.5 text-danger hover:bg-danger/10 cursor-pointer">Delete table</button>
							<div class="my-1 h-px bg-border"></div>
						{:else}
							<button type="button" role="menuitem" onclick={() => run((e) => e.insertTable(3, 3))} class="w-full text-left px-3 py-1.5 text-text hover:bg-surface-hover cursor-pointer">Insert table</button>
						{/if}
						<button type="button" role="menuitem" onclick={() => run((e) => e.insertDivider())} class="w-full text-left px-3 py-1.5 text-text hover:bg-surface-hover cursor-pointer">Divider</button>
						<button type="button" role="menuitem" onclick={() => run((e) => e.indent())} class="w-full text-left px-3 py-1.5 text-text hover:bg-surface-hover cursor-pointer">Indent</button>
						<button type="button" role="menuitem" onclick={() => run((e) => e.outdent())} class="w-full text-left px-3 py-1.5 text-text hover:bg-surface-hover cursor-pointer">Outdent</button>
						<button type="button" role="menuitem" onclick={() => run((e) => e.toggleSubscript())} class="w-full text-left px-3 py-1.5 text-text hover:bg-surface-hover cursor-pointer">Subscript</button>
						<button type="button" role="menuitem" onclick={() => run((e) => e.toggleSuperscript())} class="w-full text-left px-3 py-1.5 text-text hover:bg-surface-hover cursor-pointer">Superscript</button>
					</div>
				{/if}
			</div>
		</div>

		<!-- Footer -->
		<div
			class="flex items-center gap-1 px-3 py-2 border-t border-border shrink-0 bg-surface"
			class:hidden={$composer.mode === 'minimized'}
		>
			<div class="relative flex" data-menu-root>
				<button
					onclick={() => handleSend()}
					disabled={sending || savingDraft}
					title="Send ({shortcutLabel('Enter')})"
					class="btn btn-primary px-5 rounded-r-none"
				>
					{sending ? 'Sending…' : 'Send'}
				</button>
				<button
					type="button"
					onclick={toggleSendLater}
					disabled={sending || savingDraft}
					class="btn btn-primary px-1.5 rounded-l-none border-l border-l-black/25"
					title="Send later"
					aria-label="Send later"
					aria-haspopup="menu"
					aria-expanded={openMenu === 'schedule'}
				>
					<Icon name="send-later" size={14} />
				</button>
				{#if openMenu === 'schedule'}
					<div class="absolute bottom-full mb-1 left-0 z-50 w-72 py-1 rounded-lg border border-border bg-surface shadow-[0_8px_24px_rgba(0,0,0,0.35)] text-sm" role="menu" aria-label="Send later">
						{#if !pickingTime}
							{#each presets as preset (preset.label)}
								<button type="button" role="menuitem" onclick={() => handleSend(preset.at)} class="w-full flex items-center justify-between gap-3 text-left px-3 py-1.5 hover:bg-surface-hover cursor-pointer">
									<span class="text-text">{preset.label}</span>
									<span class="text-xs text-text-tertiary">{formatSendDate(preset.at)}</span>
								</button>
							{/each}
							<div class="my-1 border-t border-border"></div>
							<button type="button" role="menuitem" onclick={() => (pickingTime = true)} class="w-full flex items-center gap-2 text-left px-3 py-1.5 text-text hover:bg-surface-hover cursor-pointer">
								<Icon name="pick-date" size={14} />
								Pick date & time
							</button>
						{:else}
							<div class="px-2 py-1.5 space-y-2">
								<div class="flex items-center gap-2">
									<input
										type="date"
										bind:value={pickDate}
										min={toInputValues(new Date()).date}
										aria-label="Send date"
										class="flex-1 min-w-0 bg-bg border border-border rounded-md px-2 py-1.5 text-sm text-text outline-none focus:border-accent"
									/>
									<input
										type="time"
										bind:value={pickTime}
										aria-label="Send time"
										class="w-32 bg-bg border border-border rounded-md px-2 py-1.5 text-sm text-text outline-none focus:border-accent"
									/>
								</div>
								{#if pickError}
									<p class="text-xs text-danger" aria-live="polite">{pickError}</p>
								{/if}
								<div class="flex items-center justify-end gap-1.5">
									<button type="button" onclick={() => (pickingTime = false)} class="btn btn-ghost btn-sm">Back</button>
									<button type="button" onclick={sendAtPicked} class="btn btn-primary btn-sm">Schedule send</button>
								</div>
							</div>
						{/if}
					</div>
				{/if}
			</div>
			<button
				onclick={handleSaveDraft}
				disabled={sending || savingDraft || saveState.status === 'saving' || (!isDirty && saveState.status === 'saved')}
				class="btn btn-ghost"
			>
				Save draft
			</button>
			<span
				class="ml-1 text-xs truncate {saveState.status === 'error' ? 'text-danger' : 'text-text-tertiary'}"
				data-save-status={saveState.status}
				role="status"
				aria-live="polite"
				title={saveState.savedAt ? `Last saved at ${saveState.savedAt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : undefined}
			>{saveStatusLine}</span>
			{#if saveState.status === 'error'}
				<button type="button" onclick={handleSaveDraft} disabled={savingDraft} class="btn btn-ghost btn-sm text-danger">Retry</button>
			{/if}
			<div class="flex-1"></div>

			{#if confirmingDiscard}
				<span class="text-xs text-text-secondary mr-1">Discard this draft?</span>
				<button onclick={() => (confirmingDiscard = false)} class="btn btn-ghost btn-sm">Keep</button>
				<button onclick={handleDiscard} disabled={discarding} class="btn btn-danger-solid btn-sm">
					{discarding ? 'Discarding…' : 'Discard'}
				</button>
			{:else}
				<button type="button" onclick={triggerFilePick} class="fc-btn" title="Attach files" aria-label="Attach files">
					<Icon name="attachment" size={16} />
				</button>
				<button
					type="button"
					onclick={toggleFormatting}
					class="fc-btn text-[0.8125rem] font-semibold {formattingOpen ? 'fc-active' : ''}"
					title={formattingOpen ? 'Hide formatting' : 'Show formatting'}
					aria-label="Formatting"
					aria-expanded={formattingOpen}
					aria-controls="composer-formatting"
				>Aa</button>
				<button type="button" onclick={() => run((e) => e.toggleDirection())} onmousedown={(e) => e.preventDefault()} class="fc-btn {isRtl ? 'fc-active' : ''}" title="Right to left" aria-label="Right to left" aria-pressed={isRtl}>
					<Icon name="direction-rtl" size={16} />
				</button>
				<div class="relative" data-menu-root>
					<button type="button" onclick={() => toggleMenu('link')} class="fc-btn {openMenu === 'link' || fmt.link ? 'fc-active' : ''}" title="Link" aria-label="Link" aria-haspopup="dialog" aria-expanded={openMenu === 'link'}>
						<Icon name="link" size={16} />
					</button>
					{#if openMenu === 'link'}
						<div class="absolute bottom-full mb-1 right-0 z-50 w-72 p-2 rounded-lg border border-border bg-surface shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
							<!-- svelte-ignore a11y_autofocus -->
							<input
								bind:value={linkUrl}
								type="text"
								aria-label="Link address"
								autofocus
								onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyLink(); } }}
								class="w-full bg-bg border border-border rounded-md px-2 py-1.5 text-sm text-text outline-none focus:border-accent"
							/>
							<div class="flex items-center justify-end gap-1.5 mt-2">
								<button type="button" onclick={() => (openMenu = null)} class="btn btn-ghost btn-sm">Cancel</button>
								<button type="button" onclick={applyLink} class="btn btn-primary btn-sm">Apply</button>
							</div>
						</div>
					{/if}
				</div>
				<div class="relative" data-menu-root>
					<button type="button" onclick={() => toggleMenu('emoji')} class="fc-btn {openMenu === 'emoji' ? 'fc-active' : ''}" title="Emoji" aria-label="Emoji" aria-haspopup="menu" aria-expanded={openMenu === 'emoji'}>
						<Icon name="emoji" size={16} />
					</button>
					{#if openMenu === 'emoji'}
						<div class="absolute bottom-full mb-1 right-0 z-50 p-2 rounded-lg border border-border bg-surface shadow-[0_8px_24px_rgba(0,0,0,0.35)] grid grid-cols-[repeat(6,2rem)] gap-1 w-max" role="menu" aria-label="Emoji">
							{#each EMOJIS as emoji}
								<button type="button" role="menuitem" onclick={() => insertEmoji(emoji)} class="w-8 h-8 flex items-center justify-center text-lg rounded-md hover:bg-surface-hover cursor-pointer">{emoji}</button>
							{/each}
						</div>
					{/if}
				</div>
				<div class="relative" data-menu-root>
					<button
						type="button"
						onclick={() => toggleMenu('importance')}
						class="fc-btn {importance === 'high' ? 'fc-active-red' : importance === 'low' ? 'fc-active-blue' : openMenu === 'importance' ? 'fc-active' : ''}"
						title="Importance: {importance}"
						aria-label="Importance"
						aria-haspopup="menu"
						aria-expanded={openMenu === 'importance'}
					>
						<Icon name={importance === 'high' ? 'importance-high' : importance === 'low' ? 'importance-low' : 'importance'} />
					</button>
					{#if openMenu === 'importance'}
						<div class="absolute bottom-full mb-1 right-0 z-50 w-40 py-1 rounded-lg border border-border bg-surface shadow-[0_8px_24px_rgba(0,0,0,0.35)] text-sm" role="menu" aria-label="Importance">
							{#each [['high', 'High importance'], ['normal', 'Normal'], ['low', 'Low importance']] as [value, label] (value)}
								<button type="button" role="menuitemradio" aria-checked={importance === value} onclick={() => { importance = value as typeof importance; openMenu = null; }} class="w-full flex items-center gap-2 text-left px-3 py-1.5 text-text hover:bg-surface-hover cursor-pointer">
									<span class="w-3.5 text-accent-fg">{#if importance === value}<Icon name="check" size={14} />{/if}</span>
									{label}
								</button>
							{/each}
						</div>
					{/if}
				</div>
				<SignaturePicker />
				<div class="fc-sep"></div>
				<button
					onclick={requestDiscard}
					disabled={sending || savingDraft || discarding}
					class="fc-btn hover:text-danger"
					title="Discard draft"
					aria-label="Discard draft"
				>
					<Icon name="delete" size={16} />
				</button>
			{/if}
		</div>
	</div>
{/if}

<style>
	.composer-shell {
		position: fixed;
		border-radius: 12px;
		overflow: hidden;
		transition: width 0.18s ease, height 0.18s ease, top 0.18s ease, left 0.18s ease, bottom 0.18s ease, right 0.18s ease, border-radius 0.18s ease;
	}
	/* In the empty reading pane, over exactly its box (set inline from it),
	   on the pane's own colour. The pane's outer corners are the workspace's
	   rounded ones. */
	.composer--integrated {
		border-radius: 0 12px 12px 0;
		border-width: 0 0 0 1px;
		box-shadow: none;
		background: var(--color-reading-pane);
	}
	/* The signature is shown quieter than what is being written, in the
	   editor only: nothing about the message's HTML changes. */
	.composer-shell :global(.composer-editor #zajel-signature) {
		opacity: 0.7;
	}
	/* Above the corner buttons, the same size as Zajel's card. */
	.composer--popup {
		bottom: var(--corner-window-bottom);
		right: var(--corner-window-right);
		width: var(--corner-window-width);
		height: var(--corner-window-height);
		max-width: calc(100vw - 96px);
		transform-origin: bottom right;
	}
	.composer--fullscreen {
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		width: 80vw;
		height: 84vh;
		max-width: 1100px;
	}
	/* Beside the corner buttons, on their row: past however many circles
	   the corner holds (each 48px with 10px between) and 12px more, centred
	   on their 48px height; in the corner itself when there are none. */
	.composer--minimized {
		bottom: calc(var(--corner-buttons-bottom) + 4px);
		right: calc(var(--corner-buttons-right) + var(--corner-buttons-count) * (var(--corner-button) + 10px) + 2px);
		width: 280px;
		height: 40px;
		border-radius: 10px;
	}
	/* Phones: a 540px floating window doesn't fit, so both the popup and the
	   expanded composer take the whole screen. Same breakpoint as Tailwind's
	   `md`, which the rest of the phone layout keys off. */
	@media (max-width: 767.98px) {
		.composer--popup,
		.composer--fullscreen {
			inset: 0;
			width: 100%;
			/* Not 100dvh: short by a status bar from the Home Screen (layout.css). */
			height: var(--app-height);
			max-width: none;
			max-height: none;
			transform: none;
			border-radius: 0;
			/* Clear of the status bar and home indicator when run from the
			   Home Screen (0 in a browser tab). */
			padding-top: env(safe-area-inset-top);
			padding-bottom: env(safe-area-inset-bottom);
		}
		/* Just above the tab bar, clear of the corner buttons above it. */
		.composer--minimized {
			right: 8px;
			bottom: calc(3.5rem + env(safe-area-inset-bottom) + 8px - var(--app-under));
			width: calc(100vw - 16px);
		}
	}

	.header-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 4px;
		color: var(--color-text-tertiary);
		background: transparent;
		border: none;
		cursor: pointer;
		transition: background 0.1s, color 0.1s;
	}
	.header-btn:hover {
		background: var(--color-surface-hover);
		color: var(--color-text);
	}

	/*
	 * The .fc-* toolbar rules and the editor's own typography (including the
	 * account's default font and size from Settings > Composer, via
	 * --composer-font / --composer-size) live in routes/layout.css, under
	 * .mail-editor.
	 */
</style>
