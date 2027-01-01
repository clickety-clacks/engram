# Release Check A

The tag release workflow prepares its three native assets, one npm tarball,
one Homebrew formula and generated release notes before publication. Check A
reads those exact bytes. GitHub releases, npm trusted publishing and the tap
update depend on the successful check and consume the checked artifact; they
never repack npm or regenerate the formula or notes.

The checker records SHA-256 digests, checks the release asset set, scans ASCII
and UTF-16 native text for internal identifiers, and runs Linux command and
subcommand help. It compares documented commands and flags with the binary's
Clap parser help. It extracts every npm file, checks package links and public
URLs, and evaluates the packaged installer's dry run for all three platforms.
Download URLs resolve against the candidate assets because they do not exist
on the public web yet. Formula URLs and checksums must match those assets.
Other public URLs must answer successfully; an unavailable reference blocks
the release until it resolves or its text is rewritten.

Repository documentation referenced from the npm README uses public links.
Configuration paths, user-supplied source paths and topology examples describe
files the user creates; they are not claims that those files ship in npm.
Source-build instructions refer to the public repository and its build output.

Only the project owner may add exceptions to
`packaging/customer-boundary-allowlist.json`. It ships empty. An entry requires
`file`, `quote`, `reason` and `approved_by`; the file and exact quote must match
the finding. Agents fix findings by rewriting shipped text and never add their
own exceptions. Check A has no companion reader check and adds no PR gate.

To check a local candidate without publishing, build with Rust path remapping,
copy the three candidate assets into a directory, run `npm pack
--pack-destination DIRECTORY` once, and generate `DIRECTORY/engram.rb` with
`.github/scripts/write-homebrew-formula.mjs` using `VERSION`, `MAC_SHA`,
`LINUX_SHA` and `OUT`. Put any supplied notes at `DIRECTORY/release-notes.md`.
Run `node scripts/check-a.mjs DIRECTORY VERSION` and retain its JSON receipt.
Local tests may use the Linux binary in the other platform slots to exercise
inventory and checksum handling; only the release matrix produces real native
assets for all three platforms. Do not publish a local test payload.

The obsolete `.github/workflows/publish-npm-v0.2.10.yml` manual workflow is
retired by deleting it. Version 0.2.10 never reached npm and is superseded by
0.2.11 and later. Publishing it under npm's default `latest` tag would move
customers back to an older version. Reverting the retirement commit restores
the workflow. The existing tag release workflow is the publication path.

Failed checks print their unallowlisted findings on stderr as well as writing
the JSON receipt to stdout. Native identity tokens are checked only within
printable ASCII or UTF-16LE string runs of at least eight characters, like
`strings -n 8`. Short instruction-byte fragments are not customer text. Help
and npm text are scanned in full, including short identity names. Internal
record identifiers retain their existing binary scan.

Bare PascalCase dotted identifiers such as `None.internal` are classified as
code tokens. Explicit URL/SSH authorities and inventory-known identities
remain case-insensitive network/identity references. The release E2E journey
provides regression coverage; local negative results are recorded in the
evidence document.
