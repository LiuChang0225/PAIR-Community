# Engineering marketplace · historical 0.3.0-alpha.1 browser recipe

> This alpha.1 client-only recipe is retained for comparison and targeted work, not the current RC.4 application check. The canonical package path was moved during repository cleanup; this historical recipe was not rebuilt on its original carrier in that cleanup. For exact historical reproduction, use the pre-cleanup Git snapshot (archived development record, not distributed here) in a fresh worktree. For present PAIR use the [normal Web source launcher](../../../docs/pair-web/from-source.md).

This is an isolated **browser-client** candidate for the existing
`@deepseek-ai/dsh-pair-skill-center`. It consumes the source already available in
`integration/paired-native-web-030/source-dev/plugins/skill-center/src` using the current native
0.3 client preset. The older launcher and server are never used. No duplicate
directory, review score, publisher verification claim, auto-installation or
new marketplace API. The existing installation, enablement, draft and trust
checks remain the only authority.

Discovery leads with task search and the stage and readiness filters. The
original domain and V-cycle controls, plus type and source, remain combinable in
More filters. Tasks are searchable across title, identifier, owner, use cases,
tags and upstream. A declared source is not a security review. A
retained version is not the current, ready item. Source indicators expose
only a repository identifier or host; use the existing details sheet for
the declared link and version. Disabling/removing an item can remove the
card from a filtered list, but not close its detail unexpectedly.

The connector directory uses three different views of the same existing data:
My connections (existing installation records), Available to configure
(uninstalled Host templates), and Connection references (source information,
not a PAIR-confirmed connection). A card opens the existing details; only
existing native commands can install, configure, or connect.

## Rebuild only the browser client

Use a reviewed, materialized native DSH 0.3.0-alpha.1 build workspace
(`741a7ae1a55f760398cf93ae3fd9dbd97cb07e90`), including its generated client
declarations, plus the prepared PAIR engineering-skill dependencies. No
dependency install, download, credentials or source edits in the donor.
Use Node 24.22.3 on PATH. Output paths must not exist. From the repository root:

```sh
export PAIR_DSH_SRC=/absolute/path/to/pinned-030-build-workspace
export PAIR_SKILL_DEPS=/absolute/path/to/prepared/packages/pair/skill-center/node_modules
market=integration/paired-native-web-030/marketplace
sh "$market/build-client.sh" /absolute/path/to/new-build
```

The builder checks key inputs, type-checks the client entry using a single
copy of the 0.3 client declarations (including Cordis slot augmentations) and
uses the upstream tsdown client preset. It outputs `client.js` without a
dangling source-map trailer. The preset uses absolute filenames to scope CSS
Modules. Different checkout paths may yield different scope hashes. Do not
patch a previous digest into a new build. Pin the exact final output after
choosing its staging directory, with a fresh assembly review.

## Optional live acceptance · macOS only

Provide an approved **ordinary** native Mac assembly and Playwright 1.61.1
with preinstalled Chromium. Run on the same APFS volume as the assembly.
The verifier clones its input to a **new** directory, checks the launcher,
server, catalog and overlays, replaces only the cloned browser bundle, and
uses a fresh HOME, DSH_HOME, workspace, temporary directory and localhost
port. It never connects to an existing user session. Browser requests other
than local app traffic are blocked.

```sh
export PLAYWRIGHT_DIR=/absolute/path/to/node_modules/playwright
sh "$market/verify-mac.sh" /absolute/path/to/PAIRNEW \
  /absolute/path/to/new-build/client.js /absolute/path/to/new-scratch
```

The test is pinned to the shipped 32-item catalog and Chinese UI. It checks
multi-term search and combined facets, verifies declared provenance without
following the link, and installs, disables and uninstalls `requirements-parsing`
via the real host in the scratch profile. It does not execute the installed
skill or call a model. It checks four additional viewport widths and records
screenshots. The scratch server is stopped at exit. Retain only the screenshots
and sanitized test result for handoff, not the private scratch profile.

## Promotion boundary

The two existing approved navigation glyphs are now emitted by the source, not
by applying the previous binary patch a second time. This candidate does not
change the frozen Windows ZIP, its checks, the Mac assembly lock, other panels
or a running installation. Promotion requires reviewing the new client as
an intentional composer input, regenerating the relevant delivery receipts
and testing the sealed target. This is not a Windows acceptance or release.
