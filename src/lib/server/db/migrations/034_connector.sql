-- The connector: this mailbox as a remote MCP server, for an assistant such
-- as Claude to use from outside the app. An app is let in by OAuth: it
-- registers itself, you approve it on a page here, and it then holds tokens
-- for the accounts and the reach you chose. Nothing below stores a token or
-- a code itself, only its SHA-256.

-- Off until switched on in Settings → Connectors. While off, every endpoint
-- below answers as if it weren't there.
CREATE TABLE IF NOT EXISTS connector_settings (
  user_id    TEXT PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
  enabled    INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Apps that registered themselves (RFC 7591). Anyone can, so a row gives no
-- access: it is a name and where the app may be sent back to. One that was
-- never approved is dropped after a day.
CREATE TABLE IF NOT EXISTS oauth_clients (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  redirect_uris TEXT NOT NULL,              -- JSON array
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- A request to connect, between the app sending you here and your answer.
CREATE TABLE IF NOT EXISTS oauth_requests (
  id             TEXT PRIMARY KEY,
  client_id      TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  redirect_uri   TEXT NOT NULL,
  state          TEXT,
  code_challenge TEXT NOT NULL,
  scope          TEXT NOT NULL,
  expires_at     INTEGER NOT NULL            -- epoch ms
);

-- Your yes, as the one-time code the app exchanges for tokens.
CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash      TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  client_id      TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  redirect_uri   TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  account_ids    TEXT NOT NULL,              -- JSON array of mail_accounts.id
  scope          TEXT NOT NULL,
  time_zone      TEXT NOT NULL,
  expires_at     INTEGER NOT NULL
);

-- A connected app: which accounts it may use and whether it may change
-- anything. Removing the row (Settings → Connectors) ends its access at once.
CREATE TABLE IF NOT EXISTS oauth_grants (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  client_id    TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  client_name  TEXT NOT NULL,
  account_ids  TEXT NOT NULL,
  scope        TEXT NOT NULL,
  time_zone    TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_oauth_grants_user ON oauth_grants(user_id);

-- A grant's tokens. A refresh token is used once: `replaced_at` is when it
-- was traded for the next one, and using it again later ends the grant.
CREATE TABLE IF NOT EXISTS oauth_tokens (
  token_hash  TEXT PRIMARY KEY,
  grant_id    TEXT NOT NULL REFERENCES oauth_grants(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('access', 'refresh')),
  expires_at  INTEGER NOT NULL,
  replaced_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_oauth_tokens_grant ON oauth_tokens(grant_id);
