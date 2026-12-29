# PAIR 0.4 RC1 Windows shared document component (internal candidate)

The component supplies one interpreter to the unmodified KC 1.4.6 distribution
and to PAIR document Skills and tools. No second Python, runtime pip,
resident parser, profile migration, policy/MOTW/ACL change, sign-in or
system-Python lookup. It does not launch PAIR or switch on the Windows KB
storage gate. Successful component tests are **not** a Windows one-click
delivery, real business data test, corporate approval or Release.

## Exact inputs and layout

- The base for these source changes is the canonical PAIR RC1 Mac
  `1ff39878d6f099e27b08ac8a247c8f6c6365c7ef`. The W0 qualification sources
  from `24d51af771677f1f431e4a97a9a2c6969cec8391` are unchanged.
- W0 authenticated the official CPython 3.14.11 x64 embeddable archive, the
  three Python Software Foundation-signed PE members, ten exact wheels and
  notices. Its stage had 927 physical files / 55,757,070 bytes. See the
  [input lock and historical W0 scope](../windows-document-runtime/README.md).
  The Windows wheel set uses pypdf 7.2.0; it does not change Mac 3.13.2 / pypdf
  6.21.4. Pillow 13.0.0 remains **internal test only** under the recorded
  formal release hold.
- Use the W0 stage builder then `node apps/pair-web/windows-document-runtime.mjs
  stage <W0-root> <W0-stage.json> <new-component-directory>`. Target in a
  product tree is `native/document-processing`; existing targets are refused.
  The builder compares the independently pinned full source and output rosters,
  not just the archive filename, local trust flags, or ten version strings.
- Stock DSH 0.4's `resolvePrimaryRuntime` requires
  `dependencies/python/python.exe` and `dependencies/python/Lib/site-packages`.
  Move the wheel subtree there, put its one recorded sibling script under
  `Lib/scripts` so its installed RECORD still resolves, keep every licensing
  file, and change only the one relative line in the isolated `python314._pth`.
  The original executable and DLL bytes are unchanged. Result: 927 payload
  members, 55,757,074 bytes; two PAIR JSON metadata files. No aliases.
- The portable outer manifest must include every regular member. Full
  install/repair verification checks the physical closure. Small explicit-use
  resolver checks do not replace it. See
  `verifyWindowsDocumentComponent` for a full stage verification. On Windows,
  KC's original Git ownership/modes are proven by the immutable 165-file
  source lock and exact Git tree; actual stage bytes are verified independently.
  Windows files are not claimed to have POSIX executable bits.
- For internal CI the exact prior native core archive (run 52095575255, artifact
  17970928889, inner SHA-256
  `8f50a3ebf1d8a11ce64b0842c25769245533c95ec063181cf78e10ea5dd83dd9`)
  provides the actual compiled stock resolver. No core runtime is republished.
  It is a short-lived fixture. If expired, qualify the replacement exact native
  archive and update the explicit digest; do not substitute whatever is latest.
- Windows CI directly checks Authenticode after relocation, exercises the
  original staged KC on synthetic PDF, DOCX, PPTX, XLSX, Markdown and TXT,
  runs the bundled PDF Skill's documented library API and the actual
  Node-to-Python document processing adapter. The ordinary Agent/browser/KB
  user journey, storage/transaction behavior, one-click installer, and company
  device still require their own integrated evidence.
