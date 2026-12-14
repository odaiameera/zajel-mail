/**
 * A stand-in for `$app/state`'s page in tests, reactive like the real one,
 * so a test can move to another route or mail account and the component
 * sees it.
 */
export const fakePage = $state({
	url: new URL('http://localhost/inbox'),
	data: { activeAccountId: 'acct-a' } as Record<string, unknown>
});
