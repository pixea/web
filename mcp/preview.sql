-- Legacy preview schema for migration tests. New databases use migrations 0021 and 0022.
CREATE TABLE IF NOT EXISTS mcpGrant (
 id TEXT PRIMARY KEY, server TEXT NOT NULL, origin TEXT NOT NULL, client TEXT NOT NULL,
 callback TEXT NOT NULL, challenge TEXT NOT NULL, principal TEXT NOT NULL, identity TEXT NOT NULL,
 created INTEGER NOT NULL, expires INTEGER NOT NULL, code TEXT UNIQUE, access TEXT UNIQUE,
 until INTEGER, refresh TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS mcpGrant_owner ON mcpGrant(principal);
CREATE INDEX IF NOT EXISTS mcpGrant_expiry ON mcpGrant(expires);
CREATE TABLE IF NOT EXISTS mcpReview (
 id TEXT PRIMARY KEY, grantId TEXT NOT NULL REFERENCES mcpGrant(id) ON DELETE CASCADE,
 tool TEXT NOT NULL, payload TEXT, expires INTEGER NOT NULL, state TEXT NOT NULL, result TEXT
);
CREATE INDEX IF NOT EXISTS mcpReview_owner ON mcpReview(grantId);
CREATE INDEX IF NOT EXISTS mcpReview_expiry ON mcpReview(expires);

-- Private draft transfers. Revoking a connection removes its data.
CREATE TABLE IF NOT EXISTS mcpDraft (
 grantId TEXT NOT NULL REFERENCES mcpGrant(id) ON DELETE CASCADE,
 topic TEXT NOT NULL, payload TEXT NOT NULL, expires INTEGER NOT NULL,
 PRIMARY KEY (grantId,topic)
);
CREATE INDEX IF NOT EXISTS mcpDraft_expiry ON mcpDraft(expires);
