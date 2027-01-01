# Notice provenance: R4 offline pilot + packaging-only integration candidate

This qualification-only source candidate keeps three independent facts:
**raw package audit**, **exact source/notice linkage**, and **terms review**.
No raw unresolved reason is removed and every terms-review state remains
`pending-independent-review`. Neither this source nor its output authorizes
distribution, installation, or a claim about a complete Windows archive.

## Read-only evidence

The pilot fixes Community source `1aaaaaf3cbf364ddff7c54125b11b087a14e2b21`,
DSH upstream `a27af8b2726eccfcbdbffc1c79b5100248bb81bc` and exact vendored
Git tree `432f09ce4b1e2da2c51a6e1c567bf2046d992018`. It reads Git objects,
not untracked checkout bytes or current upstream branches.

- The exact root workspace patterns yield 481 manifests. A DSH MIT source
  owner reference requires original repository URL **and exact workspace
  directory**, original name/version/licence and pinned source manifest.
  448 ordinary DSH rows and one mixed `dsh-fs-patch` row meet that test;
  seven DSH-designated rows lacking repository metadata remain unproven.
  Six exact native/system BSD identities use their separate original BSD
  notice, never DSH MIT. Twenty-six source owners in total remain unproven
  by this pilot. Do not interpret a package count as a count of actual
  Windows-delivered instances.
- Four adapted source manifests bind the actual before/after bytes from
  the fixed canonical native source lock without changing owner identity.
  Declared source and patch-file digest references are not a claim that
  arbitrary generated binaries were built from those inputs. Local
  source notice bytes remain separate; the complete mixed fs-patch
  original is retained alongside the DSH root reference.
- The actual existing portable Provider archive is bound to the exact
  alpha.20 cohort SHA-256, each of its 18,425 regular tar members, the
  18,424-entry payload lock and the six fixed derived output digests.
  Five root source files and the package manifest change; one preview
  member is added. Actual Pi94/Azure43 installed roots are matched to
  their exact nested lock paths, name/version/licence, lock integrity
  and per-root physical member-set digests. Registry archive integrity
  metadata is **not** a fresh original-registry-tarball verification.
  Existing classifier returns 138 components, 57 auxiliary descriptors,
  seven missing local notices and one special-expression flag. All are
  unchanged.
- Six historical publisher text references are linked only after exact
  current manifest/registry-lock and original Git notice-byte comparisons;
  one current README matches its historical digest; three exact Pi
  original notices are present in the actual Provider aggregate text.
  All three locked omitted Pi package-local notices remain omitted.
  Pi-schema's separate TypeBox local notice remains distinct. Historical
  Provider whole-archive byte identity does not match this alpha.20.
  Supplemental **full-runtime** delivery is not verified by this local
  portable archive. No individual terms decision is made.

Run from the public source repository with Python 3, using an existing
exact reviewed local archive without extraction/copy:

```sh
python3 -B qualification/windows-rc3/community_notice_provenance.py . > source-catalog.json
python3 -B qualification/windows-rc3/community_notice_provenance.py . --provider-archive /path/to/existing/pinned-provider.tgz > provider-provenance.json
PAIR_NOTICE_PROVIDER_ARCHIVE=/path/to/existing/pinned-alpha20.tgz PAIR_NOTICE_CURRENT_PROVIDER_ARCHIVE=/path/to/existing/current-pinned-provider.tgz python3 -B qualification/windows-rc3/community-notice-provenance.test.py
```

Outputs are local machine-readable evidence, not public CI console output.
The focused test also exercises a **synthetic** host inventory/physical
manifest/notice fixture with exact source originals: valid original and
adapted ownership, mixed and BSD notices, retained raw flags, missing and
changed notice refusals, identical name at wrong path, modified manifest,
unproven owner, substituted inventory receipt, changed raw flag, wrong
upstream, duplicate rows and changed physical manifest.

## Packaging-only integration candidate — still HOLD

The fixed R4 direct CLI above remains reproducible. The new canonical G
packaging path takes the **actual reviewed Community revision** and selects
the provider version and SHA from that revision's existing cohort and
packer constants, comparing the actual seed bytes and all selected members.
It refuses an unsupported source/seed derivation; an old alpha.20 proof
cannot qualify a different alpha.21 archive. No live new Windows archive
has been qualified here.

The existing seal reuses the already verified original physical assembly
manifest and raw audit (exact SHA-256). It performs the existing separately
verified Office fixture omission, and adds the existing original source
notices. Before the final manifest is written, the provenance resolver
independently derives the package/seed file-and-link projection by that
**one** exact omission, then verifies actual appended notice bytes against
source and inventory. It adds just one `release-info/community-notice-provenance.json`.
The existing notice-review digest and builder-only admission now require
this actual member digest. The projection excludes subsequent non-package
seal additions, including its own proof, so no self-referential hash or
second full runtime scan is introduced. Original assembly SHA is an
observed verified input retained independently by the candidate orchestrator
immediately after the assembler, before calling seal. The actual same-run
admission/delivery receipt and stage/final verifier must agree with this
independently observed hash, not just the proof's own field. This is not a
claim that the final ZIP reconstructs the complete original JSON bytes.

The candidate rechecks the same actual sealed stage before packing and
lifecycle; the existing fresh-receipt path consumes its exact check and
actual relocated notice member bytes. Both reuse the same package metadata
and bounded portable Provider resolver. The existing final-byte audit verifies
the independently
observed **inner ZIP** provenance member and recomputes its projected package
identity (including reversed exact omission), source linkage, raw rows,
current seed roster and notice delivery. It reuses the captured portable
Provider member bytes from the existing scan and reads only bounded
additional metadata, not another whole-runtime scan. Unknown source owners,
other seed/native components, generated member correspondence and all
terms remain explicit **HOLD**. No raw flag is cleared. Only exact new
qualification/source paths enter the existing G packaging path allowlist;
no product/runtime path exemption or prior F qualification substitution.

Focused evidence includes the actual old pinned portable Provider inside
a disposable **synthetic host/other-seed** fixture and synthetic outer/inner
ZIP. The original Office fixture is physically omitted; the exact
projection and actual inner proof pass. A substituted proof with
regenerated synthetic archive/receipt hashes, forged independent original
assembly digest, duplicate proof or wrong appended notice bytes, wrong source/seed, wrong or
second omission, unexpected removed member, copied omitted bytes, changed
raw flags, or duplicate owner rows refuses. Current product release, actual
Windows host/ZIP/signatures, old profiles, remaining source coverage and
independent terms review are still unqualified. Preserve the original
full Windows lifecycle+final-byte gate on the next reviewed source.
