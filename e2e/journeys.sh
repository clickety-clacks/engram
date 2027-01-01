#!/usr/bin/env bash
# Run inside an isolated Linux worker from the root of the staged source.
set -euo pipefail
revision=${1:?expected tested source revision}
component=${2:-all}
echo "Engram E2E revision=$revision component=$component"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
export CARGO_TARGET_DIR="$scratch/target"
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
set -x
# An exact libtest filter also succeeds on zero matches. Check the named result.
case_test() {
  local target=$1 name=$2
  cargo test --locked -p engram --test "$target" -- "$name" --exact | tee "$scratch/case.log"
  grep -Fqx "test $name ... ok" "$scratch/case.log"
}
cli() {
  cargo test --locked -p engram --test user_journeys --test openclaw_nested_tool_result --test openclaw_plain_string_user --test t1772_adapter_contract
  case_test ingest_e2e fingerprint_rebuild_is_independent_of_filesystem_enumeration_order
  case_test peer_access_protocol grep_with_one_selected_peer_merges_local_and_remote_results
  case_test peer_access_protocol grep_unavailable_peer_is_partial_and_require_complete_fails
}

proof() {
  cargo build --locked -p engram-t1772-tools --bins
  cargo test --locked -p engram-t1772-tools --test proof_contract
  "$CARGO_TARGET_DIR/debug/t1772_p0_controller" --help >/dev/null
  "$CARGO_TARGET_DIR/debug/t1772_p0_runner" --help >/dev/null
}

npm_package() {
  cargo build --locked -p engram --bin engram
  package=$(npm pack --ignore-scripts --silent --pack-destination "$scratch")
  npm install --prefix "$scratch/consumer" --offline --ignore-scripts --no-audit --no-fund "$scratch/$package"
  local installed="$scratch/consumer/node_modules/@clickety-clacks/engram"
  node "$installed/npm/scripts/install.js" --dry-run
  cp "$CARGO_TARGET_DIR/debug/engram" "$installed/npm/bin/engram"
  python3 e2e/storage.py "$scratch"
}

# Maintainer release path up to, never including, publication: build the
# release binary, pack npm once, write the formula, then run Check A on those
# exact bytes. It must pass clean and block on injected shipped-text findings.
release_check_a() {
  # Build as release.yml does. Its target directory sits inside the workspace,
  # so this journey's separate target directory gets the same remap.
  local workspace=${GITHUB_WORKSPACE:-$PWD}
  RUSTFLAGS="--remap-path-prefix=$HOME=/build --remap-path-prefix=$workspace=. --remap-path-prefix=$CARGO_TARGET_DIR=./target" \
    cargo build --locked --release -p engram --bin engram
  local version payload linux
  version=$(node -p 'require("./package.json").version')
  payload="$scratch/release"
  mkdir -p "$payload"
  linux="$CARGO_TARGET_DIR/release/engram"
  # Only the release matrix builds real darwin and windows assets; the Linux
  # binary fills those slots to exercise inventory and checksum handling.
  for asset in engram-aarch64-apple-darwin engram-x86_64-unknown-linux-gnu engram-x86_64-pc-windows-msvc.exe; do
    cp "$linux" "$payload/$asset"
  done
  npm pack --silent --pack-destination "$payload"
  MAC_SHA=$(sha256sum "$payload/engram-aarch64-apple-darwin" | awk '{print $1}') \
  LINUX_SHA=$(sha256sum "$payload/engram-x86_64-unknown-linux-gnu" | awk '{print $1}') \
  VERSION=$version OUT="$payload/engram.rb" node .github/scripts/write-homebrew-formula.mjs

  node scripts/check-a.mjs "$payload" "$version" > "$scratch/clean.json"
  expect_check_a "$scratch/clean.json" true

  # An internal record id in the shipped npm README blocks the release.
  local tampered="$scratch/tampered-id" tarball
  cp -r "$payload" "$tampered"
  tarball=$(cd "$tampered" && ls ./*.tgz)
  mkdir "$scratch/unpacked"
  tar -xzf "$tampered/$tarball" -C "$scratch/unpacked"
  printf '\nTracked as wi_0123abcd.\n' >> "$scratch/unpacked/package/README.md"
  tar -czf "$tampered/$tarball" -C "$scratch/unpacked" package
  if node scripts/check-a.mjs "$tampered" "$version" > "$scratch/id.json"; then
    echo "Check A passed a package that ships an internal record id" >&2; return 1
  fi
  expect_check_a "$scratch/id.json" false "npm/README.md" "wi_0123abcd" "Internal record identifier"

  # A formula pointing at a different release's asset blocks the release.
  local mismatched="$scratch/tampered-url"
  cp -r "$payload" "$mismatched"
  sed -i "s#/download/v$version/engram-x86_64-unknown-linux-gnu#/download/v0.0.1/engram-x86_64-unknown-linux-gnu#" "$mismatched/engram.rb"
  if node scripts/check-a.mjs "$mismatched" "$version" > "$scratch/url.json"; then
    echo "Check A passed a formula with a mismatched installer URL" >&2; return 1
  fi
  expect_check_a "$scratch/url.json" false "engram.rb" "/download/v0.0.1/" "Formula URL/checksum does not match exact asset"
}

# expect_check_a RECEIPT OK [FILE QUOTE-SUBSTRING REASON]
expect_check_a() {
  node - "$@" <<'JS'
const [receiptPath, ok, file, quote, reason] = process.argv.slice(2);
const receipt = JSON.parse(require('fs').readFileSync(receiptPath, 'utf8'));
const fail = message => { console.error(message, JSON.stringify(receipt.findings, null, 2)); process.exit(1); };
if (String(receipt.ok) !== ok) fail(`Expected Check A ok=${ok}, got ${receipt.ok}`);
const names = receipt.files.map(f => f.file);
for (const want of ['engram-x86_64-unknown-linux-gnu', 'engram.rb']) if (!names.includes(want)) fail(`Receipt lacks digest for ${want}`);
if (!names.some(n => n.endsWith('.tgz'))) fail('Receipt lacks digest for the npm tarball');
if (ok === 'true' && receipt.findings.length) fail('Clean candidate produced findings');
if (reason && !receipt.findings.some(f => f.file === file && f.quote.includes(quote) && f.reason === reason && !f.allowlisted))
  fail(`Expected finding ${reason} in ${file} quoting ${quote}`);
console.log(`Check A ok=${receipt.ok} files=${names.length} references=${receipt.references.length} findings=${receipt.findings.length}`);
JS
}

case "$component" in
  cli) cli ;;
  npm) npm_package ;;
  proof) proof ;;
  release) release_check_a ;;
  all) cli; proof; npm_package; release_check_a ;;
  *) echo "Unknown component: $component" >&2; exit 2 ;;
esac
echo "Engram E2E passed revision=$revision component=$component"
