# Contributing to PAIR Community

Use an isolated checkout and a disposable profile. Do not check in model credentials, browser profiles, session archives, source documents, customer examples, employer configurations or diagnostic logs containing those details. A pull request should use synthetic fixtures and reproduce the user's operation without contacting a paid service by default.

## Where a change belongs

- The launch, workspaces and profiles belong to [apps/pair-web](apps/pair-web/). PAIR features live under [plugins](plugins/); preserve independently versioned Cordis package boundaries.
- Keep the [DSH snapshot](vendor/dsh/) pristine. Put adaptations under [patches/dsh](patches/dsh/) or the documented host extension. Verify the exact input and generated output, and preserve all upstream notices. See [source provenance](docs/pair-web/source-provenance.md).
- Provider, KB and document handling are different components. A provider update should not silently replace an Agent engine; a KB update should not move the user's existing library. Explain any compatibility or migration change.

## Review and validation

1. Use the Node version in [package.json](package.json) and an empty build directory. Start with the focused, source-only command in the [README](README.md); run the other unit or integration tests affected by the change.
2. Record the exact host, package versions, test inputs and results without personal paths, credentials, raw account output or third-party documents. Mock tests, native platform runs, installer verification and paid service/account tests are separate evidence.
3. Preserve existing hash, permission, source and full platform checks. If a reviewed change alters bytes, explain the new digest; don't skip or relax the check. Do not reuse a release/version for different package bytes.
4. For a published artifact, include the component list, notices/SBOM, checksum, installation and update instructions, release notes and actual platform qualification. A green source test isn't a Windows or macOS installation result.

Contributions to PAIR-authored software are licensed under [MIT](LICENSE). Keep third-party sources, copyright notices and their original license terms separate. Do not contribute material you do not have the right to share.
