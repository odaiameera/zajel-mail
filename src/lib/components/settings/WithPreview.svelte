<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * A settings form with a preview beside it (review §11): only where the
	 * preview says something useful, a column of its own when there is room,
	 * and below the form when there isn't. The preview is information, not
	 * controls: nothing in it takes focus, saves, exports or resets, and it
	 * never covers the Save bar.
	 */
	let {
		label,
		title,
		form,
		preview,
		width = '17rem'
	}: { label: string; title: string; form: Snippet; preview: Snippet; width?: string } = $props();
</script>

<div class="@container" style="--preview-width: {width}">
	<div class="grid gap-x-8 gap-y-2 items-start @[52rem]:grid-cols-[minmax(0,1fr)_var(--preview-width)]">
		<div class="min-w-0">{@render form()}</div>
		<aside
			data-settings-preview
			aria-label={label}
			class="mb-8 rounded-[var(--radius-menu)] border border-border bg-surface-raised p-4 @[52rem]:sticky @[52rem]:top-4 @[52rem]:mt-10"
		>
			<p class="type-category-heading text-text-tertiary mb-3">{title}</p>
			{@render preview()}
		</aside>
	</div>
</div>
