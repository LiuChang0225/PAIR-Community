#!/bin/sh
# Uses only an existing marked, separately created *synthetic* fixture. A local plugin package, not a host reinstall.
set -eu
mode="$1"; run="$2"; runtime="$3"; archive="$4"
[ -f "$run/.pair-provider-test-fixture" ] && [ -x "$runtime/bin/node" ] && [ -f "$archive" ] || exit 2
case "$mode" in pair) home="$run/work/profile"; name=web;; stock) home="$run/dsh"; name=pair-provider-fixture;; *)exit 2;;esac
before=$(shasum -a 256 "$home/profiles/$name/cordis.patch.yml" |cut -d ' ' -f1)
mkdir -p "$run/home"; printf 'store-dir=%s\noffline=true\n' "$run/store" > "$run/home/.npmrc"
if [ "$mode" = pair ];then set -- "$runtime/bin/node" "$runtime/upstream/apps/cli/lib/bin.js";else set -- '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';fi
env -i HOME="$run/home" DSH_HOME="$home" DSH_TELEMETRY_DISABLED=1 PAIR_RUNTIME_NODE="$runtime/bin/node" PAIR_RUNTIME_ROOT="$runtime" PATH="$runtime/bin:/usr/bin:/bin:/usr/sbin:/sbin" pnpm_config_store_dir="$run/store" npm_config_store_dir="$run/store" npm_config_offline=true "$@" plugin --profile "$name" add "$archive" >"$run/install-final.log" 2>&1
after=$(shasum -a 256 "$home/profiles/$name/cordis.patch.yml" |cut -d ' ' -f1)
[ "$before" = "$after" ] || { echo 'Existing source profile changed unexpectedly.'; exit 3; }
printf '%s\n' "$before" > "$run/profile-before-after-final.sha256"
