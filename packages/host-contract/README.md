# PAIR native host contract: A1

PAIR reuses the pinned DSH **0.4.0-rc.1** SDK and Cordis **4.3.0**. This package is an additive, typed **qualification boundary** for PAIR-owned independently versioned native contributions. It does not register a plugin manager, create a second agent, change a permission, or ship a new runtime. It delegates compatibility to native `evaluatePluginCompatibility`, with no exemption in qualification. Native `pluginPackages`, profile composition, entry loader, user approval and Cordis scope lifetime remain the source of truth.

The first concrete contribution declares Meeting's exact published host and browser entrypoints, native client dependencies, host services and slots. Service and slot names describe its existing contributions; a declaration is not proof that a service or slot is active. The checker reports API compatibility only and deliberately returns `activation: "not-observed"`. The normal host lifecycle test separately proves native resolver-selected owner/closure, admission and browser activation.

```
node --test packages/host-contract/index.test.mjs
```

The native harness provides the actual ABI packages, not a substitute implementation. An exact changed ABI/declaration must have an updated contract and native qualification. This narrowly scoped contract is **not** a new restriction on third-party Cordis plugins' normal native compatibility behavior.

## Extension and ownership

- Native bundle `package.json` / `cordis.patch.yml` and the configured profile own installation and enablement. Installed bundle bytes are not editable app state.
- Plugins declare native host service injection. Render into existing named Cordis client slots; use their native lifecycle, disposer, current Session, and host model, tool and permission services.
- Keep data in the selected profile, not in package or installation folders. Native uninstall removes a component, not the user's own knowledge, records or preferences.
- Publish compatible feature archives separately; host updates are required only for changed host ABI, new host capability or incompatible core behavior.
- Preserve source origins, upstream names, permissions and real platform acceptance evidence.

A1 is not the completion of the Settings → Models composer migration. That code still does a pinned build-time transformation through `packages/host-integration/prepare-rc3-models-ui.mjs` (RC2 model-source locks, V4 primary-settings port, and shared Azure source). Provider #170 owns the immediate correctness work. The future host/provider seam must preserve the native model settings' real capabilities before retiring each composer patch. Do not copy those transformed pages into a second global model manager.

See [native independent Meeting qualification](../../qualification/harness-v03/README.md).
