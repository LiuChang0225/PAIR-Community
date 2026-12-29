# Working from source

Clone the [Community repository](https://github.com/LiuChang0225/PAIR-Community). The supported Node.js version is pinned in the [root manifest](../../package.json). Use the source test shown in the [README](../../README.md) first.

Use a new development directory and a disposable profile; never point a development build at a user's live installation or credentials. The pristine DSH tree and its [origin record](../../vendor/dsh-origin.json) are source inputs, not a prebuilt runtime. PAIR overlays, native dependencies and platform packaging are separate build stages. If a release gate or pinned dependency is unavailable, report it; do not disable integrity validation, replace the lock with a moving branch, or use an unpublished binary. See [Contributing](../../CONTRIBUTING.md).
