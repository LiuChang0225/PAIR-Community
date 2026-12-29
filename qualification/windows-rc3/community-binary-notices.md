# PAIR Community candidate — licenses and corresponding source

Product source: https://github.com/LiuChang0225/PAIR-Community/tree/@PAIR_SOURCE_REVISION@

This package is an isolated Windows fresh-install **candidate**. It is not an enterprise-approved signed installer, a private PAIR upgrade, or a grant that every component may be publicly redistributed. PAIR-authored files are MIT (PAIR-LICENSE.txt); other components retain their own licenses and notices. Do not replace those with the PAIR license.

## Original sources

- DSH/Cordis: https://github.com/deepseek-ai/deepseek-harness/tree/a27af8b2726eccfcbdbffc1c79b5100248bb81bc (DSH-LICENSE.txt, DSH-THIRD-PARTY.md; original frozen source in the Community source repository). PAIR modifications are separate.
- Pi: https://github.com/earendil-works/pi/tree/145f6b3a1f9239e82e587ad60a17290227ae1b55 (PI-LICENSE.txt; Factory provenance retained in the runtime integration).
- Knowledge Compiler v1.4.7: https://github.com/GoogleCloudPlatform/knowledge-compiler/tree/d79386923d6ada7de9c1deb3a5ae93e5a688bd59 (Apache-2.0; KC-LICENSE.txt, KC-NOTICE.txt; the independent KB Lite archive also carries its original source).
- Windows Node.js: https://nodejs.org/dist/v24.22.3/ — retain NODE-LICENSE.txt and NODE-PROVENANCE.json.
- Windows CPython and parser components: exact release-info/runtime-sbom.json entries, native/document-processing/licenses and original library notice files; immutable input lock in source qualification/windows-document-runtime/inputs.lock.json.

## OfficeKit / MPL-covered corresponding source

The verified upstream Windows package pair is @deepseek-ai/libreoffice-kit 0.2.5 and @deepseek-ai/libreoffice-kit-win32-x64 0.2.4.

- Matching wrapper source https://github.com/deepseek-ai/dsh-libreoffice-kit/tree/103dba4b8ac104f1fed096b6adc534057419f56a
- Exact platform archive source and identity https://github.com/deepseek-ai/dsh-libreoffice-kit/blob/103dba4b8ac104f1fed096b6adc534057419f56a/retained-engines.json
- Matching LibreOffice Core 26.8.0.3 source https://github.com/LibreOffice/core/tree/bce0998afefdbc355585ca324285661a2170ba77
- MPL 2.0 terms https://www.mozilla.org/en-US/MPL/2.0/

The installed runtime's upstream package graph contains the complete selected platform package, including the exact sources/ recipes, modifications and patches, prebuilds.json, licenses/, program/license.txt, program/NOTICE, and wrapper LICENSE/NOTICE. The Community build gate checks all wrapper and Windows engine member bytes against community-office-upstream-roster.json, whose exact registry archives, hashes and public source identities are recorded. Recipients may obtain the matching covered source from the pinned URLs and preserve the source recipes and modifications included alongside the engine. The other bundled libraries retain their individual terms. A wrapper-level MPL label does not resolve every bundled component's separate license.

## Provider archive supplemental source evidence

The exact canonical Provider archive includes Pi 1.12.0's three original MIT notices under their package-local PAIR-UPSTREAM-LICENSE.txt files. Its source-provenance follow-up (community-provider-notice-evidence.json) records the exact independently inspected registry archives with missing conventional notices and matching upstream source where established. The shipped data-uri-to-buffer 4.0.1 README includes its exact MIT text; standardwebhooks 1.4.1's verified original library MIT text is supplied in provider-notices/standardwebhooks-MIT.txt for this full runtime. Standalone plugin distribution must preserve that supplemental notice as well. For the same locked Provider archive, the official AWS root Apache-2.0 text (three exact package-version and README source matches; no npm commit attestation), publisher-confirmed missing MIT notice for proxy-agent-negotiate 1.1.0 (published fix 1.1.1, all four distribution files unchanged), and original fast-sha256 1.3.0 Unlicense are supplied as additional aggregate notice files. No dependency is upgraded and no archive bytes are changed. The audit retains package-local missing-notice and special-terms flags: standalone Provider packaging and legal review remain separate. Other unresolved entries and special terms remain subject to independent review.

## Evidence and remaining review

runtime-sbom.json is the runtime software inventory. community-binary-notice-audit.json verifies actual sealed seed archives against their member rosters, lists package-local declarations and notice locations for runtime npm package roots and independently records auxiliary JavaScript module manifests with parent package notice identity, and records unresolved metadata. It does not assert the final download has been independently reviewed, every native/static/inline dependency or asset licensed, or redistribution authorized. A separate exact-download, byte provenance, privacy, full license and release review remains mandatory. The source repository and original dependency sources retain further notices.
