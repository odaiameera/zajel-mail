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

// Safari QA-03: image placeholders and links that are only an address.
describe('cleanPreview: pictures, redirects and link targets', () => {
	const TRACK = 'https://click.e.brightline.example/ls/click?upn=u001.dGhpcy1pcy1ub3QtYS1yZWFsLXRva2Vu-2FZmFrZS10b2tlbi1mb3ItcmV2aWV3-3D-3D';
	const SIGNED =
		'https://files.northwind.example/exports/2026-05.zip?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=FAKEKEY%2F20261213%2Feu-west-1%2Fs3%2Faws4_request&X-Amz-Signature=3f9a1c0de2b74f5a8e6d9c0b1a2f3e4d5c6b7a8f9e0d1c2b3a4f5e6d7c8b9a0f';

	it('drops a leading image placeholder, then the repeated subject', () => {
		expect(cleanPreview('[image: Example] Monthly digest Read the May issue', 'Monthly digest')).toBe('Read the May issue');
		expect(cleanPreview('[image: Riverside Dental] [image: banner] Thanks for visiting.', 'Your visit summary')).toBe('Thanks for visiting.');
		expect(cleanPreview('[cid:logo@sender.example] \uFFFC Welcome back', 'Hello')).toBe('Welcome back');
	});

	it('prefers the words to a tracking redirect in front of them', () => {
		expect(cleanPreview(`${TRACK} Your receipt for order 8841 is ready. Thank you.`, 'Your receipt for order 8841')).toBe(
			'Your receipt for order 8841 is ready. Thank you.'
		);
		// The redirect hid the picture and the subject behind it.
		expect(cleanPreview(`${TRACK} [image: Example] Monthly digest Read the May issue`, 'Monthly digest')).toBe('Read the May issue');
	});

	it('drops the address after a link’s own words, closed or cut off', () => {
		expect(
			cleanPreview(
				'Your December statement is ready. View statement <https://links.lumen-savings.example/ls/click?upn=u001.c3RhdGVtZW50> Manage alerts <https://links.lumen-savings.example/ls/click?upn=u001.YWxlcnRz',
				'Your December statement'
			)
		).toBe('Your December statement is ready. View statement Manage alerts');
		expect(cleanPreview('Agenda for Friday <https://northwind.example/agenda>', 'x')).toBe('Agenda for Friday');
	});

	it('shows a link-only message by its site, and a readable link as written', () => {
		expect(cleanPreview('https://trk.parcelpost.example/c/eJxVjDsOwjAQRK9ibY0dfiGBkoKSA1BwgY29JCts7HhNhBB3x0iUaZ7mjUZv3A4JmQ', 'Track your parcel')).toBe('trk.parcelpost.example');
		expect(cleanPreview(`<${TRACK}>`, 'x')).toBe('click.e.brightline.example');
		expect(cleanPreview('https://northwind.example/agenda', 'Agenda')).toBe('https://northwind.example/agenda');
		expect(cleanPreview('Track your parcel https://www.parcelpost.example/t/PP-55120', 'Track your parcel')).toBe('https://www.parcelpost.example/t/PP-55120');
	});

	it('shows a signed link by its site, and keeps the sentence around it', () => {
		expect(cleanPreview(`Your export is ready to download: ${SIGNED} The link works for 24 hours.`, 'Your export is ready')).toBe(
			'Your export is ready to download: files.northwind.example The link works for 24 hours.'
		);
		expect(cleanPreview(SIGNED, 'Your export')).toBe('files.northwind.example');
	});

	it('handles mixed Arabic and English around a picture and a redirect', () => {
		expect(
			cleanPreview(
				'[image: شعار قمر] عروض الربيع — Spring offers <https://trk.qamar-books.example/c/eJxVjDsOwjAQRK9ibY0dfiGBkoKSA1BwgY29> خصم ٢٠٪ على كتب التصميم حتى يوم الأحد. Free delivery over 50 د.إ',
				'عروض الربيع — Spring offers'
			)
		).toBe('خصم ٢٠٪ على كتب التصميم حتى يوم الأحد. Free delivery over 50 د.إ');
	});

	it('leaves an equation, its brackets and a readable link alone', () => {
		const maths = 'The fix is a[i] = b[i] + 1, so total = [x] + 2 when x > 0. See https://aziz.example/notes for the working.';
		expect(cleanPreview(maths, 'Checking the formula')).toBe(maths);
		expect(cleanPreview('[1] First item [2] Second item', 'List')).toBe('[1] First item [2] Second item');
		expect(cleanPreview('Write to <sami@aziz.example> (see the notes).', 'x')).toBe('Write to <sami@aziz.example> (see the notes).');
	});

	it('keeps the start of a sentence that opens with the subject', () => {
		expect(cleanPreview('Your December statement is ready to view.', 'Your December statement')).toBe('Your December statement is ready to view.');
		expect(cleanPreview('Invoice INV-2048 for December 2026 is attached.', 'Invoice INV-2048 for December')).toBe(
			'Invoice INV-2048 for December 2026 is attached.'
		);
		expect(cleanPreview('موعد الاجتماع يوم الأحد الساعة العاشرة', 'موعد الاجتماع')).toBe('موعد الاجتماع يوم الأحد الساعة العاشرة');
		// A repeat that something new follows still goes.
		expect(cleanPreview('Lunch on Thursday? Are you free?', 'Lunch on Thursday?')).toBe('Are you free?');
		expect(cleanPreview('Weekly digest: new dates inside', 'Weekly digest')).toBe('new dates inside');
	});

	it('falls back to the original when only a picture was there', () => {
		expect(cleanPreview('[image: Riverside Dental]', 'Your visit')).toBe('[image: Riverside Dental]');
	});

	it('stays fast on long runs that almost match the new rules', () => {
		const inputs = [
			'[image: '.repeat(4000),
			'[image: a] '.repeat(3000) + 'x',
			'<https://a.example/' + 'a'.repeat(20000),
			'https://a.example/?' + 'q=1&'.repeat(5000),
			('word <https://links.a.example/ls/click?upn=' + 'A'.repeat(40) + '> ').repeat(400),
			'( '.repeat(5000) + ')',
			' ,'.repeat(8000)
		];
		const start = performance.now();
		for (const input of inputs) cleanPreview(input, 'x');
		expect(performance.now() - start).toBeLessThan(500);
	});
});

describe('cleanPreview: what a removed link leaves behind', () => {
	const T = 'https://trk.shop.example/c/eJxVjDsOwjAQRK9ibY0dfiGBkoKSA1BwgY29JCts7';
	it('closes up brackets and punctuation around it, and nothing else', () => {
		expect(cleanPreview(`Unsubscribe (${T}) at any time.`, 'x')).toBe('Unsubscribe at any time.');
		expect(cleanPreview(`See the offer at ${T}. It ends Sunday.`, 'x')).toBe('See the offer at. It ends Sunday.');
		expect(cleanPreview('Spaces before dots stay as typed : like this .', 'x')).toBe('Spaces before dots stay as typed : like this .');
	});
});
