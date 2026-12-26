#!/usr/bin/env bash
# Run inside an isolated Linux worker from the root of the staged source.
set -euo pipefail
revision=${1:?expected tested source revision}
echo "Engram E2E revision=$revision"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
export CARGO_TARGET_DIR="$scratch/target"
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
set -x
cargo build --locked --workspace --bins
cargo test --locked -p engram --test user_journeys --test openclaw_nested_tool_result --test openclaw_plain_string_user --test t1772_adapter_contract
# An exact libtest filter also succeeds on zero matches. Check the named result.
case_test() {
  local target=$1 name=$2
  cargo test --locked -p engram --test "$target" -- "$name" --exact | tee "$scratch/case.log"
  grep -Fqx "test $name ... ok" "$scratch/case.log"
}
case_test ingest_e2e fingerprint_rebuild_is_independent_of_filesystem_enumeration_order
case_test peer_access_protocol grep_with_one_selected_peer_merges_local_and_remote_results
case_test peer_access_protocol grep_unavailable_peer_is_partial_and_require_complete_fails
cargo test --locked -p engram-t1772-tools --test proof_contract
"$CARGO_TARGET_DIR/debug/t1772_p0_controller" --help >/dev/null
"$CARGO_TARGET_DIR/debug/t1772_p0_runner" --help >/dev/null

package=$(npm pack --ignore-scripts --silent --pack-destination "$scratch")
tar -xzf "$scratch/$package" -C "$scratch"
node "$scratch/package/npm/scripts/install.js" --dry-run
cp "$CARGO_TARGET_DIR/debug/engram" "$scratch/package/npm/bin/engram"
python3 e2e/storage.py "$scratch"
echo "Engram E2E passed revision=$revision"
