<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import ActionMenu, { type ActionMenuItem } from './ActionMenu.svelte';
	import { CREATE_ITEMS, startCreate, type CreateKind } from '$lib/create-actions';

	/**
	 * The desktop way to start something (review §5): a split button at the
	 * top of the app's left column. The main part starts the app's own kind
	 * of item in one click (a message in Mail, an event in Calendar, a
	 * contact in Contacts); the chevron offers all three. Collapsed, it is
	 * two square buttons with the same names.
	 *
	 * Filled with the accent fill rather than the review's #3274DF: white on
	 * #3274DF is 4.2:1, under the 4.5:1 a 14px label needs; the accent fill
	 * (#2563C7) is 5.7:1, its hover 4.8:1.
	 */
	let { primary = 'message', collapsed = false }: { primary?: CreateKind; collapsed?: boolean } = $props();

	const main = $derived(CREATE_ITEMS.find((i) => i.kind === primary) ?? CREATE_ITEMS[0]);
	let open = $state(false);
	let chevron = $state<HTMLButtonElement>();

	const items = $derived<ActionMenuItem[]>(
		CREATE_ITEMS.map((i) => ({ label: i.label, icon: i.icon, onSelect: () => void startCreate(i.kind) }))
	);
</script>

{#if collapsed}
	<div class="flex flex-col items-center gap-1">
		<button
			type="button"
			data-create-primary
			onclick={() => void startCreate(main.kind)}
			title={main.label}
			aria-label={main.label}
			class="w-10 h-10 grid place-items-center rounded-[10px] bg-accent hover:bg-accent-hover text-white cursor-pointer transition-colors"
		>
			<Icon name={main.icon} size={16} />
		</button>
		<button
			bind:this={chevron}
			type="button"
			data-create-menu
			onclick={() => (open = !open)}
			title="More things to create"
			aria-label="More things to create"
			aria-haspopup="menu"
			aria-expanded={open}
			class="w-10 h-5 grid place-items-center rounded-md text-text-secondary hover:text-text hover:bg-surface-hover cursor-pointer transition-colors"
		>
			<Icon name="dropdown" size={14} />
		</button>
	</div>
{:else}
	<div class="flex h-10 rounded-[10px] bg-accent text-white">
		<button
			type="button"
			data-create-primary
			onclick={() => void startCreate(main.kind)}
			class="flex-1 min-w-0 flex items-center gap-2 pl-4 pr-3 rounded-s-[10px] text-sm font-semibold hover:bg-accent-hover cursor-pointer transition-colors"
		>
			<Icon name={main.icon} size={16} />
			<span class="truncate">{main.label}</span>
		</button>
		<span class="w-px my-2 bg-white/30" aria-hidden="true"></span>
		<button
			bind:this={chevron}
			type="button"
			data-create-menu
			onclick={() => (open = !open)}
			title="More things to create"
			aria-label="More things to create"
			aria-haspopup="menu"
			aria-expanded={open}
			class="w-9 grid place-items-center rounded-e-[10px] hover:bg-accent-hover cursor-pointer transition-colors"
		>
			<Icon name="dropdown" size={16} />
		</button>
	</div>
{/if}

{#if open}
	<ActionMenu label="Create" {items} anchor={chevron ?? null} align="left" onClose={() => (open = false)} />
{/if}
