<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import ActionMenu, { type ActionMenuItem } from './ActionMenu.svelte';
	import { composer, requestCloseCompose } from '$lib/stores/compose';
	import { CREATE_ITEMS, startCreate, type CreateKind } from '$lib/create-actions';

	/**
	 * + for a new message, event or contact, where the left column's Create
	 * button isn't on screen: at the end of the phone's tab bar and the head
	 * of the tablet's rail (AppRail). While a message is being written, + is ×
	 * and closes it (saved as a draft if it has anything in it).
	 *
	 * It used to float over the bottom-right corner of the content with the
	 * assistant's button, where the list scrolled under both and they covered
	 * previews and dates. It now has a place of its own in the navigation, so
	 * nothing passes beneath it.
	 */
	let { class: klass = '' }: { class?: string } = $props();

	const NAMES: Record<CreateKind, string> = { message: 'Message', event: 'Event', contact: 'Contact' };
	const items: ActionMenuItem[] = CREATE_ITEMS.map((i) => ({
		label: NAMES[i.kind],
		icon: i.icon,
		onSelect: () => void startCreate(i.kind)
	}));

	let open = $state(false);
	let button = $state<HTMLButtonElement>();
	const composing = $derived($composer.mode !== 'closed');

	function onPress() {
		if (composing) {
			open = false;
			requestCloseCompose();
			return;
		}
		open = !open;
	}
</script>

<button
	bind:this={button}
	type="button"
	onclick={onPress}
	class="grid place-items-center rounded-full bg-accent hover:bg-accent-hover text-white cursor-pointer transition-colors {klass}"
	aria-label={composing ? 'Close message' : 'New'}
	title={composing ? 'Close message' : 'New'}
	aria-haspopup={composing ? undefined : 'menu'}
	aria-expanded={composing ? undefined : open}
>
	<!-- + turns an eighth of a turn into × while its menu is open. -->
	<Icon name={composing ? 'close' : 'add'} size={20} class="transition-transform duration-200 {open ? 'rotate-45' : ''}" />
</button>

{#if open}
	<ActionMenu label="New" {items} anchor={button ?? null} align="right" onClose={() => (open = false)} />
{/if}
