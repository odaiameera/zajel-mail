import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('./layout.css', import.meta.url)), 'utf8');

function colours(block: string): Record<string, string> {
	return Object.fromEntries([...block.matchAll(/^\t(--color-[a-z-]+):\s*([^;]+);/gm)].map((m) => [m[1], m[2].trim()]));
}
function block(selector: string): string {
	const start = css.indexOf(`${selector} {`);
	return css.slice(start, css.indexOf('\n}\n', start));
}

describe('the theme scopes', () => {
	it('draws the dark preview in exactly the dark theme’s colours', () => {
		expect(colours(block('.theme-scope-dark'))).toEqual(colours(block('@theme')));
	});

	it('draws the light preview with the light theme’s own block', () => {
		expect(css).toContain('html.light,\n.theme-scope-light {');
	});
});
