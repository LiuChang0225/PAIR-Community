# PAIR Engineering Skills and Connectors — local Cordis qualification

This is one feature, not two packages: the original native skills and connector panels consume the same service, owner-only management endpoints and local selections. The candidate contains the tracked publication and the reviewed local artwork (including upstream provenance and marks). Directory listings are references, not installed tools, authorization or a claim that an official MCP exists.

Development only. This release adapts connection state and shutdown to the DSH 0.4 per-instance public MCP API; it does not rely on old global connection-state notifications. Do **not** install on current PAIR RC2: its same-name installation dependency and fixed configuration have not been migrated. Target: original DSH 0.4.0-rc.1 **web profile** with matching built-in services, and later a migrated PAIR with the same ABI. No top-level lifecycle scripts, bundled package manager, extra agent or account enrollment. Upstream dependency manifests keep their own metadata: always install locally with --offline --ignore-scripts. The archive contains the locked non-host dependency closure for offline installation, including the optional-to-use filesystem MCP. Its presence does not configure it, grant any directory, start it or connect external services. The stock app's own native connector menu is a separate system feature.

The published catalog is read-only; selecting or creating a skill writes to the separate private path from the native profile. The standalone package owns the connector mark route and one copy of the original marks. During the one-time PAIR host migration retire the old embedded Skill Center/config and migrate its connector artwork ownership instead of permanently shipping two copies. Do not rename, erase, or automatically adopt existing selections; shutdown active connections before switching.

The supplemental filesystem-server notice comes from the exact official Git tag (npm 2026.8.31, gitHead a40bc270fb5ece62673f8a1196f57116d885c5eb). Downloaded or copied catalog material, packaged library notices and upstream trademark attribution remain in place. This development qualification by itself is not approval for public redistribution.

Build offline with the pinned Node 24.22.3 from the qualified dependency tree. This recompiles the actual Host and native browser bundle in a fresh directory; no older plugin output is reused:
```sh
node distribution/cordis/skill-center/build.mjs /path/to/full-source-build/upstream /fresh/stage /fresh/artifacts
```

Uninstalling a package does not erase its private selections. Two named profiles below the same DSH_HOME are not separate data stores; validate against a new DSH_HOME. Stop active connections before upgrading. The original catalog’s Matt Pocock license is included with its published material.
