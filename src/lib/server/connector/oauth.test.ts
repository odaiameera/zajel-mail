import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

process.env.DATABASE_PATH = join(mkdtempSync(join(tmpdir(), 'zajel-connector-')), 'test.db');

import { getDb } from '../db/index';
import { runMigrations } from '../db/migrate';
import {
	approveRequest,
	connectorEnabled,
	connectorEnabledFor,
	createAuthorizeRequest,
	denyRequest,
	exchangeCode,
	getAuthorizeRequest,
	getClient,
	grantForAccessToken,
	listGrants,
	OAuthFailure,
	parseScope,
	refreshTokens,
	registerClient,
	registeredRedirect,
	resourceAllowed,
	revokeGrant,
	revokeToken,
	SCOPE_READ,
	SCOPE_WRITE,
	setConnectorEnabled,
	validRedirectUri
} from './oauth';

const ISSUER = 'https://mail.example.test';
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'v'.repeat(64);
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');

beforeAll(() => {
	runMigrations();
	getDb().prepare(`INSERT INTO app_user (id, email, password_hash) VALUES ('u1', 'u1@example.test', 'x')`).run();
	getDb()
		.prepare(`INSERT INTO mail_accounts (id, user_id, email, server_url, jmap_account_id, secret_enc) VALUES ('a1', 'u1', 'me@example.test', 'https://mx.test', 'j1', 'x')`)
		.run();
});

const codeOf = (redirect: string) => new URL(redirect).searchParams.get('code')!;

/** An app registers, asks, and is approved: the code it is sent back with. */
function approved(opts: { write?: boolean; scope?: string[]; now?: number } = {}) {
	const client = registerClient({ client_name: 'Claude', redirect_uris: [CALLBACK] });
	const id = createAuthorizeRequest(
		{ clientId: client.id, redirectUri: CALLBACK, state: 'abc', codeChallenge: CHALLENGE, scope: opts.scope ?? [SCOPE_READ, SCOPE_WRITE] },
		opts.now
	);
	const request = getAuthorizeRequest(id, opts.now)!;
	const redirect = approveRequest(request, { userId: 'u1', accountIds: ['a1'], write: opts.write ?? true, timeZone: 'Asia/Amman' }, ISSUER, opts.now);
	return { client, redirect, code: codeOf(redirect) };
}

describe('where an app may be sent back to', () => {
	it('takes https, and http only on this computer', () => {
		expect(validRedirectUri(CALLBACK)).toBe(CALLBACK);
		expect(validRedirectUri('http://localhost:53124/callback')).toBe('http://localhost:53124/callback');
		expect(validRedirectUri('http://127.0.0.1:8080/cb')).not.toBeNull();
		expect(validRedirectUri('http://example.test/cb')).toBeNull();
	});

	it('refuses anything a browser would run or that hides where it goes', () => {
		for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'claude://cb', 'https://user:pw@example.test/', 'https://example.test/cb#frag', 'not a url', 42, null]) {
			expect(validRedirectUri(bad)).toBeNull();
		}
	});

	it('registers an app only with such addresses', () => {
		expect(() => registerClient({ redirect_uris: ['javascript:alert(1)'] })).toThrow(OAuthFailure);
		expect(() => registerClient({ redirect_uris: [] })).toThrow(OAuthFailure);
		expect(() => registerClient({})).toThrow(OAuthFailure);
		expect(() => registerClient({ redirect_uris: [CALLBACK, 'http://example.test/'] })).toThrow(OAuthFailure);
	});

	it('answers only at an address the app registered, the port aside on this computer', () => {
		const web = registerClient({ client_name: 'Claude', redirect_uris: [CALLBACK] });
		expect(registeredRedirect(web, CALLBACK)).toBe(CALLBACK);
		expect(registeredRedirect(web, 'https://claude.ai.evil.test/api/mcp/auth_callback')).toBeNull();
		expect(registeredRedirect(web, `${CALLBACK}/extra`)).toBeNull();
		expect(registeredRedirect(web, null)).toBeNull();

		const local = registerClient({ redirect_uris: ['http://localhost:1111/callback'] });
		expect(registeredRedirect(local, 'http://localhost:2222/callback')).toBe('http://localhost:2222/callback');
		expect(registeredRedirect(local, 'http://localhost:2222/other')).toBeNull();
		expect(registeredRedirect(local, 'https://localhost:2222/callback')).toBeNull();
	});

	it('keeps an app’s name short and on one line', () => {
		const client = registerClient({ client_name: `Claude\n\u0000${'x'.repeat(200)}`, redirect_uris: [CALLBACK] });
		expect(client.name.length).toBeLessThanOrEqual(80);
		expect(client.name.includes('\n') || client.name.includes('\u0000')).toBe(false);
		expect(registerClient({ redirect_uris: [CALLBACK] }).name).toBe('An app');
		expect(getClient(client.id)?.redirectUris).toEqual([CALLBACK]);
	});
});

