#!/usr/bin/env bash
# Wipe fleet DB to empty schema + admin login only.
# Usage:
#   ./fleet-db/reset-clean.sh
#   BACKUP=1 ./fleet-db/reset-clean.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/fleet-api"
export CONFIRM=YES
exec npm run reset:clean
