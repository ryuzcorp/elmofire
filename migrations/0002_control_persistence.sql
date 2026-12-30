-- elmofire control-plane persistence round two: tables backing the
-- in-memory Repository maps that 0001 left unpersisted (sealed secrets,
-- per-project seal state, blob index). Tokens, members, resources,
-- migrations, and domains already have 0001 tables.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS project_secrets (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    nonce_b64u TEXT NOT NULL,
    sealed_b64u TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (project_id, name)
);

CREATE TABLE IF NOT EXISTS project_secret_state (
    project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    key_version INTEGER NOT NULL DEFAULT 0,
    epoch INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS blob_index (
    sha256 TEXT PRIMARY KEY,
    seen_at INTEGER NOT NULL
);
