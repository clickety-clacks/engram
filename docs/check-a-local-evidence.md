# Local Check A evidence

Validated without running or dispatching a publication workflow. No release,
tag, registry package or tap update was created.

The Linux executable was built with `cargo build --release --locked` and Rust
path remapping. The native scanner initially caught build-user paths; the
remapped build removed those. For local inventory tests the same Linux bytes
occupied all three platform slots. This tests the scanner and publication
bindings, not execution on macOS or Windows. The release matrix still builds
real native binaries for each platform.

`npm pack --pack-destination /tmp/engram-candidate` produced one tarball.
The formula generator used SHA-256 values computed from those local assets.
`node scripts/check-a.mjs /tmp/engram-candidate 0.2.10` exited 0 with no findings.
The checker inventories every packed file, including README, license, launcher,
installer and package metadata. A separate process evaluated installer dry runs
for macOS arm64, Linux x64 and Windows x64 against the candidate asset names.

| Surface | Negative mutation | Result |
| --- | --- | --- |
| Native binary | Append a synthetic internal record identifier | Exit 1: internal identifier |
| GitHub assets | Add an unexpected release asset | Exit 1: asset set mismatch |
| GitHub notes | Add a Markdown link to an absent file | Exit 1: missing link |
| npm README | Add an unknown Engram command and flag | Exit 1: unknown command/flag |
| npm installer | Change macOS download asset name | Exit 1: URL mismatch |
| Homebrew | Replace one checksum with zeroes | Exit 1: checksum mismatch |

Each negative run started from a separate copy of the passing payload. Tests
invoked only the checker and local packing tools. No publication credentials
were used.

## Current master and shipped text

The original npm README links to `docs/index-lifecycle.md`, which is not packed.
The PR rewrites that link to the public repository and describes an example
source path as an example, rather than an implied shipped file. Package flags
and help commands resolve against the built parser. The allowlist is empty.
Internal record-like literals remain only in non-shipped source/test fixtures:
`src/index/mod.rs`, `src/dispatch/task_context.rs`,
`src/tape/adapters/codex.rs`, and `tests/peer_access_protocol.rs`.
They are not present in the release binary scan or packed npm text.

## Historical manual npm workflow

On 2027-01-01, `npm view @clickety-clacks/engram@0.2.10` and the public
[version endpoint](https://registry.npmjs.org/@clickety-clacks%2fengram/0.2.10)
returned 404. The public version list was 0.2.1, 0.2.2, 0.2.11, 0.2.12,
0.2.13, 0.2.14 and 0.2.15. Version 0.2.10 never reached npm and is
superseded by 0.2.11 and later. The delivery owner directed retirement of
`.github/workflows/publish-npm-v0.2.10.yml` by deleting it: publishing 0.2.10
under npm's default `latest` tag would move customers back to an older version.
The historical tag is not extended with Check A. Reverting the retirement
commit restores the workflow. The main release workflow retains Check A on
the exact GitHub, npm and Homebrew payloads.

## PR 51 overlap

All identity-cleanup changes proposed by PR 51 are covered by merged PR 55.
Master sometimes uses different neutral examples, and goes further by removing
private record references and making every live-sample path an environment
input. No remaining cleanup from PR 51 needs to be copied. Covered paths:

- `DESIGN.md`
- `HARNESS_LOG_INTEGRATION_FINDINGS.md`
- `adapters/CLAUDE_REVIEWERS.md`
- `adapters/reviews/claude_review_output_round2.md`
- `adapters/reviews/claude_review_prompt_round2.md`
- `adapters/reviews/claude_review_prompt_round3.md`
- `docs/experiments/t114-forced-compaction-validation.md`
- `docs/ops/multi-machine-setup.md`
- `docs/t1772-r29-fresh-runner.md`
- `scratch/adapter_review_codex_20260222_170817.md`
- `src/access/client.rs`
- `src/access/peer.rs`
- `src/access/transport.rs`
- `src/config/mod.rs`
- `src/dispatch/task_context.rs`
- `src/main.rs`
- `src/platform/windows.rs`
- `src/tape/adapters/codex.rs`
- `tests/live_adapter_samples.rs`
- `tests/peer_access_protocol.rs`

## Diverged release line

The release workflow, npm installer and formula generator are byte-identical
between master and v0.2.15. `git apply --check` of the release workflow change
against v0.2.15 succeeds. The full patch does not apply unchanged: that line
lacks the historical manual npm workflow and the README lifecycle paragraph.
The new checker and formula/asset bindings are version-parameterized and do
not reconcile branches. A tag on a line without this change remains ungated;
the chosen release line must first receive the applicable change. No branch
or version reconciliation was attempted.

## Passing local payload digests

| File | SHA-256 |
| --- | --- |
| `engram-aarch64-apple-darwin` | `8162db467dff1a6e12c6bffca8020fbccab9dbaf49f61e68915be99f2279badc` |
| `engram-x86_64-unknown-linux-gnu` | `8162db467dff1a6e12c6bffca8020fbccab9dbaf49f61e68915be99f2279badc` |
| `engram-x86_64-pc-windows-msvc.exe` | `8162db467dff1a6e12c6bffca8020fbccab9dbaf49f61e68915be99f2279badc` |
| `clickety-clacks-engram-0.2.10.tgz` | `295c1f6548aa6d8bcbd95e63742d0ad62f1fcce01e3b4e6ef2d634d27e07adba` |
| `engram.rb` | `e546145c4c8a64d7a584749500f8a7259ffc97a92421ca3bde560133cfc12598` |

## Independent review repairs

The Check A job now explicitly grants `contents: write`, as required by
GitHub's [generate-notes API](https://docs.github.com/en/rest/releases/releases#generate-release-notes-content-for-a-release).
The permission is scoped to that job; the workflow default stays read-only.
No publication workflow was run to verify this permission change.

The identifier scan includes wake and notice-batch prefixes as well as work,
assignment, artifact, attest, decision and session prefixes. The hashed private
identity inventory covers the topology host inventory and SSH owner user
identifiers. Local probes verify the previously missing names and prefixes are
findings without putting private names into public fixtures or the allowlist.
The PR description's internal record markers were removed.

After these repairs, the original clean candidate and six isolated negative
mutations passed again. Five additional identifier probes were rejected.
A clean run including the public v0.2.15 release notes also exited 0 with no
findings; those existing notes exercise the supplied-text surface without
creating a release or invoking a publication workflow.

## Clean CI candidate diagnosis

The failing GitHub-runner candidate in run 53132400933 reported only
`None.internal` in each native asset, classified as an internal hostname. That
is a concatenated runtime/code token. The hostname classifier now distinguishes
bare PascalCase dotted identifiers from network references, while retaining
case-insensitive checks for explicit URL/SSH authorities and known identities.
`node scripts/probe-check-a.mjs /tmp/engram-candidate 0.2.10` runs the complete
checker against native assets with injected `None.internal`, `Some.internal`
and `Result.internal` (must pass), and against six real private-hostname forms,
including uppercase (must block in every native slot). Both probe cases pass.
No allowlist exception was added. The ordinary clean payload still passes.
