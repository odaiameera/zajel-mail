<script lang="ts">
	/**
	 * The carrier pigeon from the app icon (static/icon.svg, docs/branding),
	 * without its tile: the same ten polygons and colours, for places that
	 * show the brand quietly, such as the empty reading pane.
	 */
	let { size = 64, class: className = '' }: { size?: number; class?: string } = $props();
</script>

<svg width={size} height={size} viewBox="70 110 410 300" aria-hidden="true" class={className}>
	<g transform="translate(-14 26)">
		<polygon points="214,298 236,128 302,298" fill="#1F4E6B" />
		<polygon points="84,222 172,298 204,306" fill="#3A7FA8" />
		<polygon points="84,222 204,306 150,312" fill="#24597A" />
		<polygon points="168,298 366,296 290,370" fill="#24597A" />
		<polygon points="168,298 290,370 236,318" fill="#183F57" />
		<polygon points="190,300 304,96 274,300" fill="#6CB2D8" />
		<polygon points="274,300 304,96 342,298" fill="#3F86B3" />
		<polygon points="318,300 396,226 382,300" fill="#3F86B3" />
		<polygon points="396,226 428,254 382,300" fill="#24597A" />
		<polygon points="428,254 466,270 418,278" fill="#E3B04B" />
	</g>
</svg>
