<script lang="ts" module>
	export interface ActionMenuItem {
		label: string;
		icon?: import('$lib/icons').IconName;
		/** Small text after the label, e.g. an unread count. */
		detail?: string;
		/** Marks the item as the current choice (menuitemradio, ticked). */
		checked?: boolean;
		disabled?: boolean;
		onSelect: () => void;
	}
</script>

<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { onMount, tick } from 'svelte';

	/**
	 * A small menu of actions opened from a button: the row's More, the Inbox
	 * tabs' overflow. Rendered on <body> and fixed to the viewport, like the
	 * other pickers, so the list's scrolling columns can't clip it.
	 *
	 * Keyboard: the first item takes focus on open; Up/Down/Home/End move;
	 * Enter or Space chooses; Escape closes and puts focus back on the
	 * trigger; Tab closes and lets focus move on. A click outside closes it
	 * without taking focus from what was clicked.
	 */
	let {
		items,
		label,
		anchor,
		align = 'right',
		onClose
	}: {
		items: ActionMenuItem[];
		/** Accessible name of the menu. */
		label: string;
		/** The trigger button: the menu is placed against it, and focus returns to it. */
		anchor: HTMLElement | null;
		align?: 'left' | 'right';
		onClose: () => void;
	} = $props();

	const GAP = 4;
	const MIN_WIDTH = 200;
	let rootEl = $state<HTMLDivElement | undefined>(undefined);
	let top = $state(0);
	let left = $state(0);
	let positioned = $state(false);

	function computePosition() {
		if (!anchor || !rootEl) return;
		const rect = anchor.getBoundingClientRect();
		const width = Math.max(MIN_WIDTH, rootEl.offsetWidth);
		const height = rootEl.offsetHeight;
		const nextLeft = align === 'right' ? rect.right - width : rect.left;
		left = Math.max(8, Math.min(nextLeft, window.innerWidth - width - 8));
		const fitsBelow = rect.bottom + GAP + height + 8 <= window.innerHeight;
		top = fitsBelow || rect.top < height + GAP + 8 ? rect.bottom + GAP : rect.top - height - GAP;
		positioned = true;
	}

	function enabledButtons(): HTMLButtonElement[] {
		return [...(rootEl?.querySelectorAll<HTMLButtonElement>('button[role^="menuitem"]:not([disabled])') ?? [])];
	}

	onMount(() => {
		computePosition();
		// A pick-one menu opens on its current choice, any other on its first item.
		void tick().then(() => {
			const buttons = enabledButtons();
			(buttons.find((b) => b.getAttribute('aria-checked') === 'true') ?? buttons[0])?.focus();
		});
		const reposition = () => computePosition();
		window.addEventListener('scroll', reposition, true);
		window.addEventListener('resize', reposition);
		return () => {
			window.removeEventListener('scroll', reposition, true);
			window.removeEventListener('resize', reposition);
		};
	});

	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}

	function close(restoreFocus: boolean) {
		// Read the trigger first: closing may take it away (the parent's
		// state for which menu is open goes with it).
		const trigger = anchor;
		onClose();
		if (restoreFocus) trigger?.focus();
	}

	function choose(item: ActionMenuItem) {
		if (item.disabled) return;
		onClose();
		item.onSelect();
	}

	function onKeydown(e: KeyboardEvent) {
		const buttons = enabledButtons();
		const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
		switch (e.key) {
			case 'ArrowDown':
				e.preventDefault();
				buttons[(index + 1) % buttons.length]?.focus();
				break;
			case 'ArrowUp':
				e.preventDefault();
				buttons[(index - 1 + buttons.length) % buttons.length]?.focus();
				break;
			case 'Home':
				e.preventDefault();
				buttons[0]?.focus();
				break;
			case 'End':
				e.preventDefault();
				buttons[buttons.length - 1]?.focus();
				break;
			case 'Escape':
				e.preventDefault();
				e.stopPropagation();
				close(true);
				break;
			case 'Tab':
				close(false);
				break;
		}
	}

	function onWindowPointerDown(e: PointerEvent) {
		const target = e.target as Node;
		if (rootEl?.contains(target) || anchor?.contains(target)) return;
		close(false);
	}
</script>

<svelte:window onpointerdown={onWindowPointerDown} />

<div
	use:portal
	bind:this={rootEl}
	role="menu"
	aria-label={label}
	tabindex="-1"
	onkeydown={onKeydown}
	class="menu-enter fixed z-[60] min-w-[200px] bg-surface-raised border border-border rounded-[var(--radius-menu)] shadow-[var(--shadow-floating)] p-1"
	style="top: {top}px; left: {left}px; visibility: {positioned ? 'visible' : 'hidden'};"
>
	{#each items as item (item.label)}
		<button
			type="button"
			role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
			aria-checked={item.checked === undefined ? undefined : item.checked}
			disabled={item.disabled}
			onclick={(e) => {
				// A picker an item opens mounts while this click is still on its
				// way up; stopped here, it never reaches that picker's window
				// listener, which would read it as a click outside and close.
				e.stopPropagation();
				choose(item);
			}}
			class="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-[var(--radius-control)] text-left text-sm cursor-pointer
				hover:bg-surface-hover focus-visible:bg-surface-hover disabled:opacity-50 disabled:cursor-default
				{item.checked ? 'text-accent-fg' : 'text-text'}"
		>
			{#if item.icon}
				<span class="shrink-0 {item.checked ? '' : 'text-text-secondary'}"><Icon name={item.icon} size={16} /></span>
			{/if}
			<span class="flex-1 min-w-0 truncate">{item.label}</span>
			{#if item.detail}
				<span class="shrink-0 text-xs tabular-nums text-text-tertiary">{item.detail}</span>
			{/if}
			{#if item.checked}
				<Icon name="check" size={14} />
			{/if}
		</button>
	{/each}
</div>
