#!/usr/bin/env bash
set -euo pipefail

# Atomic online SQLite backup using Python's sqlite3.Connection.backup() API.
# Safe to run while elmofire is serving traffic (especially with WAL enabled).

DB_PATH="${1:-/var/lib/elmo/control.sqlite}"
BACKUP_DIR="${2:-/var/lib/elmo/backups}"
KEEP="${ELMO_BACKUP_KEEP:-14}"

if [[ ! -f "$DB_PATH" ]]; then
  echo "error: database not found at $DB_PATH" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$BACKUP_DIR/control-$STAMP.sqlite"
TMP="$OUT.tmp"

python3 - "$DB_PATH" "$TMP" <<'PY'
import sqlite3, sys
src_path, dst_path = sys.argv[1], sys.argv[2]
src = sqlite3.connect(src_path, timeout=10.0)
dst = sqlite3.connect(dst_path)
try:
    with dst:
        src.backup(dst)
    # Quick integrity check on the snapshot before promoting it.
    row = dst.execute("PRAGMA quick_check").fetchone()
    if not row or row[0] != "ok":
        raise SystemExit(f"backup integrity check failed: {row}")
finally:
    dst.close()
    src.close()
PY

mv "$TMP" "$OUT"
chmod 600 "$OUT"
echo "ok: backed up $DB_PATH -> $OUT ($(wc -c < "$OUT") bytes)"

# Prune older backups, keeping the newest $KEEP files.
mapfile -t OLD < <(ls -1t "$BACKUP_DIR"/control-*.sqlite 2>/dev/null | tail -n +$((KEEP + 1)))
for f in "${OLD[@]}"; do
  rm -f "$f"
  echo "pruned: $f"
done

# Optional encrypted off-box sync.
# Set ELMO_BACKUP_REMOTE (e.g. "r2:elmofire-backups" via rclone, or "s3://bucket/prefix" via aws cli).
# Optionally set ELMO_BACKUP_AGE_RECIPIENT (age public key) to encrypt before upload.
if [[ -n "${ELMO_BACKUP_REMOTE:-}" ]]; then
  UPLOAD_FILE="$OUT"
  CLEANUP_ENC=""
  if [[ -n "${ELMO_BACKUP_AGE_RECIPIENT:-}" ]]; then
    if ! command -v age >/dev/null 2>&1; then
      echo "error: ELMO_BACKUP_AGE_RECIPIENT is set but 'age' is not installed" >&2
      exit 1
    fi
    UPLOAD_FILE="$OUT.age"
    age -r "$ELMO_BACKUP_AGE_RECIPIENT" -o "$UPLOAD_FILE" "$OUT"
    CLEANUP_ENC="$UPLOAD_FILE"
  fi
  REMOTE_NAME="$(basename "$UPLOAD_FILE")"
  if [[ "$ELMO_BACKUP_REMOTE" == s3://* ]]; then
    aws s3 cp --only-show-errors "$UPLOAD_FILE" "${ELMO_BACKUP_REMOTE%/}/$REMOTE_NAME"
  else
    rclone copyto "$UPLOAD_FILE" "${ELMO_BACKUP_REMOTE%/}/$REMOTE_NAME"
  fi
  echo "ok: synced off-box -> ${ELMO_BACKUP_REMOTE%/}/$REMOTE_NAME"
  if [[ -n "$CLEANUP_ENC" ]]; then
    rm -f "$CLEANUP_ENC"
  fi
fi
