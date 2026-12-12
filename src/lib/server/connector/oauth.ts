import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { getDb } from '../db/index';

/**
 * The connector's sign-in: a small OAuth 2.1 authorization server, enough
 * for an MCP client (Claude) to be let into this mailbox and no more.
 *
 * - The app registers itself (RFC 7591). Registration gives nothing away:
 *   it is a name and the addresses the app may be sent back to.
 * - It sends you to /oauth/authorize; you approve it on a page here, signed
 *   in, for the accounts and the reach you choose.
 * - It trades the one-time code for an access token (an hour) and a refresh
 *   token (used once each, 60 days), proving with PKCE that it is the app
 *   that asked. Apps are public clients: there is no client secret to keep.
 *
 * Only hashes of codes and tokens are stored. See migration 034.
 */

export const SCOPE_READ = 'zajel.read';
export const SCOPE_WRITE = 'zajel.write';
export const SCOPES = [SCOPE_READ, SCOPE_WRITE] as const;

const REQUEST_TTL_MS = 10 * 60 * 1000;
const CODE_TTL_MS = 60 * 1000;
export const ACCESS_TTL_MS = 60 * 60 * 1000;
const REFRESH_TTL_MS = 60 * 24 * 60 * 60 * 1000;
/**
 * A refresh token that was just traded in still works for this long, for an
 * app whose first try never saw the answer. Past it, a second use means the
 * token was copied, and the grant ends.
 */
const REFRESH_GRACE_MS = 60 * 1000;
/** Apps that registered but were never approved are forgotten after this. */
const UNUSED_CLIENT_DAYS = 1;
/** Anyone can register and start a request, so only this many may wait at once. */
const MAX_UNUSED_CLIENTS = 200;
const MAX_OPEN_REQUESTS = 200;

export interface OAuthClient {
	id: string;
	name: string;
	redirectUris: string[];
}

export interface AuthorizeRequest {
	id: string;
	clientId: string;
	redirectUri: string;
	state: string | null;
	codeChallenge: string;
	scope: string[];
}

export interface Grant {
	id: string;
	userId: string;
	clientId: string;
	clientName: string;
	accountIds: string[];
	scope: string[];
	timeZone: string;
	createdAt: string;
	lastUsedAt: string | null;
}

export interface TokenResponse {
	access_token: string;
	token_type: 'Bearer';
	expires_in: number;
	refresh_token: string;
	scope: string;
}

/** An OAuth error, as its `error` code and what to say about it. */
export class OAuthFailure extends Error {
	constructor(
		readonly code: string,
		message: string,
		readonly status = 400
	) {
		super(message);
	}
}

interface GrantRow {
	id: string;
	user_id: string;
	client_id: string;
	client_name: string;
	account_ids: string;
	scope: string;
	time_zone: string;
	created_at: string;
	last_used_at: string | null;
}

