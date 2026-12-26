#!/usr/bin/env bash
set -euo pipefail
cd "${ORG_E2E_WORK:?}"
mkdir source
tar -xzf "$ORG_E2E_INPUTS/source.tgz" -C source
cd source
# The disposable Linux image installs its compiler and Node via a user toolchain.
if [[ -f "$HOME/.config/tightbeam-test/env.sh" ]]; then
  source "$HOME/.config/tightbeam-test/env.sh"
fi
export PATH="$HOME/.cargo/bin:$PATH"
mkdir -p "$ORG_E2E_WORK/tmp"
export TMPDIR="$ORG_E2E_WORK/tmp"
exec bash e2e/journeys.sh "$(cat "$ORG_E2E_INPUTS/revision")" "$(cat "$ORG_E2E_INPUTS/component")"
