#!/usr/bin/env bash
set -euo pipefail
: "\${DATABASE_URL:?DATABASE_URL is required}"
ROOT="$(cd "$(dirname "$0")" && pwd)"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/v10330-profile-write-containment-fixture.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/v10330-profile-write-containment-assertions.sql"
echo "V103.30 disposable PostgreSQL containment prototype completed."