let _stmts: ReturnType<typeof prepareStmts> | null = null;
function prepareStmts() {
	const db = getDb();
	return {
		enabledAny: db.prepare(`SELECT 1 FROM connector_settings WHERE enabled = 1 LIMIT 1`),
		enabledFor: db.prepare(`SELECT enabled FROM connector_settings WHERE user_id = ?`),
		setEnabled: db.prepare(
			`INSERT INTO connector_settings (user_id, enabled) VALUES (?, ?)
			 ON CONFLICT (user_id) DO UPDATE SET enabled = excluded.enabled, updated_at = datetime('now')`
		),

		clientInsert: db.prepare(`INSERT INTO oauth_clients (id, name, redirect_uris) VALUES (?, ?, ?)`),
		clientGet: db.prepare(`SELECT id, name, redirect_uris FROM oauth_clients WHERE id = ?`),
		clientPrune: db.prepare(
			`DELETE FROM oauth_clients
			 WHERE created_at < datetime('now', ?)
			   AND id NOT IN (SELECT client_id FROM oauth_grants)
			   AND id NOT IN (SELECT client_id FROM oauth_codes)`
		),
		clientUnused: db.prepare(
			`SELECT COUNT(*) AS n FROM oauth_clients WHERE id NOT IN (SELECT client_id FROM oauth_grants)`
		),

		requestInsert: db.prepare(
			`INSERT INTO oauth_requests (id, client_id, redirect_uri, state, code_challenge, scope, expires_at)
			 VALUES (@id, @clientId, @redirectUri, @state, @codeChallenge, @scope, @expiresAt)`
		),
		requestGet: db.prepare(`SELECT * FROM oauth_requests WHERE id = ? AND expires_at > ?`),
		requestDelete: db.prepare(`DELETE FROM oauth_requests WHERE id = ?`),
		requestPrune: db.prepare(`DELETE FROM oauth_requests WHERE expires_at <= ?`),
		requestCount: db.prepare(`SELECT COUNT(*) AS n FROM oauth_requests`),

		codeInsert: db.prepare(
			`INSERT INTO oauth_codes (code_hash, user_id, client_id, redirect_uri, code_challenge, account_ids, scope, time_zone, expires_at)
			 VALUES (@hash, @userId, @clientId, @redirectUri, @codeChallenge, @accountIds, @scope, @timeZone, @expiresAt)`
		),
		codeGet: db.prepare(`SELECT * FROM oauth_codes WHERE code_hash = ?`),
		codeDelete: db.prepare(`DELETE FROM oauth_codes WHERE code_hash = ?`),
		codePrune: db.prepare(`DELETE FROM oauth_codes WHERE expires_at <= ?`),

		grantInsert: db.prepare(
			`INSERT INTO oauth_grants (id, user_id, client_id, client_name, account_ids, scope, time_zone)
			 VALUES (@id, @userId, @clientId, @clientName, @accountIds, @scope, @timeZone)`
		),
		grantGet: db.prepare(`SELECT * FROM oauth_grants WHERE id = ?`),
		grantList: db.prepare(`SELECT * FROM oauth_grants WHERE user_id = ? ORDER BY created_at DESC, rowid DESC`),
		grantDelete: db.prepare(`DELETE FROM oauth_grants WHERE id = ?`),
		grantDeleteForUser: db.prepare(`DELETE FROM oauth_grants WHERE id = ? AND user_id = ?`),
		grantDeleteSameApp: db.prepare(`DELETE FROM oauth_grants WHERE user_id = ? AND client_id = ?`),
		// Throttled, so a burst of tool calls is one write.
		grantTouch: db.prepare(
			`UPDATE oauth_grants SET last_used_at = datetime('now')
			 WHERE id = ? AND (last_used_at IS NULL OR last_used_at < datetime('now', '-1 minute'))`
		),

		tokenInsert: db.prepare(`INSERT INTO oauth_tokens (token_hash, grant_id, kind, expires_at) VALUES (?, ?, ?, ?)`),
		tokenGet: db.prepare(`SELECT grant_id, kind, expires_at, replaced_at FROM oauth_tokens WHERE token_hash = ?`),
		tokenReplace: db.prepare(`UPDATE oauth_tokens SET replaced_at = ? WHERE token_hash = ? AND replaced_at IS NULL`),
		tokenPrune: db.prepare(`DELETE FROM oauth_tokens WHERE expires_at <= ?`)
	};
}
function stmts() {
	return (_stmts ??= prepareStmts());
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const secret = (prefix: string) => `${prefix}_${randomBytes(32).toString('base64url')}`;

function strings(json: string): string[] {
	try {
		const parsed = JSON.parse(json);
		return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
	} catch {
		return [];
	}
}

function toGrant(row: GrantRow): Grant {
	return {
		id: row.id,
		userId: row.user_id,
		clientId: row.client_id,
		clientName: row.client_name,
		accountIds: strings(row.account_ids),
		scope: row.scope.split(' ').filter(Boolean),
		timeZone: row.time_zone,
		createdAt: row.created_at,
		lastUsedAt: row.last_used_at
	};
}

// --- on and off ----------------------------------------------------------------

/** Whether anyone here has the connector on: what the endpoints an app reaches before signing in go by. */
export function connectorEnabled(): boolean {
	return stmts().enabledAny.get() !== undefined;
}

export function connectorEnabledFor(userId: string): boolean {
	return (stmts().enabledFor.get(userId) as { enabled: number } | undefined)?.enabled === 1;
}

/** Switching it off leaves the connected apps listed, and refuses them until it is on again. */
export function setConnectorEnabled(userId: string, enabled: boolean): void {
	stmts().setEnabled.run(userId, enabled ? 1 : 0);
}

// --- apps ----------------------------------------------------------------------

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Where an app may be sent back to: an https address, or http on this
 * computer (a desktop or command-line app listening for the answer). The
 * browser is sent there by script, so nothing else, `javascript:` least of
 * all, is ever accepted.
 */
export function validRedirectUri(value: unknown): string | null {
	if (typeof value !== 'string' || value.length > 2000) return null;
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return null;
	}
	if (url.hash || url.username || url.password) return null;
	if (url.protocol === 'https:') return url.href;
	if (url.protocol === 'http:' && LOOPBACK.has(url.hostname)) return url.href;
	return null;
}

