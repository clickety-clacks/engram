#!/usr/bin/env bash
# Exercise runner discovery in a disposable checkout without allocating a VM.
set -euxo pipefail
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
git clone --quiet --local . "$scratch/source"
cd "$scratch/source"
revision=$(git rev-parse HEAD)

mkdir "$scratch/bin"
cat > "$scratch/bin/org-e2e" <<'PY'
#!/usr/bin/env python3
import sys
from pathlib import Path

command, project = sys.argv[1:]
assert command == "init"
scaffold = Path(project) / "org-e2e"
(scaffold / "inputs").mkdir(parents=True)
(scaffold / "runner-used").write_text(__file__ + "\n")
PY
chmod +x "$scratch/bin/org-e2e"
cp "$scratch/bin/org-e2e" "$scratch/override"
export PATH="$scratch/bin:$PATH"

check_stage() {
  local folder=$1/org-e2e component=$2 runner=$3
  grep -Fxq "$runner" "$folder/runner-used"
  grep -Fxq "$component" "$folder/inputs/component"
  grep -Fxq "$revision" "$folder/inputs/revision"
  cmp e2e/guest.sh "$folder/journey.sh"
  tar -xzOf "$folder/inputs/source.tgz" e2e/setup | cmp e2e/setup -
}

ORG_E2E_RUNNER="$scratch/override" ./e2e/setup "$scratch/combined"
check_stage "$scratch/combined" all "$scratch/override"

unset ORG_E2E_RUNNER
./e2e/setup
check_stage . cli "$scratch/bin/org-e2e"
check_stage npm npm "$scratch/bin/org-e2e"
check_stage tools/t1772 proof "$scratch/bin/org-e2e"
