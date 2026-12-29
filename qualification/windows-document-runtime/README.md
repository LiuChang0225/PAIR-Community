# Windows W0: native document-runtime input qualification

**Qualification only, not a PAIR feature or release.** This isolated test
lane starts from the verified Windows Web core-only revision
`b97466c0ad6e02ddd3cbfbee7678c552393140d9`. It must not mount KB Lite,
change the production profile, enable Windows native storage, create a
user vault, bypass endpoint policy, or install anything into the user's
system Python. The Windows deny remains intact. W1 storage, W2 transaction
parity, W3 complete native lifecycle, corporate device and actual end-user
release gates are separate.

## Why the proposed Windows base is 3.14.11

The approved Mac donor remains 3.13.2. The latest security fix on the 3.13
branch, [3.13.18](https://www.python.org/downloads/release/python-31318/),
does not publish binaries. 3.13.17 is the last official Windows embedded
archive in that series and predates this security release. Do not newly ship
it or fabricate a signed donor. [CPython 3.14.11](https://www.python.org/downloads/release/python-31411/)
is the current 3.14 maintenance release (2026-12-08), with the official
normal/GIL-enabled x64 embeddable ZIP, Sigstore bundle and SPDX SBOM. It has
compatible Windows wheels for this proposed dependency set. The newer minor
version is a **Windows candidate**, not a change to the approved Mac runtime.
The native smoke gate checks actual interpreter/ABI/imports, not filename
compatibility alone.

Verified official input: `python-3.14.11-embed-amd64.zip`,
12,663,205 bytes, SHA-256
`52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964`.
The original PSF archive is unchanged. Physical archive, published hash,
SPDX record and actual offline Sigstore verification were checked before
this source proposal. Sigstore client 4.5.0 (isolated build-only official
hash-pinned [requirements](https://raw.githubusercontent.com/sigstore/sigstore-python/v4.5.1/install/requirements.txt))
verified the [published signer](https://www.python.org/downloads/metadata/sigstore/)
`hugo@python.org` / GitHub OIDC on the downloaded exact ZIP. Native Windows
Authenticode trust validation remains required on the actual runner.

## Dependency decision and security boundary

The ten parser packages are the shared Mac runtime's intended capability set,
not ten new services. All ten candidate wheels were downloaded only from
official PyPI publication URLs and their exact SHA-256 verified. Their
actual METADATA and WHEEL are locked, Windows CPython 3.14.11 default
environment markers evaluated, and actual transitive package versions
closed. Three native wheels have exact `cp314-cp314-win_amd64` ABI; seven
are platform-independent. No extras, second private Python, runtime pip,
PATH/global install, or duplicate parser service.

| Package | Prior Mac | Proposed Windows W0 |
|---|---:|---:|
| PyYAML | 6.0.3 | 6.0.3 |
| pypdf | 6.21.4 | **7.2.0** |
| python-pptx | 1.0.2 | 1.0.2 |
| python-docx | 1.2.0 | 1.2.0 |
| openpyxl | 3.1.5 | 3.1.5 |
| Pillow | 13.0.0 | 13.0.0 |
| lxml | 6.2.1 | 6.2.1 |
| XlsxWriter | 3.3.7 | 3.3.7 |
| typing_extensions | 4.16.0 | 4.16.0 |
| et-xmlfile | 2.0.0 | 2.0.0 |

The [pypdf publisher advisory GHSA-vxwm-8m4v-3m2w](https://github.com/py-pdf/pypdf/security/advisories/GHSA-vxwm-8m4v-3m2w)
reports affected versions below 7.2.0 and a fix in 7.2.0. Do not stage 6.21.4
in this new Windows candidate. The patched pure-Python wheel was verified
against [official PyPI metadata](https://pypi.org/pypi/pypdf/7.2.0/json);
no additional default dependency is required. The Mac security update is a
separate reviewed task: no current Mac binary, package lock, or KC source
is silently changed.

All eleven version-specific official PyPI JSON records (ten candidate pins
plus the prior pypdf pin) were fetched and reviewed on 2026-12-27; selected
candidate wheel digests, URLs, sizes and non-yanked status matched. Pillow
13.0.0 has a current [publisher advisory GHSA-rr9w-vmjp-9cg9](https://github.com/python-pillow/Pillow/security/advisories/GHSA-rr9w-vmjp-9cg9);
no fixed version is currently listed. **Release security review stays on
HOLD.** This authorized synthetic-only fixture uses ordinary image
creation/open/decode, does not exercise the affected operation, and must not
process real or untrusted documents. The other selected PyPI records listed
no advisories at review time. That is not proof of the absence of
vulnerabilities, including native transitive code.

`inputs.lock.json` lists exact URLs, SHA-256, size, published Windows tags,
full Requires-Dist metadata and active dependency closure. The W0 builder
checks actual archive bytes, member roster, WHEEL/METADATA/RECORD integrity,
compatible tags, and license/notice files. The two older pure-wheel packages,
openpyxl and et-xmlfile, omit their standalone licence files; their exact
official source-distribution license and authors files are retained without
installing or executing the sdists. XlsxWriter's original optional
`vba_extract.py` script is retained under `scripts/`, not discarded or
added to PATH; the corresponding installed RECORD entry alone is adjusted for
that relocation. All ordinary package files are copied byte-for-byte.

## Scope of the embedded layout

The builder stages the original CPython embeddable contents, with one
owned console entry `python.exe` and its original DLLs. The unused Windows
GUI entry `pythonw.exe` is retained in the original verified download but
not copied into this test runtime. It is not a second Python distribution.
Only `python314._pth` is intentionally configured for the W0 layout:
`python314.zip`, `.`, `site-packages`. No `import site` line, ambient
registry site-packages, pip or Python PATH modification. The original archive
hash covers the unmodified PSF file; the stage receipt separately hashes every
physical staged byte including the configured file. The project preserves
the original signature evidence and does not sign, modify or mislabel the
publisher's executable. A modified path text file is not claimed to be
part of the original signed archive.

Static inspection of the downloaded x64 PE files with the native build
host's LLVM objdump found 49 originals and 37 distinct direct DLL imports,
including the embedded library DLLs and ordinary Windows system APIs.
The import names/provenance are retained in the input lock. Static checks
are **not native loader acceptance**. The runner requires valid PSF
Authenticode signatures for the exact Python launcher and CPython DLLs,
actual native imports and owned paths for the core library DLLs. It does
not assert company endpoint-policy acceptance or third-party wheel signer
approval. No security exception is requested.

## Local and native gates

1. `python -B -m unittest discover -s qualification/windows-document-runtime -p 'test_*.py'`
   rejects contaminated dependency sets, wrong wheel bytes/RECORD and unsafe
   archive names.
2. The dedicated GitHub-hosted Windows workflow verifies the unchanged
   Windows native KB Lite refusal, exact official releases, signature bundle
   through a **separate build-only verifier**, physical stage and valid PSF
   Authenticode. It executes only the explicit embedded `python.exe`
   with isolated import paths and exact ten distribution versions; it
   checks the native parser binaries and actual loaded packaged core DLLs.
3. The single owned interpreter uses original authored synthetic fixture
   generation, PAIR's unchanged optional processor functions, and KC
   v1.4.6's unchanged original local extractor. It exercises actual PDF
   selected-page text, blank-page unavailable status, DOCX order/table
   content, PPTX slide notes and original embedded image SHA, XLSX formula
   expression and both sparse/other-sheet data. KC stock local CLI extracts
   the equivalent PDF/Word/PPTX/XLSX and unchanged Markdown/TXT without
   rewriting its default nonempty-row cap. Native smoke forbids network and
   external tool subprocess fallback. It verifies all 165 original KC
   files and source SHA before and after; it does **not** invoke the
   PAIR KC native plugin or bypass its product admission.
4. Test receipts alone are retained on the private qualification workflow.
   They do not contain a new installer or release artifact. Passing W0 says
   that a proposed dependency set can run on the hosted Windows runner.
   It does not qualify native KB storage, lifecycle, agent/Creator, native
   Office interaction, enterprise endpoint controls, credential use, cloud
   inference, or shipping a PAIR product.

Static exact-input staging and the source-only tests have passed on Mac.
A separately scoped Mac synthetic logic replay used 7.2.0 directly from its
verified platform-independent wheel, plus the unchanged old Mac donor
dependencies, and passed the parser/KC fixture logic. This is not Windows
execution or a replacement Mac qualification. The actual 3.14 Windows
isolated runner test is still pending independent code/supply-chain review
and authorization to push the dedicated test branch.
