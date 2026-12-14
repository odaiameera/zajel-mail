<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import Section from '$lib/components/settings/Section.svelte';
	import SettingRow from '$lib/components/settings/SettingRow.svelte';
	import Select from '$lib/components/settings/Select.svelte';
	import NumberInput from '$lib/components/settings/NumberInput.svelte';
	import { useDraft } from '$lib/settings/draft.svelte';
	import { sendJson } from '$lib/settings/send';
	import { AUTOSAVE_PRESETS, CUSTOM, autosavePreset, autosaveSeconds } from '$lib/settings/timing-presets';
	import WithPreview from '$lib/components/settings/WithPreview.svelte';
	import type { LayoutData } from '../$types';

	/**
	 * The composer's defaults, a section of Messages & composer. It keeps its
	 * own draft; the page's one Save pill stores it with the rest.
	 */
	let { data }: { data: LayoutData } = $props();

	// The server's own limits for how often an open draft saves itself. It
	// would quietly clamp a number outside them; saying so is kinder.
	const AUTO_SAVE_MIN = 5;
	const AUTO_SAVE_MAX = 120;

	type Values = {
		undoSendSeconds: string;
		font: string;
		fontSize: string;
		/** A preset from AUTOSAVE_PRESETS, or Custom with autoSaveInterval. */
		autoSavePreset: string;
		autoSaveInterval: number | null;
	};

	// Stored when Save is pressed in the pill at the foot of the page.
	const draft = useDraft<Values>({
		// What the page opened with; later reloads of `data` leave the form alone.
		initial: untrack(() => ({
			undoSendSeconds: String(data.undoSendSeconds),
			font: data.composerFont,
			fontSize: data.composerFontSize,
			autoSavePreset: autosavePreset(data.autoSaveInterval),
			autoSaveInterval: data.autoSaveInterval
		})),
		// Only a value typed here is held to the limits: one stored before them
		// (or brought in by Import) doesn't stop the rest of the page saving.
		check: ({ autoSavePreset: preset, autoSaveInterval: n }, changed) =>
			preset === CUSTOM &&
			(changed('autoSaveInterval') || changed('autoSavePreset')) &&
			(n === null || n < AUTO_SAVE_MIN || n > AUTO_SAVE_MAX)
				? `A custom “Save drafts every” takes ${AUTO_SAVE_MIN} to ${AUTO_SAVE_MAX} seconds.`
				: '',
		async persist(changed, all) {
			const body: Record<string, unknown> = {};
			// Whole seconds, as the server stores them; only sent when changed.
			let interval: number | undefined;
			if (changed.autoSavePreset !== undefined || changed.autoSaveInterval !== undefined) {
				interval = Math.floor(autosaveSeconds(all.autoSavePreset, all.autoSaveInterval) ?? AUTO_SAVE_MIN);
				body.autoSaveInterval = interval;
			}
			if (changed.undoSendSeconds !== undefined) body.undoSendSeconds = Number(changed.undoSendSeconds);
			if (changed.font !== undefined) body.font = changed.font;
			if (changed.fontSize !== undefined) body.fontSize = changed.fontSize;
			await sendJson('/api/preferences/composer', body);
			await invalidateAll();
			return interval === undefined ? undefined : { autoSaveInterval: interval, autoSavePreset: autosavePreset(interval) };
		}
	});

	/** The family as the composer writes it, with the same fallbacks (see ComposerShell). */
	function fontStack(name: string): string {
		return `'${name}', 'Segoe UI', Arial, sans-serif`;
	}

	const fonts = [
		'Calibri', 'Segoe UI', 'Arial', 'Helvetica', 'Georgia', 'Times New Roman',
		'Courier New', 'Verdana', 'Tahoma', 'Trebuchet MS'
	];
</script>

<!-- The composer's defaults, beside a made-up message drawn with them: it
     follows the choices as they are made, before Save, and sends nothing. -->
<WithPreview label="Composer example" title="Example">
	{#snippet form()}
		<Section title="Composer" id="composer">
			<SettingRow title="Font">
				{#snippet control()}
					<Select
						value={draft.value.font}
						ariaLabel="Default font"
						onchange={(v) => (draft.value.font = v)}
						options={fonts.map((f) => ({ value: f, label: f }))}
					/>
					<Select
						value={draft.value.fontSize}
						ariaLabel="Default font size"
						onchange={(v) => (draft.value.fontSize = v)}
						options={['8', '9', '10', '11', '12', '14', '16', '18', '20', '24'].map((v) => ({ value: v, label: `${v} pt` }))}
					/>
				{/snippet}
			</SettingRow>
		
			<SettingRow title="Undo send">
				{#snippet control()}
					<Select
						value={draft.value.undoSendSeconds}
						ariaLabel="Undo send"
						onchange={(v) => (draft.value.undoSendSeconds = v)}
						options={[
							{ value: '0', label: 'Off' },
							{ value: '5', label: '5 seconds' },
							{ value: '10', label: '10 seconds' },
							{ value: '20', label: '20 seconds' },
							{ value: '30', label: '30 seconds' }
						]}
					/>
				{/snippet}
			</SettingRow>
		
			<SettingRow title="Save drafts every" description="How often a message being written is saved to Drafts.">
				{#snippet control()}
					<Select
						value={draft.value.autoSavePreset}
						ariaLabel="Save drafts every"
						onchange={(v) => (draft.value.autoSavePreset = v)}
						options={[...AUTOSAVE_PRESETS.map((s) => ({ value: String(s), label: `${s} seconds` })), { value: CUSTOM, label: 'Custom' }]}
					/>
					{#if draft.value.autoSavePreset === CUSTOM}
						<NumberInput
							bind:value={draft.value.autoSaveInterval}
							min={AUTO_SAVE_MIN}
							max={AUTO_SAVE_MAX}
							ariaLabel="Save drafts every (seconds)"
							width="80px"
						/>
						<span class="text-sm text-text-tertiary">seconds</span>
					{/if}
				{/snippet}
			</SettingRow>
		</Section>
	{/snippet}
	{#snippet preview()}
		<div class="rounded-[var(--radius-button)] border border-border bg-bg overflow-hidden text-[0.8125rem]">
			<div class="px-3 py-2 border-b border-border text-text font-medium">New message</div>
			<div class="px-3 py-1.5 border-b border-border/60 flex gap-2"><span class="w-12 text-text-tertiary">To</span><span class="text-text-secondary">Mira Sato</span></div>
			<div class="px-3 py-1.5 border-b border-border/60 flex gap-2"><span class="w-12 text-text-tertiary">Subject</span><span class="text-text font-semibold">Notes from Friday</span></div>
			<div class="px-3 py-3 text-text leading-relaxed" data-composer-sample style="font-family: {fontStack(draft.value.font)}; font-size: {draft.value.fontSize}pt;">
				Hi Mira, here are the notes from Friday’s review. The two open questions are at the end.
				<p class="mt-3 opacity-70">Your signature goes here</p>
			</div>
		</div>
		<dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[0.8125rem]">
			<dt class="text-text-tertiary">Undo send</dt>
			<dd class="text-text-secondary">{draft.value.undoSendSeconds === '0' ? 'Off' : `${draft.value.undoSendSeconds} seconds`}</dd>
			<dt class="text-text-tertiary">Drafts saved</dt>
			<dd class="text-text-secondary">every {autosaveSeconds(draft.value.autoSavePreset, draft.value.autoSaveInterval) ?? '…'} seconds</dd>
		</dl>
	{/snippet}
</WithPreview>
