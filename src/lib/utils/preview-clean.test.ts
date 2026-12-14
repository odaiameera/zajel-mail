import { describe, expect, it } from 'vitest';
import { cleanPreview } from './preview-clean';

describe('cleanPreview', () => {
	it('drops a repeated subject and the separator after it', () => {
		expect(cleanPreview('Weekly digest ====== New dates inside', 'Weekly digest')).toBe('New dates inside');
	});

	it('keeps a meaningful equals sign', () => {
		expect(cleanPreview('x = y + 2', 'Maths')).toBe('x = y + 2');
		expect(cleanPreview('The fix is a === b, not a == b.', null)).toBe('The fix is a === b, not a == b.');
	});

	it('only drops a whole repeated subject', () => {
		expect(cleanPreview('Weekly digests are back next month', 'Weekly digest')).toBe('Weekly digests are back next month');
	});

	it('drops a mixed-language repeated subject', () => {
		expect(cleanPreview('تأكيد الحجز — Flight 204 — check-in opens tomorrow', 'تأكيد الحجز — Flight 204')).toBe(
			'check-in opens tomorrow'
		);
	});

	it('removes preheader padding', () => {
		const pad = '͏‌ '.repeat(8);
		expect(cleanPreview(`Winter sale ${pad} 30% off until Sunday.`, 'Sale')).toBe('Winter sale 30% off until Sunday.');
	});

	it('skips a leading "view in browser" sentence', () => {
		const pad = '͏‌ '.repeat(6);
		expect(cleanPreview(`View this email in your browser ${pad} Winter sale: 30% off.`, 'Sale')).toBe('Winter sale: 30% off.');
		expect(cleanPreview('Having trouble viewing this email? Your order has shipped.', 'x')).toBe('Your order has shipped.');
	});

	it('removes leaked style blocks and CSS rules', () => {
		expect(cleanPreview('<style>.a{color:red}</style>Hello there', 'x')).toBe('Hello there');
		expect(
			cleanPreview('@media only screen and (max-width:600px){ .col{width:100%!important} .hide{display:none} } Your order has shipped.', 'x')
		).toBe('Your order has shipped.');
		expect(cleanPreview('body { margin: 0; padding: 0 } table td { font-family: Arial } Hi Layla', 'x')).toBe('Hi Layla');
	});

	it('leaves code and braces that are not CSS', () => {
		expect(cleanPreview('const style = { color: red } is what broke the build', 'x')).toBe(
			'const style = { color: red } is what broke the build'
		);
		expect(cleanPreview('if (a == b) { return c; } else { throw }', 'x')).toBe('if (a == b) { return c; } else { throw }');
	});

	it('removes decorative separator runs but keeps URLs and punctuation', () => {
		expect(cleanPreview('Top stories ———— Design ********** Search ..... More', 'x')).toBe('Top stories Design Search More');
		expect(cleanPreview('See https://example.test/a----b for details... really?!', 'x')).toBe(
			'See https://example.test/a----b for details... really?!'
		);
	});

	it('keeps Arabic text, its joiners and its numerals', () => {
		const persian = 'می‌خواهم فردا بیایم';
		expect(cleanPreview(persian, 'x')).toBe(persian);
		expect(cleanPreview('عروض نهاية الأسبوع ———— خصم ٢٠٪ على الكتب', 'عروض نهاية الأسبوع')).toBe('خصم ٢٠٪ على الكتب');
		expect(cleanPreview('السلام عليكم، نذكّركم بموعد الاجتماع.', 'موعد')).toBe('السلام عليكم، نذكّركم بموعد الاجتماع.');
	});

	it('keeps emoji sequences whole', () => {
		const family = 'Family photo \u{1F468}‍\u{1F469}‍\u{1F467} and a thumbs up \u{1F44D}\u{1F3FD}';
		expect(cleanPreview(family, 'x')).toBe(family);
	});

	it('collapses whitespace', () => {
		expect(cleanPreview('  Hello \n\n  there\t friend  ', 'x')).toBe('Hello there friend');
	});

	it('returns empty for empty input', () => {
		expect(cleanPreview('', 'x')).toBe('');
		expect(cleanPreview(null, 'x')).toBe('');
		expect(cleanPreview(undefined)).toBe('');
		expect(cleanPreview('   \n ', 'x')).toBe('');
	});

	it('falls back to the original when cleaning would leave nothing', () => {
		expect(cleanPreview('Weekly digest', 'Weekly digest')).toBe('Weekly digest');
		expect(cleanPreview('====== ------', 'x')).toBe('====== ------');
	});

	it('survives malformed input', () => {
		expect(() => cleanPreview('\uD800 broken surrogate', 'x')).not.toThrow();
		expect(cleanPreview('\uD800 broken surrogate', 'x')).toContain('broken surrogate');
		expect(() => cleanPreview('<style>.a{color:red', 'x')).not.toThrow();
		expect(cleanPreview('<style>.a{color:red', 'x')).toBe('<style>.a{color:red');
		expect(cleanPreview('{{{{ }}}} @media {', 'x')).toBe('{{{{ }}}} @media {');
	});
});

describe('cleanPreview on hostile input', () => {
	it('stays fast on long runs that almost match', () => {
		const inputs = [
			' '.repeat(5000) + '͏',
			'͏' + '  '.repeat(4000) + 'x',
			'a b c d e f g h i j k l m n o p q r s t u v w x y z '.repeat(200) + '{',
			'td.a.b.c:hover:focus:active '.repeat(300) + '{ x }',
			'@media ' + '{'.repeat(2000),
			'='.repeat(10000) + 'x'
		];
		const start = performance.now();
		for (const input of inputs) cleanPreview(input, 'x');
		expect(performance.now() - start).toBeLessThan(500);
	});
});