/** An app on this computer picks a free port each time, so a loopback address matches on everything but the port. */
function sameRedirect(registered: string, asked: string): boolean {
	if (registered === asked) return true;
	const a = new URL(registered);
	const b = new URL(asked);
	if (a.protocol !== 'http:' || !LOOPBACK.has(a.hostname)) return false;
	return b.protocol === 'http:' && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
}

function cleanName(value: unknown): string {
	// eslint-disable-next-line no-control-regex -- control characters are what is being removed
	const name = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80) : '';
	return name || 'An app';
}

/** Register an app from its RFC 7591 metadata. */
export function registerClient(metadata: unknown): OAuthClient {
	const body = (metadata && typeof metadata === 'object' ? metadata : {}) as Record<string, unknown>;
	const asked = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
	const redirectUris = asked.map(validRedirectUri);
	if (redirectUris.length === 0 || redirectUris.length > 10 || redirectUris.some((uri) => uri === null)) {
		throw new OAuthFailure(
			'invalid_redirect_uri',
			'redirect_uris must be one to ten https addresses (http is accepted for localhost only)'
		);
	}
	const s = stmts();
	s.clientPrune.run(`-${UNUSED_CLIENT_DAYS} days`);
	if ((s.clientUnused.get() as { n: number }).n >= MAX_UNUSED_CLIENTS) {
		throw new OAuthFailure('temporarily_unavailable', 'Too many apps are waiting to be approved; try again later', 429);
	}
	const client: OAuthClient = { id: randomUUID(), name: cleanName(body.client_name), redirectUris: redirectUris as string[] };
	s.clientInsert.run(client.id, client.name, JSON.stringify(client.redirectUris));
	return client;
}

export function getClient(id: string): OAuthClient | null {
	const row = stmts().clientGet.get(id) as { id: string; name: string; redirect_uris: string } | undefined;
	return row ? { id: row.id, name: row.name, redirectUris: strings(row.redirect_uris) } : null;
}

/** The registered address `asked` names, or null: the only place an answer is ever sent. */
export function registeredRedirect(client: OAuthClient, asked: string | null): string | null {
	const uri = validRedirectUri(asked);
	return uri && client.redirectUris.some((registered) => sameRedirect(registered, uri)) ? uri : null;
}

// --- a request to connect --------------------------------------------------------

/** The scopes a request names, or both when it names none; unknown ones are dropped. */
export function parseScope(value: string | null | undefined): string[] {
	const asked = (value ?? '').split(/\s+/).filter((s): s is (typeof SCOPES)[number] => (SCOPES as readonly string[]).includes(s));
	if (asked.length === 0) return [...SCOPES];
	// Changing mail means reading it too.
	return asked.includes(SCOPE_WRITE) ? [...SCOPES] : [SCOPE_READ];
}

/** Keep a checked request while you sign in and decide; `id` is what the consent page is opened with. */
export function createAuthorizeRequest(input: Omit<AuthorizeRequest, 'id'>, nowMs = Date.now()): string {
	const s = stmts();
	s.requestPrune.run(nowMs);
	if ((s.requestCount.get() as { n: number }).n >= MAX_OPEN_REQUESTS) {
		throw new OAuthFailure('temporarily_unavailable', 'Too many requests are waiting; try again in a few minutes', 429);
	}
	const id = randomBytes(24).toString('base64url');
	s.requestInsert.run({ ...input, id, scope: input.scope.join(' '), expiresAt: nowMs + REQUEST_TTL_MS });
	return id;
}

export function getAuthorizeRequest(id: string, nowMs = Date.now()): AuthorizeRequest | null {
	const row = stmts().requestGet.get(id, nowMs) as
		| { id: string; client_id: string; redirect_uri: string; state: string | null; code_challenge: string; scope: string }
		| undefined;
	if (!row) return null;
	return {
		id: row.id,
		clientId: row.client_id,
		redirectUri: row.redirect_uri,
		state: row.state,
		codeChallenge: row.code_challenge,
		scope: row.scope.split(' ').filter(Boolean)
	};
}

