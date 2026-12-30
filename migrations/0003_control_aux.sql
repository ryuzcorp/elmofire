-- elmofire control-plane persistence round three: project invitations.
-- Every other ControlAux scope reuses a 0001 table whose shape already fits
-- its in-memory record (email_destinations, email_domains, usage_rollups,
-- project_flags for db_urls/aliases, runtime_logs, request_logs); only
-- invitations need their own table because project_invitations demands a
-- webhook token hash and inviter row the in-memory registry never carries.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS control_invitations (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    role TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_control_invitations_project ON control_invitations(project_id);
