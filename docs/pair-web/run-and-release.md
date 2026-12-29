# Running PAIR and finding releases

Start with [the source quick start](from-source.md). Validate the specific source revision and disposable profile using [the acceptance checklist](source-validation.md). A reachable port alone is not a successful sign-in, usable plugin or valid deployment.

Published Community artifacts, when available, belong to the Community repository's **Releases** tab. Choose the asset matching the announced OS and architecture. Use official per-asset checksums and version-specific instructions. Never download a private predecessor or substitute a CI artifact, source zip or different-platform archive when the intended one has not been published.

First install uses a full, independently verified package. Use a delta only if its documented base exactly matches the installed release. Component-only releases list their own host compatibility, restart requirement, changes and digest. Keep profile, projects and original files out of installation folders. A preview is not a signed installer, enterprise policy approval, or proof of Windows migration. See [release and recovery requirements](release-engineering.md).