/** The address the browser goes back to the app at, with the answer. */
export function redirectWith(request: Pick<AuthorizeRequest, 'redirectUri' | 'state'>, issuer: string, params: Record<string, string>): string {
	const url = new URL(request.redirectUri);
	for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
	if (request.state !== null) url.searchParams.set('state', request.state);
	url.searchParams.set('iss', issuer);
	return url.href;
}

/** You said no: the request is spent and the app is told. */
export function denyRequest(request: AuthorizeRequest, issuer: string): string {
	stmts().requestDelete.run(request.id);
	return redirectWith(request, issuer, { error: 'access_denied', error_description: 'The request was declined' });
}

/**
 * You said yes: the request becomes a one-time code for what you chose, good
 * for a minute. Returns where to send the browser.
 */
export function approveRequest(
	request: AuthorizeRequest,
	choice: { userId: string; accountIds: string[]; write: boolean; timeZone: string },
	issuer: string,
	nowMs = Date.now()
): string {
	const s = stmts();
	const code = secret('zjc');
	// Never more than was asked for, whatever the page sent.
	const scope = choice.write && request.scope.includes(SCOPE_WRITE) ? [SCOPE_READ, SCOPE_WRITE] : [SCOPE_READ];
	getDb().transaction(() => {
		s.requestDelete.run(request.id);
		s.codePrune.run(nowMs);
		s.codeInsert.run({
			hash: sha256(code),
			userId: choice.userId,
			clientId: request.clientId,
			redirectUri: request.redirectUri,
			codeChallenge: request.codeChallenge,
			accountIds: JSON.stringify(choice.accountIds),
			scope: scope.join(' '),
			timeZone: choice.timeZone,
			expiresAt: nowMs + CODE_TTL_MS
		});
	})();
	return redirectWith(request, issuer, { code });
}

// --- tokens ----------------------------------------------------------------------

function issueTokens(grant: Grant, nowMs: number): TokenResponse {
	const s = stmts();
	const access = secret('zja');
	const refresh = secret('zjr');
	s.tokenPrune.run(nowMs);
	s.tokenInsert.run(sha256(access), grant.id, 'access', nowMs + ACCESS_TTL_MS);
	s.tokenInsert.run(sha256(refresh), grant.id, 'refresh', nowMs + REFRESH_TTL_MS);
	return {
		access_token: access,
		token_type: 'Bearer',
		expires_in: Math.floor(ACCESS_TTL_MS / 1000),
		refresh_token: refresh,
		scope: grant.scope.join(' ')
	};
}

/** `verifier` hashes to the challenge the request was made with (PKCE, S256). */
function pkceMatches(verifier: string, challenge: string): boolean {
	if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
	const made = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
	const kept = Buffer.from(challenge);
	return made.length === kept.length && timingSafeEqual(made, kept);
}

/** Trade the one-time code for tokens. The code is spent whether or not the rest checks out. */
export function exchangeCode(
	input: { code: string; clientId: string; redirectUri: string | null; codeVerifier: string },
	nowMs = Date.now()
): TokenResponse {
	const s = stmts();
	const hash = sha256(input.code);
	const row = s.codeGet.get(hash) as
		| { user_id: string; client_id: string; redirect_uri: string; code_challenge: string; account_ids: string; scope: string; time_zone: string; expires_at: number }
		| undefined;
	// Spent before anything is checked, and outside the transaction below, so
	// a failed check can't bring it back for a second guess.
	if (row) s.codeDelete.run(hash);
	const client = row ? getClient(row.client_id) : null;
	if (!row || !client || row.expires_at <= nowMs || row.client_id !== input.clientId) {
		throw new OAuthFailure('invalid_grant', 'The code is not valid, or was used already');
	}
	if (input.redirectUri !== null && validRedirectUri(input.redirectUri) !== row.redirect_uri) {
		throw new OAuthFailure('invalid_grant', 'redirect_uri is not the one the code was sent to');
	}
	if (!pkceMatches(input.codeVerifier, row.code_challenge)) {
		throw new OAuthFailure('invalid_grant', 'code_verifier does not match');
	}
	return getDb().transaction(() => {
		// Connecting the same app again replaces what it had, so the list in
		// Settings shows one row per app and the old tokens stop working.
		s.grantDeleteSameApp.run(row.user_id, row.client_id);
		const id = randomUUID();
		s.grantInsert.run({
			id,
			userId: row.user_id,
			clientId: row.client_id,
			clientName: client.name,
			accountIds: row.account_ids,
			scope: row.scope,
			timeZone: row.time_zone
		});
		return issueTokens(toGrant(s.grantGet.get(id) as GrantRow), nowMs);
	})();
}

