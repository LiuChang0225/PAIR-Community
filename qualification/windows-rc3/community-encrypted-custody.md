# Encrypted custody of exact Windows candidate — not release approval

This opt-in maintainer workflow does not change the read-only Community
qualification or grant redistribution. It exists solely to retain the actual
same-run fresh-install ZIP and original technical, notice and final-byte audit
receipts temporarily for independent review. No private repository, company
data, user profile, credentials or raw audit matching values are inputs.
The public repository is not considered private, including its draft releases.

## Authorization and transport

- Only a manual dispatch on the exact approved `LiuChang0225/PAIR-Community`
  public main SHA by the named owner is admitted. Both actor and triggering
  actor must match. Explicit inputs are `source_sha` and
  `mode=encrypted-custody-only`. No PR/fork or scheduled/automatic run.
- The original source/compile/seal/fresh-install/signature/lifecycle/final
  byte inspection gates are retained. The same-run verifier is called again
  before packing and upload. The original release and source/terms review
  flags stay false/outstanding. Existing bounded summary only; no new raw
  review rows, paths, matching values or logs.
- The full exact original outer ZIP, independently checked notice members
  and named JSON receipts are placed in one fixed-membership ZIP.STORED
  custody container. Each member is read only from the dedicated runner
  root, hashed and checked during copy and again from the actual custody
  ZIP; no wildcard, symlink, hardlink or reparse point. The internal JSON
  manifest binds run/attempt, source, audit/outer hashes and every member.
- Official FiloSottile/age v1.4.0 native post-quantum recipient format
  (ML-KEM-768 + X25519); the official release archive and executable are
  pinned. See <https://github.com/FiloSottile/age/releases/tag/v1.4.0>.
  The sole public recipient is tracked, the dedicated identity is held on
  the maintainer's Mac outside any repo (directory 0700, file 0600). No
  identity, passphrase or custom cryptography in CI. The plaintext custody
  wrapper is removed even when encryption fails. The existing runner-local
  native result and receipt files are not uploaded.
- Single job contents:write is required for same-run encrypted transfer.
  Anonymous exact git checkout, no persisted credential, token-free staging
  and public setup actions with explicit empty tokens. Only final step maps
  the job token to GH_TOKEN. Exact ciphertext only in a uniquely named
  draft release `community-custody-<run>-<attempt>`, never published,
  no other attachments/PR/CI artifact. Bound safe ciphertext digest and size,
  source/run/attempt, original outer and audit SHA-256 in draft body and
  public bounded transport metadata. Remote draft status, exact target SHA,
  unique single asset's size and digest verified. A failure or partial
  encrypted draft is not authorization to publish or retry.
- This workflow sets an explicit ciphertext-custody-only authorization, NOT
  public plaintext transport, redistribution, a product release, upgrade
  qualification, or source/terms approval. Real Windows execution remains
  necessary; native key test alone is not Windows qualification.

## After successful CI — private Mac custody only

The maintainer retrieves only the unique .age asset from its still-draft
release to a fresh private local directory (0700). Disable shell tracing,
never expose the identity or decrypted audit rows to logs. Recheck GitHub
asset metadata, the bounded same-run receipt and independently hash complete
ciphertext bytes against its SHA-256 and size. Decrypt with the exact pinned
Mac age binary/identity to a new local file in that directory; wrong identity
or any failed authenticated decryption is a hard failure, not a review artifact.
Run the archive inspector below; it verifies all actual member bytes.
Privately check the manifest's source/run/attempt and outer/audit digests
against the CI transport receipt, and exact expected file roster from
`receiptFiles` in `community-encrypted-custody.mjs`. Extract only verified
fixed member names into a fresh private review directory if needed. Independently
review actual exact candidate content, license and terms and all raw audit
findings; this is separate from any eventual authorized public release.
No distribution or draft publication before that review. Retain ciphertext
only as long as authorized custody requires.

Example local steps (paths provided privately by custody owner):
```sh
umask 077
# verify remote digest and full local ciphertext SHA before decrypting
age --decrypt -i "$PRIVATE_IDENTITY" -o "$PRIVATE_REVIEW/custody.zip" "$PRIVATE_REVIEW/PAIR-Community-custody.zip.age"
python3 -B qualification/windows-rc3/community-custody-archive.py inspect "$PRIVATE_REVIEW/custody.zip"
```

Local synthetic encrypted ZIP/receipt round-trip, wrong-recipient refusal,
and ciphertext tamper refusal were checked with official v1.4.0 on Mac;
neither actual install bytes nor Windows execution has been claimed.

## Canonical six-component custody (new, requires actual native qualification)

The historical five-component instructions and receipt are unchanged. The
ordinary current PAIR Community qualification remains read-only and has no
transfer. The existing registered `pair-win-canonical-ntfs-qualification.yml`
workflow uses two mutually exclusive jobs. Ordinary PR and manual
`custody_mode=none` runs keep read-only permissions. The separate
owner-only custody job requires a manual dispatch of the exact reviewed
`feat/g-rc5-canonical-product-candidate-custody` branch, matching both owner
actors, with `expected_commit` set to its exact source SHA,
`product_candidate=true` and `custody_mode=encrypted-custody-only`.
It uses the same native Windows 2025 job, exact G build, existing lifecycle
and final byte/notice audit. Before compiling, custody also exercises the
same Node proof validator as G readback against the actual signed official
Node input and physical binary/license bytes. This preflight does not
substitute for the final G or custody receipt. It must not use a historical runtime or reconstruct an
already discarded artifact. A failed stage cannot reach custody.

The dedicated canonical adapter independently rechecks the actual source,
same-run original G proof and nested final audit bindings. Its fixed roster
contains the original exact outer ZIP, source-build and actual NTFS receipts
and transcript, official Node and W0 evidence, exact final sealed manifest,
and the eight named G receipts in `gr/`. The original raw notices, source
evidence and SBOM are already in the exact sealed inner archive. The wrapper
does not copy extracted runtime trees, user profiles or arbitrary logs.
The canonical encrypted manifest also binds source/tree, prior accepted F
reference, six seed rows, original assembly, sealed manifest, original
outer and inner digests and current notice provenance. The bounded transport
receipt includes the ciphertext hash and a digest of the fixed member set. The
member-set digest is SHA-256 of the UTF-8 compact JSON array of
`[path, bytes, sha256]` tuples sorted by (ASCII) path; it is independent of
JSON object order and reproducible from the decrypted Python ZIP manifest.

Same previously pinned official age tool and sole public PQ recipient; same
unique draft ciphertext transfer only. The workflow and ordinary job grant
read-only permissions; only the explicitly gated custody job requests
`contents: write`. No secret inheritance or job token passed to local
source preparation or native verification child commands. The custody job
has write permission at job level; only the final upload step explicitly
maps `GH_TOKEN` for the network call. Canonical preparation failures report
only a fixed stage code (including before/after-wrapper receipt readback),
never raw error messages, paths, tokens or receipt values. No actual canonical custody or distribution is claimed by
source tests. Before public distribution, independently verify the encrypted
receipt, exact original bytes, source/notice and all terms; keep every HOLD
flag and do not publish the custody draft.