describe('what a request may ask for', () => {
	it('reads both scopes from none, drops unknown ones, and never grants writing without reading', () => {
		expect(parseScope(null)).toEqual([SCOPE_READ, SCOPE_WRITE]);
		expect(parseScope('zajel.read')).toEqual([SCOPE_READ]);
		expect(parseScope('zajel.write')).toEqual([SCOPE_READ, SCOPE_WRITE]);
		expect(parseScope('admin openid zajel.read')).toEqual([SCOPE_READ]);
	});

	it('accepts only this server’s MCP address as the resource', () => {
		expect(resourceAllowed(null, ISSUER)).toBe(true);
		expect(resourceAllowed(`${ISSUER}/mcp`, ISSUER)).toBe(true);
		expect(resourceAllowed('https://other.test/mcp', ISSUER)).toBe(false);
		expect(resourceAllowed(`${ISSUER}/api/send`, ISSUER)).toBe(false);
	});
});

describe('connecting an app', () => {
	it('is off until switched on, per login', () => {
		expect(connectorEnabled()).toBe(false);
		setConnectorEnabled('u1', true);
		expect(connectorEnabled()).toBe(true);
		expect(connectorEnabledFor('u1')).toBe(true);
		setConnectorEnabled('u1', false);
		expect(connectorEnabledFor('u1')).toBe(false);
		setConnectorEnabled('u1', true);
	});

	it('sends the app back with a code, its state and who answered', () => {
		const { redirect } = approved();
		const url = new URL(redirect);
		expect(url.origin + url.pathname).toBe(CALLBACK);
		expect(url.searchParams.get('state')).toBe('abc');
		expect(url.searchParams.get('iss')).toBe(ISSUER);
		expect(url.searchParams.get('code')).toMatch(/^zjc_/);
	});

	it('trades the code for tokens that stand for what was approved', () => {
		const { client, code } = approved();
		const tokens = exchangeCode({ code, clientId: client.id, redirectUri: CALLBACK, codeVerifier: VERIFIER });
		expect(tokens.token_type).toBe('Bearer');
		expect(tokens.scope).toBe('zajel.read zajel.write');
		const grant = grantForAccessToken(tokens.access_token)!;
		expect(grant).toMatchObject({ userId: 'u1', clientName: 'Claude', accountIds: ['a1'], timeZone: 'Asia/Amman' });
		// A refresh token is not a way in.
		expect(grantForAccessToken(tokens.refresh_token)).toBeNull();
		expect(grantForAccessToken('zja_made-up')).toBeNull();
	});

	it('stores no code or token as it is', () => {
		const { client, code } = approved();
		const tokens = exchangeCode({ code, clientId: client.id, redirectUri: CALLBACK, codeVerifier: VERIFIER });
		const stored = JSON.stringify([
			getDb().prepare('SELECT * FROM oauth_tokens').all(),
			getDb().prepare('SELECT * FROM oauth_codes').all()
		]);
		expect(stored).not.toContain(tokens.access_token);
		expect(stored).not.toContain(tokens.refresh_token);
		expect(stored).not.toContain(code);
	});

	it('grants read only when that is what you chose, or all that was asked', () => {
		const chosen = approved({ write: false });
		expect(exchangeCode({ code: chosen.code, clientId: chosen.client.id, redirectUri: CALLBACK, codeVerifier: VERIFIER }).scope).toBe('zajel.read');
		// The page can't hand out more than the app asked for.
		const asked = approved({ write: true, scope: [SCOPE_READ] });
		expect(exchangeCode({ code: asked.code, clientId: asked.client.id, redirectUri: CALLBACK, codeVerifier: VERIFIER }).scope).toBe('zajel.read');
	});

	it('spends the code on the first try, right or wrong', () => {
		const { client, code } = approved();
		expect(() => exchangeCode({ code, clientId: client.id, redirectUri: CALLBACK, codeVerifier: 'w'.repeat(64) })).toThrow(/code_verifier/);
		expect(() => exchangeCode({ code, clientId: client.id, redirectUri: CALLBACK, codeVerifier: VERIFIER })).toThrow(/not valid/);

		const second = approved();
		exchangeCode({ code: second.code, clientId: second.client.id, redirectUri: CALLBACK, codeVerifier: VERIFIER });
		expect(() => exchangeCode({ code: second.code, clientId: second.client.id, redirectUri: CALLBACK, codeVerifier: VERIFIER })).toThrow(OAuthFailure);
	});

	it('refuses a code from another app, for another address, or after a minute', () => {
		const other = registerClient({ redirect_uris: [CALLBACK] });
		const a = approved();
		expect(() => exchangeCode({ code: a.code, clientId: other.id, redirectUri: CALLBACK, codeVerifier: VERIFIER })).toThrow(OAuthFailure);
		const b = approved();
		expect(() => exchangeCode({ code: b.code, clientId: b.client.id, redirectUri: 'https://evil.test/cb', codeVerifier: VERIFIER })).toThrow(/redirect_uri/);
		const c = approved();
		expect(() => exchangeCode({ code: c.code, clientId: c.client.id, redirectUri: CALLBACK, codeVerifier: VERIFIER }, Date.now() + 61_000)).toThrow(OAuthFailure);
	});

	it('forgets a request once answered, and one left unanswered for ten minutes', () => {
		const client = registerClient({ redirect_uris: [CALLBACK] });
		const input = { clientId: client.id, redirectUri: CALLBACK, state: null, codeChallenge: CHALLENGE, scope: [SCOPE_READ] };
		const declined = getAuthorizeRequest(createAuthorizeRequest(input))!;
		const back = new URL(denyRequest(declined, ISSUER));
		expect(back.searchParams.get('error')).toBe('access_denied');
		expect(back.searchParams.has('state')).toBe(false);
		expect(getAuthorizeRequest(declined.id)).toBeNull();

		const stale = createAuthorizeRequest(input);
		expect(getAuthorizeRequest(stale, Date.now() + 11 * 60_000)).toBeNull();
	});
});