/** Trade a refresh token for the next pair. Each is used once; an old one used again ends the grant. */
export function refreshTokens(input: { refreshToken: string; clientId: string }, nowMs = Date.now()): TokenResponse {
	const s = stmts();
	const hash = sha256(input.refreshToken);
	const refused = new OAuthFailure('invalid_grant', 'The refresh token is not valid; connect again');
	const outcome = getDb().transaction((): TokenResponse | null => {
		const token = s.tokenGet.get(hash) as { grant_id: string; kind: string; expires_at: number; replaced_at: number | null } | undefined;
		if (!token || token.kind !== 'refresh' || token.expires_at <= nowMs) return null;
		const row = s.grantGet.get(token.grant_id) as GrantRow | undefined;
		if (!row || row.client_id !== input.clientId) return null;
		if (token.replaced_at !== null && nowMs - token.replaced_at > REFRESH_GRACE_MS) {
			s.grantDelete.run(row.id);
			return null;
		}
		s.tokenReplace.run(nowMs, hash);
		return issueTokens(toGrant(row), nowMs);
	})();
	if (!outcome) throw refused;
	return outcome;
}

/** The grant an access token stands for, or null. Marks the grant as used. */
export function grantForAccessToken(token: string, nowMs = Date.now()): Grant | null {
	const s = stmts();
	const found = s.tokenGet.get(sha256(token)) as { grant_id: string; kind: string; expires_at: number } | undefined;
	if (!found || found.kind !== 'access' || found.expires_at <= nowMs) return null;
	const row = s.grantGet.get(found.grant_id) as GrantRow | undefined;
	if (!row) return null;
	s.grantTouch.run(row.id);
	return toGrant(row);
}

/** RFC 7009: end the grant a token (either kind) belongs to. Says nothing about whether it existed. */
export function revokeToken(token: string): void {
	const s = stmts();
	const found = s.tokenGet.get(sha256(token)) as { grant_id: string } | undefined;
	if (found) s.grantDelete.run(found.grant_id);
}

// --- what Settings shows -----------------------------------------------------------

export function listGrants(userId: string): Grant[] {
	return (stmts().grantList.all(userId) as GrantRow[]).map(toGrant);
}

/** Disconnect an app: its tokens go with the row. False when it wasn't yours. */
export function revokeGrant(userId: string, grantId: string): boolean {
	return stmts().grantDeleteForUser.run(grantId, userId).changes === 1;
}

// --- discovery ---------------------------------------------------------------------

/** The MCP endpoint's address: what tokens are for. */
export const resourceUrl = (origin: string) => `${origin}/mcp`;

/** RFC 9728: where the MCP endpoint says who signs apps in. */
export function protectedResourceMetadata(origin: string) {
	return {
		resource: resourceUrl(origin),
		authorization_servers: [origin],
		scopes_supported: [...SCOPES],
		bearer_methods_supported: ['header'],
		resource_name: 'Zajel Mail'
	};
}

/** RFC 8414: the sign-in endpoints. */
export function authorizationServerMetadata(origin: string) {
	return {
		issuer: origin,
		authorization_endpoint: `${origin}/oauth/authorize`,
		token_endpoint: `${origin}/oauth/token`,
		registration_endpoint: `${origin}/oauth/register`,
		revocation_endpoint: `${origin}/oauth/revoke`,
		scopes_supported: [...SCOPES],
		response_types_supported: ['code'],
		response_modes_supported: ['query'],
		grant_types_supported: ['authorization_code', 'refresh_token'],
		token_endpoint_auth_methods_supported: ['none'],
		revocation_endpoint_auth_methods_supported: ['none'],
		code_challenge_methods_supported: ['S256'],
		authorization_response_iss_parameter_supported: true
	};
}

/** Whether a request's `resource` names this server's MCP endpoint (or was left out). */
export function resourceAllowed(resource: string | null, origin: string): boolean {
	if (!resource) return true;
	try {
		const url = new URL(resource);
		return url.origin === origin && (url.pathname === '/mcp' || url.pathname === '/' || url.pathname === '/mcp/');
	} catch {
		return false;
	}
}
