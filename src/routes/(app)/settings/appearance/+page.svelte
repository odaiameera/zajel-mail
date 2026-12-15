<script lang="ts">
	import { setContext, untrack } from 'svelte';
	import { pageTitle } from '$lib/utils/title';
	import { invalidateAll } from '$app/navigation';
	import PageHeader from '$lib/components/settings/PageHeader.svelte';
	import Section from '$lib/components/settings/Section.svelte';
	import Segmented from '$lib/components/settings/Segmented.svelte';
	import SettingRow from '$lib/components/settings/SettingRow.svelte';
	import Toggle from '$lib/components/settings/Toggle.svelte';
	import WithPreview from '$lib/components/settings/WithPreview.svelte';
	import EmailListItem from '$lib/components/EmailListItem.svelte';
	import { useDraft } from '$lib/settings/draft.svelte';
	import { saveEach, sendJson, type SaveStep } from '$lib/settings/send';
	import { applyLook, applyTheme } from '$lib/theme';
	import { DENSITIES } from '$lib/mail-prefs';
	import {
		ACCENTS,
		readAppearance,
		TEXT_SIZES,
		type Accent,
		type Appearance,
		type Motion,
		type PanePosition,
		type TextSize
	} from '$lib/appearance';
	import { SAMPLE_EMAILS, SAMPLE_OPEN_ID } from '$lib/appearance-sample';
	import {
		LIST_HEIGHT,
		LIST_WIDTH,
		SIDEBAR_WIDTH,
		listHeight,
		listWidth,
		sidebarWidth
	} from '$lib/stores/paneWidths';
	import type { LayoutData } from '../$types';

	let { data }: { data: LayoutData } = $props();

	/**
	 * Everything on the page. Theme, density and the pane were here before;
	 * the rest arrived with the redesign (review §12). `previewLines` is
	 * 'auto' (follow the density) or a number of lines.
	 */
	type Look = {
		theme: string;
		accent: Accent;
		density: string;
		previewLines: string;
		pane: PanePosition;
		avatars: boolean;
		externalLogos: boolean;
		separators: boolean;
		textSize: TextSize;
		motion: Motion;
	};

	function lookFrom(a: Appearance): Look {
		return {
			theme: a.theme,
			accent: a.accent,
			density: a.density,
			previewLines: a.previewLines === null ? 'auto' : String(a.previewLines),
			pane: a.pane,
			avatars: a.avatars,
			externalLogos: a.externalLogos,
			separators: a.separators,
			textSize: a.textSize,
			motion: a.motion
		};
	}

	// What the page opened with. The settings layout reads the same
	// preferences; older data (tests) may only have theme and density.
	const saved = (): Appearance =>
		(data.appearance as Appearance | undefined) ??
		readAppearance({ theme: data.theme, density: data.density, reading_pane: data.readingPane });

	/**
	 * Shows the choices on the app itself before they are stored, so they
	 * can be seen at full size; Discard, and leaving without saving, call
	 * this with the saved values to take it back. The sample beside the
	 * form follows the draft on its own.
	 */
	function preview(look: Look) {
		if (typeof document === 'undefined') return;
		applyTheme(look.theme);
		applyLook({ accent: look.accent, textSize: look.textSize, motion: look.motion });
		const shell = document.querySelector<HTMLElement>('.app-shell');
		if (!shell) return;
		// Density is a class on the app shell that sets the message rows' height.
		for (const d of DENSITIES) shell.classList.toggle(`density-${d}`, look.density === d);
		if (look.previewLines === 'auto') delete shell.dataset.previewLines;
		else shell.dataset.previewLines = look.previewLines;
		if (look.avatars) delete shell.dataset.avatars;
		else shell.dataset.avatars = 'off';
		if (look.separators) delete shell.dataset.separators;
		else shell.dataset.separators = 'off';
	}

	// The finer choices go to one endpoint together.
	const FINE: (keyof Look)[] = ['accent', 'previewLines', 'pane', 'avatars', 'externalLogos', 'separators', 'textSize', 'motion'];

	// Stored when Save is pressed in the pill at the foot of the page.
	const draft = useDraft<Look>({
		initial: untrack(() => lookFrom(saved())),
		preview,
		async persist(changed, _all, stored) {
			// Each has its own endpoint; only the ones that changed are sent.
			const steps: SaveStep<Look>[] = [];
			if (changed.theme !== undefined) {
				const value = changed.theme;
				steps.push({ label: 'Theme', values: { theme: value }, run: () => sendJson('/api/preferences/theme', { value }) });
			}
			if (changed.density !== undefined) {
				const value = changed.density;
				steps.push({ label: 'Density', values: { density: value }, run: () => sendJson('/api/preferences/density', { value }) });
			}
			const fine: Partial<Look> = {};
			for (const key of FINE) if (changed[key] !== undefined) (fine as Record<string, unknown>)[key] = changed[key];
			if (Object.keys(fine).length > 0) {
				const body: Record<string, unknown> = { ...fine };
				if ('previewLines' in fine) body.previewLines = fine.previewLines === 'auto' ? null : Number(fine.previewLines);
				steps.push({ label: 'Appearance', values: fine, run: () => sendJson('/api/preferences/appearance', body) });
			}
			try {
				await saveEach(stored, steps);
			} finally {
				await invalidateAll();
			}
		}
	});

	// The themes, each drawn as a small picture of the app in its colours
	// (the chrome, the content panel on it, lines of text). System is drawn
	// half and half.
	const LIGHT = { chrome: '#eef1f4', panel: '#ffffff', line: '#d1d9e0' };
	const DARK = { chrome: '#080b10', panel: '#161b22', line: '#3d444d' };
	const THEMES = [
		{ value: 'system', label: 'System', detail: 'Follows your device' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	];

	function pickTheme(next: string) {
		draft.value.theme = next;
		preview(draft.value);
	}

	// A radio group: the arrow keys move between them.
	function onRadioKeydown<T extends string>(e: KeyboardEvent, values: T[], current: T, pick: (v: T) => void, attr: string) {
		const step = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 0;
		if (!step) return;
		e.preventDefault();
		const next = values[(values.indexOf(current) + step + values.length) % values.length];
		pick(next);
		(e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[${attr}="${next}"]`)?.focus();
	}

	function set<K extends keyof Look>(key: K, value: Look[K]) {
		draft.value[key] = value;
		preview(draft.value);
	}

	// --- The sample beside the form ---
	//
	// The real list rows, drawn with made-up mail in the draft's look. It is
	// inert: nothing in it takes focus or a click, so nothing is opened or
	// marked read, and it never asks for a sender logo from anywhere.
	setContext('lookOverride', () => ({ avatars: draft.value.avatars, externalLogos: false }));
	const sampleTheme = $derived(
		draft.value.theme === 'system'
			? typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches
				? 'light'
				: 'dark'
			: draft.value.theme
	);
	const sampleOpen = $derived(SAMPLE_EMAILS.find((e) => e.id === SAMPLE_OPEN_ID)!);

	// --- Panel sizes: cookies of this browser, reset one at a time ---
	function resetWidth(which: 'sidebar' | 'list' | 'height') {
		if (which === 'sidebar') sidebarWidth.reset();
		else if (which === 'list') listWidth.reset();
		else listHeight.reset();
	}

	// --- Appearance's own reset ---
	let resetting = $state(false);
	let resetNote = $state('');
	async function resetAppearance() {
		const ok = confirm(
			'Reset appearance?\n\nTheme, accent, density, preview lines, the reading pane, sender display, text size, motion and the panel sizes in this browser go back to their defaults.\n\nSignatures, rules, accounts and every other setting stay as they are.'
		);
		if (!ok) return;
		resetting = true;
		resetNote = '';
		try {
			if (draft.dirty) draft.discard();
			await sendJson('/api/preferences/appearance/reset', {});
			sidebarWidth.reset();
			listWidth.reset();
			listHeight.reset();
			await invalidateAll();
			draft.seed(lookFrom(saved()));
			preview(draft.value);
			resetNote = 'Appearance is back to its defaults.';
		} catch (err) {
			resetNote = err instanceof Error ? err.message : 'Appearance couldn’t be reset. Try again.';
		} finally {
			resetting = false;
		}
	}
</script>

<svelte:head><title>{pageTitle({ page: 'Appearance', subtitle: 'Settings' })}</title></svelte:head>

<PageHeader title="Appearance" />

<WithPreview label="Preview of your inbox" title="Preview" width="24rem">
	{#snippet form()}
		<Section title="Theme" bare>
			<div
				role="radiogroup"
				aria-label="Theme"
				tabindex="-1"
				onkeydown={(e) => onRadioKeydown(e, THEMES.map((t) => t.value), draft.value.theme, pickTheme, 'data-theme')}
				class="grid grid-cols-[repeat(auto-fill,minmax(min(9rem,100%),1fr))] gap-4 pt-1"
			>
				{#each THEMES as theme (theme.value)}
					{@const on = draft.value.theme === theme.value}
					<button
						type="button"
						role="radio"
						aria-checked={on}
						tabindex={on ? 0 : -1}
						data-theme={theme.value}
						onclick={() => pickTheme(theme.value)}
						class="group flex flex-col gap-2 text-left cursor-pointer rounded-[10px]"
					>
						<span
							class="flex h-20 rounded-[10px] overflow-hidden border border-border transition-shadow
								{on ? 'ring-2 ring-accent ring-offset-2 ring-offset-bg' : 'group-hover:border-text-tertiary'}"
							aria-hidden="true"
						>
							{#each theme.value === 'system' ? [LIGHT, DARK] : [theme.value === 'light' ? LIGHT : DARK] as t, i (i)}
								<span class="flex-1 flex pt-2.5 pl-2.5" style="background-color: {t.chrome}">
									<span class="flex-1 flex flex-col gap-[6px] p-2.5 rounded-tl-md" style="background-color: {t.panel}">
										<span class="w-[55%] h-[5px] rounded-full" style="background-color: {t.line}"></span>
										<span class="w-[85%] h-[5px] rounded-full" style="background-color: {t.line}"></span>
										<span class="w-[40%] h-[5px] rounded-full" style="background-color: {t.line}"></span>
									</span>
								</span>
							{/each}
						</span>
						<span class="text-[0.8125rem] {on ? 'font-semibold text-text' : 'font-medium text-text-secondary'}">{theme.label}</span>
					</button>
				{/each}
			</div>
		</Section>

		<Section title="Accent" bare>
			<div
				role="radiogroup"
				aria-label="Accent"
				tabindex="-1"
				onkeydown={(e) => onRadioKeydown(e, ACCENTS.map((a) => a.id), draft.value.accent, (v) => set('accent', v), 'data-accent-choice')}
				class="flex flex-wrap gap-3 pt-1"
			>
				{#each ACCENTS as accent (accent.id)}
					{@const on = draft.value.accent === accent.id}
					<button
						type="button"
						role="radio"
						aria-checked={on}
						aria-label={accent.label}
						title={accent.label}
						tabindex={on ? 0 : -1}
						data-accent-choice={accent.id}
						onclick={() => set('accent', accent.id)}
						class="flex flex-col items-center gap-1.5 w-16 cursor-pointer rounded-lg"
					>
						<span
							class="w-8 h-8 rounded-full grid place-items-center text-white {on ? 'ring-2 ring-offset-2 ring-offset-bg ring-text' : ''}"
							style="background-color: {accent.swatch}"
							aria-hidden="true"
						>
							{#if on}<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6 9 17l-5-5" /></svg>{/if}
						</span>
						<span class="text-2xs text-center leading-tight {on ? 'text-text font-medium' : 'text-text-tertiary'}">{accent.label}</span>
					</button>
				{/each}
			</div>
		</Section>

		<Section title="Layout">
			<SettingRow title="Density">
				{#snippet control()}
					<Segmented
						value={draft.value.density}
						ariaLabel="Density"
						onchange={(next) => set('density', next)}
						options={[
							{ value: 'comfortable', label: 'Comfortable' },
							{ value: 'standard', label: 'Standard' },
							{ value: 'compact', label: 'Compact' }
						]}
					/>
				{/snippet}
			</SettingRow>

			<SettingRow title="Preview lines" description="Automatic follows the density: two lines, one, or none.">
				{#snippet control()}
					<Segmented
						value={draft.value.previewLines}
						ariaLabel="Preview lines"
						onchange={(next) => set('previewLines', next)}
						options={[
							{ value: 'auto', label: 'Automatic' },
							{ value: '0', label: 'None' },
							{ value: '1', label: '1' },
							{ value: '2', label: '2' },
							{ value: '3', label: '3' }
						]}
					/>
				{/snippet}
			</SettingRow>

			<SettingRow title="Reading pane">
				{#snippet control()}
					<Segmented
						value={draft.value.pane}
						ariaLabel="Reading pane"
						onchange={(next) => set('pane', next)}
						options={[
							{ value: 'right', label: 'Right' },
							{ value: 'bottom', label: 'Bottom' },
							{ value: 'hidden', label: 'Hidden' }
						]}
					/>
				{/snippet}
			</SettingRow>

			<SettingRow title="Panel sizes" description="Sizes you dragged, in this browser. Each resets on its own, straight away.">
				{#snippet control()}
					<button type="button" class="btn btn-secondary btn-sm" onclick={() => resetWidth('sidebar')} title="Back to {SIDEBAR_WIDTH.fallback}px">Reset folder width</button>
					<button type="button" class="btn btn-secondary btn-sm" onclick={() => resetWidth('list')} title="Back to {LIST_WIDTH.fallback}px">Reset list width</button>
					<button type="button" class="btn btn-secondary btn-sm" onclick={() => resetWidth('height')} title="Back to {LIST_HEIGHT.fallback}px">Reset list height</button>
				{/snippet}
			</SettingRow>
		</Section>

		<Section title="Sender display">
			<SettingRow title="Sender pictures" description="Initials when there is no picture.">
				{#snippet control()}
					<Toggle checked={draft.value.avatars} ariaLabel="Sender pictures" onChange={(next) => set('avatars', next)} />
				{/snippet}
			</SettingRow>
			<SettingRow title="Logos from other servers" description="Looks up a sender’s logo or photo (Gravatar, BIMI). Off, nothing is looked up.">
				{#snippet control()}
					<Toggle checked={draft.value.externalLogos} ariaLabel="Logos from other servers" onChange={(next) => set('externalLogos', next)} />
				{/snippet}
			</SettingRow>
			<SettingRow title="Lines between messages">
				{#snippet control()}
					<Toggle checked={draft.value.separators} ariaLabel="Lines between messages" onChange={(next) => set('separators', next)} />
				{/snippet}
			</SettingRow>
		</Section>

		<Section title="Text and motion">
			<SettingRow title="Text size">
				{#snippet control()}
					<Segmented
						value={draft.value.textSize}
						ariaLabel="Text size"
						onchange={(next) => set('textSize', next)}
						options={TEXT_SIZES.map((t) => ({ value: t.id, label: t.label }))}
					/>
				{/snippet}
			</SettingRow>
			<SettingRow title="Motion" description="When your device asks for less motion, Full is limited to Reduced.">
				{#snippet control()}
					<Segmented
						value={draft.value.motion}
						ariaLabel="Motion"
						onchange={(next) => set('motion', next)}
						options={[
							{ value: 'full', label: 'Full' },
							{ value: 'reduced', label: 'Reduced' },
							{ value: 'off', label: 'Off' }
						]}
					/>
				{/snippet}
			</SettingRow>
		</Section>

		<Section title="Reset" id="reset">
			<SettingRow
				title="Reset appearance"
				description="Every choice on this page and the panel sizes go back to their defaults. Signatures, rules, accounts and every other setting stay as they are."
			>
				{#snippet control()}
					{#if resetNote}<span class="text-[0.8125rem] text-text-tertiary" role="status">{resetNote}</span>{/if}
					<button type="button" onclick={resetAppearance} disabled={resetting} class="btn btn-secondary btn-sm">
						{resetting ? 'Resetting…' : 'Reset appearance'}
					</button>
				{/snippet}
			</SettingRow>
		</Section>
	{/snippet}

	{#snippet preview()}
		<div
			inert
			data-appearance-sample
			data-accent={draft.value.accent === 'blue' ? undefined : draft.value.accent}
			data-preview-lines={draft.value.previewLines === 'auto' ? undefined : draft.value.previewLines}
			data-avatars={draft.value.avatars ? undefined : 'off'}
			data-separators={draft.value.separators ? undefined : 'off'}
			class="theme-scope-{sampleTheme} density-{draft.value.density} text-scope-{draft.value.textSize} rounded-[var(--radius-button)] overflow-hidden border border-border bg-bg text-text"
		>
			<div class="h-9 px-3 flex items-center border-b border-border text-sm font-medium">Inbox</div>
			<div class={draft.value.pane === 'right' ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]' : 'flex flex-col'}>
				<div class="min-w-0">
					{#each SAMPLE_EMAILS as email (email.id)}
						<EmailListItem {email} active={draft.value.pane !== 'hidden' && email.id === SAMPLE_OPEN_ID} />
					{/each}
				</div>
				{#if draft.value.pane !== 'hidden'}
					<div class="min-w-0 bg-reading-pane p-3 {draft.value.pane === 'right' ? 'border-l' : 'border-t'} border-border">
						<p class="type-subject text-text">{sampleOpen.subject}</p>
						<p class="mt-1 text-xs text-text-tertiary">{sampleOpen.from?.[0]?.name}</p>
						<p class="mt-3 text-[0.8125rem] text-text-secondary leading-relaxed">{sampleOpen.preview}</p>
						<span class="mt-3 inline-block btn btn-primary btn-sm">Reply</span>
					</div>
				{/if}
			</div>
		</div>
		<p class="mt-2 text-2xs text-text-tertiary">Sample messages. Your inbox stays unchanged.</p>
	{/snippet}
</WithPreview>
