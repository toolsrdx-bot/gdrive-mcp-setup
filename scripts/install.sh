#!/usr/bin/env bash
# Guided installer for the Google Drive service-account MCP.
# Usage: ./scripts/install.sh /path/to/service-account-key.json [server-name]
set -euo pipefail

KEY_SRC="${1:-}"
SERVER_NAME="${2:-gdrive-sa}"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST_DIR="$HOME/.config/gdrive-sa"
DEST_KEY="$DEST_DIR/${SERVER_NAME}.json"

if [[ -z "$KEY_SRC" || ! -f "$KEY_SRC" ]]; then
  echo "Usage: $0 /path/to/service-account-key.json [server-name]"
  echo "  (download the JSON key from Google Cloud Console → IAM → Service Accounts → Keys)"
  exit 1
fi

echo "→ Installing key to $DEST_KEY"
mkdir -p "$DEST_DIR"
cp "$KEY_SRC" "$DEST_KEY"
chmod 600 "$DEST_KEY"

echo "→ Installing dependencies"
( cd "$REPO_DIR" && npm install --silent )

echo "→ Smoke test"
GDRIVE_SA_KEY="$DEST_KEY" node "$REPO_DIR/scripts/smoke-test.mjs"

echo
echo "→ Registering with Claude Code as '$SERVER_NAME'"
claude mcp add "$SERVER_NAME" \
  -s user \
  -e GDRIVE_SA_KEY="$DEST_KEY" \
  -- node "$REPO_DIR/src/server.mjs"

echo
echo "✓ Done. Restart Claude Code, then: claude mcp list"
echo "  Share Drive folders with the client_email printed above to grant access."
