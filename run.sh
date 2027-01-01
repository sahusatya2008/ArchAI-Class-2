#!/usr/bin/env bash
# ArchAI Studio — start the whole local system with Node (no Docker).
# Usage: ./run.sh
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "ArchAI: Node.js is required. Install Node 18+ and run ./run.sh again." >&2
  exit 1
fi

exec node "$DIR/scripts/run.mjs" "$@"
