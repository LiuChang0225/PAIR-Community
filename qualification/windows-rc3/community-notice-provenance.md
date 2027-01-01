# R4 offline notice provenance pilot (not a seal or release gate)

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
PAIR_NOTICE_PROVIDER_ARCHIVE=/path/to/existing/pinned-provider.tgz python3 -B qualification/windows-rc3/community-notice-provenance.test.py
```

Outputs are local machine-readable evidence, not public CI console output.
The focused test also exercises a **synthetic** host inventory/physical
manifest/notice fixture with exact source originals: valid original and
adapted ownership, mixed and BSD notices, retained raw flags, missing and
changed notice refusals, identical name at wrong path, modified manifest,
unproven owner, substituted inventory receipt, changed raw flag, wrong
upstream, duplicate rows and changed physical manifest.

## Next real host step — still HOLD

The host binder accepts the actual **already verified** current inventory
and raw-audit bytes plus their independent expected SHA-256 pins. It
recomputes each host package metadata row from the physical manifest,
matches only exact original/adapted source path and digest, and reads any
proposed delivered notice path against its inventory digest and source
bytes. The physical member roster digest excludes nested package roots.
It binds assembly file hashes; it does not rehash every generated host
member or establish corresponding source for those bytes. A changed
inventory gets a different identity, never the previous receipt's proof.
The caller must obtain both input hashes from existing actual native
verification, not self-authorize by hashing a substituted input.

There is no real R4 Windows stage/final ZIP in this pilot. The R4-only
binder has not been wired into sealing, SBOM, admission or final byte
audit. A reviewed future exact source revision and its verified same-job
current physical host inventory (including aggregate notice files) are
required before using it as the next build's early diagnostic. The 428
preliminary raw flags, actual Windows lifecycle and final outer recursive
byte, native-component/source, retention/transport/privacy, and terms
review gates remain separate. No changes to the existing product
candidate allowlist or gate are made here.
