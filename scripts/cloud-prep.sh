#!/usr/bin/env bash
# Run by `cloud-prep` in a Claude cloud session: the Convex scripts rerun themselves on Node 24 through mise.
set -euo pipefail
command -v mise >/dev/null || { npm i -g --silent @jdxcode/mise-linux-x64; ln -sf "$(npm prefix -g)/bin/mise" /usr/local/bin/mise; }
mise install node@24.22.0
