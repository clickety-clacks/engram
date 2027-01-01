# Engram end-to-end journeys

Every pull request and push to master runs the suite on a fresh Ubuntu 24.04 worker. The Actions log retains the exact checkout revision, commands, assertions, fixture measurements and exit status. To run the same suite in a disposable shared Linux VM, make the shared `org-e2e` tool available on `PATH`, or set `ORG_E2E_RUNNER` to its path. An explicit value takes precedence. From a checkout run

```sh
./e2e/run --wait 60
```

For a per-subproject allocation, run `./e2e/setup` after checkout or after changing revisions. This creates ignored, local scaffolds in the repository root (CLI), `npm` and `tools/t1772`. From the desired subproject run `sh org-e2e/run linux --wait 60` with the same runner environment. Each entry stages its component selection and commit from Git.

The submitter initializes a fresh scaffold for each invocation and archives the committed revision. The shared runner reserves two CPUs and 4608 MiB including VM overhead, stages the inputs and retains the guest log after teardown. The guest needs Cargo with Rust 2024 support, a C toolchain, Node and npm, Python 3 with SQLite, zstd and access to locked Cargo dependencies.

| Subproject | Entry and observable behavior |
| --- | --- |
| Rust library and CLI, including adapters, tape storage, SQLite, local and peer access | Cargo integration targets in `journeys.sh` exercise edit lineage, immutable tapes, deterministic index rebuild, six adapter families, OpenClaw existing-store repairs, and search across selected or unavailable command peers. |
| npm package | Pack and install the tarball offline in a temporary npm project, exercise its installer asset selection, stage the exact candidate binary, then use the npm-installed command for initialization, ingestion and search in a temporary home. |
| T1772 proof tools | Start both proof CLIs with `--help` and run their `proof_contract` target against synthetic evidence. The full historical Darwin proof requires its own frozen inputs and authorization. |
| Release candidate (Check A), component `release` | Build the release binary, pack npm once and write the Homebrew formula as the tag workflow does, then run `scripts/check-a.mjs` on those exact bytes. The clean candidate must pass; an internal record id added to the shipped npm README and a formula pointing at another release's asset must each block with the named finding. Nothing is tagged or published. |

The npm journey verifies a zstd tape against the SHA-256 of its decoded content, holds a SQLite writer transaction across a concurrent ingest and query, and checks the appended message and the original tape after commit. The log records fixture byte counts, ingest and query wall time and peak child RSS on Linux. The numbers describe this fixture on this worker. Release installation and publication use the tag release workflow; this suite never tags or publishes. Check A fetches the public URLs the candidate references, so the `release` journey needs outbound HTTPS.
