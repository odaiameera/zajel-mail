<script lang="ts">
	import { tick } from 'svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { filterShortcuts, isTyping, shortcutGroups, shortcutHelpOpen } from '$lib/shortcuts';
	import { shortcutLabel } from '$lib/utils/platform';

	/**
	 * Keyboard shortcuts, searchable (review §22). ? opens it from anywhere
	 * except while typing; Escape closes it and puts focus back where it was.
	 */
	let query = $state('');
	let field = $state<HTMLInputElement>();
	let dialog = $state<HTMLElement>();
	let returnTo: HTMLElement | null = null;

	const mod = $derived(shortcutLabel('K').replace(/K$/, ''));
	const groups = $derived(filterShortcuts(shortcutGroups(mod), query));

	$effect(() => {
		if ($shortcutHelpOpen) {
			returnTo = document.activeElement as HTMLElement | null;
			query = '';
			void tick().then(() => field?.focus());
		}
	});

	function close() {
		shortcutHelpOpen.set(false);
		const back = returnTo;
		returnTo = null;
		void tick().then(() => back?.focus?.());
	}

	function onWindowKeydown(e: KeyboardEvent) {
		if ($shortcutHelpOpen) {
			if (e.key === 'Escape') {
				e.preventDefault();
				close();
			} else if (e.key === 'Tab' && dialog) {
				// Focus stays inside while it is open.
				const items = [...dialog.querySelectorAll<HTMLElement>('input, button')];
				const first = items[0];
				const last = items.at(-1);
				if (e.shiftKey && document.activeElement === first) {
					e.preventDefault();
					last?.focus();
				} else if (!e.shiftKey && document.activeElement === last) {
					e.preventDefault();
					first?.focus();
				}
			}
			return;
		}
		if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey && !isTyping(e)) {
			e.preventDefault();
			shortcutHelpOpen.set(true);
		}
	}
</script>

<svelte:window onkeydown={onWindowKeydown} />

{#if $shortcutHelpOpen}
	<div class="fixed inset-0 z-[70] bg-black/40 grid place-items-center p-4" role="presentation" onclick={(e) => { if (e.target === e.currentTarget) close(); }}>
		<div
			bind:this={dialog}
			role="dialog"
			aria-modal="true"
			aria-labelledby="shortcut-help-title"
			class="menu-enter w-full max-w-lg max-h-[80vh] flex flex-col rounded-2xl border border-border bg-surface-raised shadow-[var(--shadow-floating)]"
		>
			<div class="flex items-center gap-3 px-5 pt-4 pb-3">
				<h2 id="shortcut-help-title" class="flex-1 text-base font-semibold text-text">Keyboard shortcuts</h2>
				<button type="button" onclick={close} aria-label="Close keyboard shortcuts" class="w-8 h-8 grid place-items-center rounded-lg text-text-tertiary hover:bg-surface-hover hover:text-text transition-colors cursor-pointer">
					<Icon name="close" size={16} />
				</button>
			</div>
			<div class="px-5 pb-3">
				<input
					bind:this={field}
					bind:value={query}
					type="search"
					placeholder="Search shortcuts"
					aria-label="Search shortcuts"
					class="w-full h-9 bg-surface-hover border border-border rounded-lg px-3 text-sm text-text placeholder-text-tertiary outline-none focus:border-accent"
				/>
			</div>
			<div class="overflow-y-auto px-5 pb-5" aria-live="polite">
				{#each groups as group (group.where)}
					<section class="mt-3 first:mt-0" aria-label={group.where}>
						<h3 class="text-xs font-semibold text-text-tertiary mb-1.5">{group.where}</h3>
						<dl class="divide-y divide-border rounded-xl border border-border">
							{#each group.items as item (item.what)}
								<div class="flex items-center gap-3 px-3 py-2">
									<dt class="flex-1 text-sm text-text">{item.what}</dt>
									<dd class="flex gap-1">
										{#each item.keys as key (key)}<kbd class="kbd">{key}</kbd>{/each}
									</dd>
								</div>
							{/each}
						</dl>
					</section>
				{:else}
					<p class="text-sm text-text-tertiary">No shortcut matches “{query}”.</p>
				{/each}
			</div>
		</div>
	</div>
{/if}
