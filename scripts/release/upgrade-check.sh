#!/usr/bin/env bash
# Release rehearsal: does the new relay take over the live relay's stored data safely?
# (docs/release.md, step "Upgrade rehearsal"). Runs entirely on this machine, touches nothing online.
#   1. checks out the live version (default: origin/main) into a temporary folder
#   2. starts the live relay there on a fresh data folder and fills it (scripts/release/upgrade-seed.ts)
#   3. starts THIS checkout's relay on the same data folder (apps/chaos-relay/test/upgrade.test.ts)
#   4. rollback: starts the live relay again on that data (scripts/release/rollback-seed.ts)
# Usage: scripts/release/upgrade-check.sh [live-ref]
set -euo pipefail
LIVE_REF="${1:-origin/main}"
ROOT="$(git rev-parse --show-toplevel)"
WORK="$(mktemp -d)"
trap 'git -C "$ROOT" worktree remove --force "$WORK/live" >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT

git -C "$ROOT" fetch -q origin "${LIVE_REF#origin/}" || true
git -C "$ROOT" worktree add -q --detach "$WORK/live" "$LIVE_REF"
echo "Live version: $LIVE_REF @ $(git -C "$WORK/live" rev-parse --short HEAD)"
(cd "$WORK/live" && npm ci --silent >/dev/null)

export UPGRADE_DIR="$WORK/data" UPGRADE_OUT="$WORK/seed.json"
mkdir -p "$UPGRADE_DIR"
cp "$ROOT/scripts/release/upgrade-seed.ts" "$WORK/live/apps/chaos-relay/test/zz-upgrade-seed.test.ts"
echo "Step 1: the live relay, filled like real players do"
(cd "$WORK/live" && UPGRADE_PORT=8798 npx vitest run --project relay apps/chaos-relay/test/zz-upgrade-seed.test.ts)

echo "Step 2: this relay on the same stored data"
(cd "$ROOT" && UPGRADE_PORT=8799 npx vitest run --project relay apps/chaos-relay/test/upgrade.test.ts)
echo "Battles the old app queued but never sent: $(node -p "JSON.stringify(require('$UPGRADE_OUT.after.json').queued)")"
echo "Step 3: rollback: the live relay again, on the data the new relay wrote"
cp "$ROOT/scripts/release/rollback-seed.ts" "$WORK/live/apps/chaos-relay/test/zz-rollback.test.ts"
(cd "$WORK/live" && UPGRADE_PORT=8798 npx vitest run --project relay apps/chaos-relay/test/zz-rollback.test.ts)
echo "What a rollback would lose: $(cat "$UPGRADE_OUT.rollback.json" | tr -d '\n ')"
echo "Upgrade rehearsal passed."