describe('tokens over time', () => {
	const connect = () => {
		const { client, code } = approved();
		return { client, tokens: exchangeCode({ code, clientId: client.id, redirectUri: CALLBACK, codeVerifier: VERIFIER }) };
	};

	it('lets an access token in for an hour', () => {
		const { tokens } = connect();
		expect(grantForAccessToken(tokens.access_token, Date.now() + 59 * 60_000)).not.toBeNull();
		expect(grantForAccessToken(tokens.access_token, Date.now() + 61 * 60_000)).toBeNull();
	});

	it('trades a refresh token for a new pair, for the app it was given to', () => {
		const { client, tokens } = connect();
		expect(() => refreshTokens({ refreshToken: tokens.refresh_token, clientId: 'someone-else' })).toThrow(OAuthFailure);
		const next = refreshTokens({ refreshToken: tokens.refresh_token, clientId: client.id });
		expect(next.refresh_token).not.toBe(tokens.refresh_token);
		expect(grantForAccessToken(next.access_token)).not.toBeNull();
		expect(() => refreshTokens({ refreshToken: tokens.access_token, clientId: client.id })).toThrow(OAuthFailure);
	});

	it('allows a traded-in refresh token again within a minute, for an answer that got lost', () => {
		const { client, tokens } = connect();
		refreshTokens({ refreshToken: tokens.refresh_token, clientId: client.id });
		expect(() => refreshTokens({ refreshToken: tokens.refresh_token, clientId: client.id }, Date.now() + 30_000)).not.toThrow();
	});

	it('ends the grant when a traded-in refresh token turns up later', () => {
		const { client, tokens } = connect();
		const next = refreshTokens({ refreshToken: tokens.refresh_token, clientId: client.id });
		expect(() => refreshTokens({ refreshToken: tokens.refresh_token, clientId: client.id }, Date.now() + 5 * 60_000)).toThrow(OAuthFailure);
		expect(grantForAccessToken(next.access_token)).toBeNull();
		expect(() => refreshTokens({ refreshToken: next.refresh_token, clientId: client.id })).toThrow(OAuthFailure);
	});

	it('replaces an app’s earlier connection when it connects again', () => {
		const client = registerClient({ client_name: 'Again', redirect_uris: [CALLBACK] });
		const once = () => {
			const request = getAuthorizeRequest(createAuthorizeRequest({ clientId: client.id, redirectUri: CALLBACK, state: null, codeChallenge: CHALLENGE, scope: [SCOPE_READ] }))!;
			const code = codeOf(approveRequest(request, { userId: 'u1', accountIds: ['a1'], write: false, timeZone: 'UTC' }, ISSUER));
			return exchangeCode({ code, clientId: client.id, redirectUri: CALLBACK, codeVerifier: VERIFIER });
		};
		const first = once();
		const second = once();
		expect(grantForAccessToken(first.access_token)).toBeNull();
		expect(grantForAccessToken(second.access_token)).not.toBeNull();
		expect(listGrants('u1').filter((grant) => grant.clientName === 'Again')).toHaveLength(1);
	});

	it('disconnects from Settings, or when the app hands a token back', () => {
		const a = connect();
		const grant = grantForAccessToken(a.tokens.access_token)!;
		expect(revokeGrant('someone-else', grant.id)).toBe(false);
		expect(revokeGrant('u1', grant.id)).toBe(true);
		expect(grantForAccessToken(a.tokens.access_token)).toBeNull();
		expect(() => refreshTokens({ refreshToken: a.tokens.refresh_token, clientId: a.client.id })).toThrow(OAuthFailure);

		const b = connect();
		revokeToken(b.tokens.refresh_token);
		expect(grantForAccessToken(b.tokens.access_token)).toBeNull();
		expect(() => revokeToken('never-issued')).not.toThrow();
	});

	it('goes with the mail account’s login', () => {
		const { tokens } = connect();
		getDb().prepare(`INSERT INTO app_user (id, email, password_hash) VALUES ('u2', 'u2@example.test', 'x')`).run();
		expect(listGrants('u2')).toEqual([]);
		expect(grantForAccessToken(tokens.access_token)?.userId).toBe('u1');
	});
});
