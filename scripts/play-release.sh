#!/usr/bin/env bash
# Build RPM and ship it to the Play internal-testing track. Usage: scripts/play-release.sh ["release notes"]
set -euo pipefail
cd "$(dirname "$0")/.."
git fetch -q origin main
if ! git merge-base --is-ancestor origin/main HEAD; then
  echo "refusing: this checkout is missing commits from origin/main; the Play build must include every fix on main" >&2; exit 1
fi
# A fresh release worktree has no node_modules, and the build bundles the companion with esbuild.
[ -d node_modules/esbuild ] || npm ci --silent
py() { secret run --env RPM_PLAY_SERVICE_ACCOUNT=rpm-play-service-account -- uv run -q --with google-api-python-client --with google-auth python scripts/play_publish.py "$@"; }
code=$(py --next-version)
echo "building versionCode $code"
secret run --env RPM_UPLOAD_KEYSTORE_PASSWORD=rpm-play-upload-keystore -- ./gradlew -q :app:bundleRelease -PrpmVersionCode="$code"
py app/build/outputs/bundle/release/app-release.aab "${1:-$(git log -1 --format=%s)}"
