#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mode="${1:---quick}"

case "$mode" in
  --foundation|--quick|--full) ;;
  *)
    echo "usage: scripts/verify.sh [--foundation|--quick|--full]" >&2
    exit 2
    ;;
esac

cd "$root"

echo "[1/5] Architecture boundaries, docs/RULES.md and docs/FEATURES.md (parts.json)"
node scripts/parts.mjs

echo "[2/5] Custom static lint (scripts/lint-custom.mjs)"
node scripts/lint-custom.mjs

echo "[3/5] Foundation tests (parts + custom lint)"
node --test scripts/parts.test.mjs scripts/lint-custom.test.mjs

if [[ "$mode" == "--foundation" ]]; then
  echo "Foundation verification passed (boundaries + custom lint + foundation tests)."
  exit 0
fi

echo "[4/5] Existing fast test suite (JS + rules + Convex + typecheck)"
npm run test:js
npm run check:rules
npm run test:cloud
npm run typecheck:cloud

if [[ "$mode" == "--full" ]]; then
  echo "[4b/5] Java & Android JUnit tests"
  npm run test:java
fi

echo "[5/5] Patch hygiene"
git diff --check
git diff --cached --check

echo "Verification passed ($mode)."
