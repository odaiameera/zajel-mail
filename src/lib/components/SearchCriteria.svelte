<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { tick } from 'svelte';
	import type { Token } from '$lib/search/parse';
	import type { Inferred, Unsupported } from '$lib/search/interpret';

	/**
	 * The criteria behind the results, each one a filter you can change
	 * (review §10). Recognised operators are chips; plain words and quoted
	 * phrases are kept, as typed. What plain language was read as is shown
	 * apart, marked inferred, with the dates it resolved to, and can be made
	 * an exact filter. Nothing is lost: the query as first searched can be
	 * brought back.
	 *
	 * Keyboard: Left/Right move between chips (one Tab stop for the group),
	 * Enter edits the value, Escape cancels an edit, Delete or Backspace
	 * removes a chip. Clicking elsewhere ends an edit without saving.
	 */
	let {
		raw,
		tokens,
		inferred,
		unsupported,
		original,
		total,
		timeZone,
		onChange
	}: {
		raw: string;
		/** The query's tokens, after plain language was read into operators. */
		tokens: Token[];
		inferred: Inferred[];
		unsupported: Unsupported[];
		original: string | null;
		total: number;
		timeZone: string;
		/** A new query, with the original to keep. */
		onChange: (next: string, original: string) => void;
	} = $props();

	const chips = $derived(tokens.filter((t) => t.kind !== 'text'));
	const words = $derived(tokens.filter((t) => t.kind === 'text').map((t) => t.raw));
	const keep = $derived(original ?? raw);

	const FIELD_NAMES: Record<string, string> = {
		from: 'From', to: 'To', cc: 'Cc', subject: 'Subject', body: 'Body', in: 'In', label: 'Label', before: 'Received on or before', after: 'Received on or after', tab: 'Tab'
	};
	function chipLabel(t: Token): string {
		if (t.kind === 'field') return `${FIELD_NAMES[t.field] ?? t.field}: ${t.value}`;
		if (t.kind === 'flag') {
			if (t.op === 'is') return t.value === 'unread' ? 'Unread' : t.value === 'read' ? 'Read' : 'Starred';
			return 'Has attachment';
		}
		if (t.kind === 'error') return `${t.raw} (${t.reason})`;
		return t.raw;
	}

	/**
	 * The query with one token's span replaced. The tokens' offsets are into
	 * the interpreted query (operators in place of plain words), which is
	 * rebuilt from them, so editing a chip keeps every other word as it was.
	 */
	function replaceSpan(t: Token, next: string): string {
		let base = '';
		let at = 0;
		for (const tok of tokens) {
			base += ' '.repeat(Math.max(0, tok.start - at)) + tok.raw;
			at = tok.end;
		}
		return (base.slice(0, t.start) + next + base.slice(t.end)).replace(/\s{2,}/g, ' ').trim();
	}

	function remove(t: Token) {
		onChange(replaceSpan(t, ''), keep);
	}

	let editing = $state<number | null>(null);
	let draft = $state('');
	let editInput = $state<HTMLInputElement>();
	let group = $state<HTMLElement>();
	let focusIndex = $state(0);

	async function startEdit(i: number) {
		const t = chips[i];
		if (!t) return;
		editing = i;
		draft = t.kind === 'field' ? t.value : t.kind === 'error' ? t.raw : '';
		if (t.kind === 'flag') {
			// A flag has no value to edit: Enter on it does nothing more.
			editing = null;
			return;
		}
		await tick();
		editInput?.focus();
		editInput?.select();
	}

	function commitEdit() {
		if (editing === null) return;
		const t = chips[editing];
		editing = null;
		if (!t) return;
		const value = draft.trim();
		if (!value) return remove(t);
		if (t.kind === 'field') {
			const quoted = /\s/.test(value) ? `"${value.replace(/"/g, '')}"` : value;
			onChange(replaceSpan(t, `${t.field}:${quoted}`), keep);
		} else if (t.kind === 'error') onChange(replaceSpan(t, value), keep);
	}

	function cancelEdit() {
		const i = editing;
		editing = null;
		if (i !== null) void tick().then(() => buttons()[i]?.focus());
	}

	const buttons = () => [...(group?.querySelectorAll<HTMLButtonElement>('[data-chip-main]') ?? [])];

	function onGroupKeydown(e: KeyboardEvent) {
		if (editing !== null) return;
		const list = buttons();
		const i = list.indexOf(document.activeElement as HTMLButtonElement);
		if (i < 0) return;
		if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
			e.preventDefault();
			focusIndex = (i + (e.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length;
			list[focusIndex]?.focus();
		} else if (e.key === 'Delete' || e.key === 'Backspace') {
			e.preventDefault();
			remove(chips[i]);
		} else if (e.key === 'Home' || e.key === 'End') {
			e.preventDefault();
			focusIndex = e.key === 'Home' ? 0 : list.length - 1;
			list[focusIndex]?.focus();
		}
	}

	/** One sentence a screen reader hears when the results change. */
	const description = $derived.by(() => {
		// The chips already carry the dates a phrase was read as; the phrase
		// itself is said once, after them.
		const parts = [...chips.map(chipLabel), ...(words.length ? [`words: ${words.join(' ')}`] : [])];
		const read = inferred.map((i) => ` “${i.phrase}” was read as: ${i.meaning}.`).join('');
		const cant = unsupported.map((u) => ` “${u.phrase}”: ${u.why}`).join('');
		if (parts.length === 0) return `Nothing left to search for.${cant}`;
		return `${total === 1 ? '1 message' : `${total} messages`} for ${parts.join('; ')}.${read}${cant}`;
	});

	const STYLE: Record<string, string> = {
		field: 'bg-accent/15 text-accent-fg ring-1 ring-accent/30',
		flag: 'bg-success/15 text-success ring-1 ring-success/30',
		error: 'bg-danger/15 text-danger ring-1 ring-danger/30'
	};
</script>

<div class="px-4 py-2 border-b border-border flex flex-col gap-2 shrink-0" data-search-criteria>
	<p class="sr-only" role="status" aria-live="polite">{description}</p>

	<div class="flex items-center gap-2 flex-wrap">
		<span class="text-xs text-text-tertiary" id="criteria-label">Filters</span>
		<!-- A group of chips moved through with the arrow keys: the key handler
		     is the group's own, as in a toolbar. -->
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<div
			bind:this={group}
			role="group"
			aria-labelledby="criteria-label"
			tabindex="-1"
			onkeydown={onGroupKeydown}
			class="contents"
		>
			{#each chips as t, i (t.start)}
				<span class="inline-flex items-center rounded-md text-xs font-medium {STYLE[t.kind] ?? ''}" data-chip={t.kind}>
					{#if editing === i}
						<input
							bind:this={editInput}
							bind:value={draft}
							aria-label="Edit {chipLabel(t)}"
							class="w-36 bg-transparent px-1.5 py-0.5 outline-none text-xs"
							onkeydown={(e) => {
								if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
								else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(); }
							}}
							onblur={() => { if (editing === i) editing = null; }}
						/>
					{:else}
						<button
							type="button"
							data-chip-main
							tabindex={i === focusIndex ? 0 : -1}
							onclick={() => startEdit(i)}
							onkeydown={(e) => { if (e.key === 'Enter' && t.kind !== 'flag') { e.preventDefault(); void startEdit(i); } }}
							title={t.kind === 'flag' ? chipLabel(t) : `Edit ${chipLabel(t)}`}
							class="pl-1.5 pr-1 py-0.5 cursor-pointer rounded-l-md"
						>{chipLabel(t)}</button>
					{/if}
					<button
						type="button"
						tabindex="-1"
						onclick={() => remove(t)}
						aria-label="Remove {chipLabel(t)}"
						class="pr-1 py-0.5 opacity-60 hover:opacity-100 cursor-pointer"
					><Icon name="close" size={12} /></button>
				</span>
			{/each}
		</div>
		{#each words as w, i (i)}
			<span class="inline-flex items-center px-1.5 py-0.5 rounded-md text-xs bg-surface-hover text-text-secondary ring-1 ring-border" data-chip="words" title="Searched as written">{w}</span>
		{/each}
		<button type="button" onclick={() => onChange('', keep)} class="text-xs text-text-tertiary hover:text-text px-1.5 py-0.5 rounded-md hover:bg-surface-hover cursor-pointer">Clear all</button>
		{#if original && original !== raw}
			<button type="button" onclick={() => onChange(original, original)} class="text-xs text-accent-fg px-1.5 py-0.5 cursor-pointer" data-original>
				Back to “{original}”
			</button>
		{/if}
	</div>

	{#each inferred as item (item.phrase)}
		<!-- Read from plain language: what was understood, and the exact filter it stands for. -->
		<div class="flex items-center gap-2 flex-wrap text-xs" data-inferred>
			<span class="rounded-full border border-dashed border-accent/50 text-accent-fg px-2 py-0.5">Inferred</span>
			<span class="text-text-secondary">“{item.phrase}” → {item.meaning}</span>
			<button
				type="button"
				onclick={() => onChange(raw.replace(item.phrase, item.operators).replace(/\s+/g, ' ').trim(), keep)}
				class="text-accent-fg cursor-pointer"
			>Make it an exact filter</button>
		</div>
	{/each}
	{#each unsupported as item (item.phrase)}
		<p class="text-xs text-warning" data-unsupported>
			<span class="font-medium">“{item.phrase}”:</span> {item.why}
		</p>
	{/each}
	{#if inferred.length > 0 && timeZone === 'UTC'}
		<p class="text-2xs text-text-tertiary">Dates are in UTC: open Calendar once and searches follow your own time zone.</p>
	{/if}
</div>
