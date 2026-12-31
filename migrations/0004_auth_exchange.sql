-- elmofire control-plane persistence round four: single-use auth exchange
-- state (CLI/OAuth authorization codes, Email OTP challenges, enrollment
-- grants, WebAuthn ceremony challenges). These rows are written on every mint
-- and rewritten on every consume; a consume+flush deletes the row, so an
-- in-flight CLI login survives a restart between browser approval and token
-- exchange without ever resurrecting a used code. No foreign keys: codes may
-- outlive their user row and must hydrate leniently, never fail the boot.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS auth_codes (
    code_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT '',
    redirect_uri TEXT NOT NULL DEFAULT '',
    challenge TEXT NOT NULL DEFAULT '',
    method TEXT NOT NULL DEFAULT 'S256',
    kind TEXT NOT NULL DEFAULT 'oauth',
    expires_at INTEGER NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS auth_otps (
    email TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS auth_enroll_grants (
    key TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS auth_webauthn (
    challenge TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    kind TEXT NOT NULL,
    rp_id TEXT NOT NULL,
    origin TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used INTEGER NOT NULL DEFAULT 0
);
