#!/bin/sh
# Direct Node entry point of the authorized, built source-host fixture. Explicit
# preloader arg allows synthetic Azure transport without modifying the tested
# package, the real host install, or any policy. Never use ordinary app profile.
set -eu
run=$1;repo=$2;sdk=$3;node=$4;profile=$5
[ -f "$run/.pair-provider-test-fixture" ] && [ -x "$run/fixture-cli/az" ] || exit 2
case "$profile" in web) home="$run/work/profile";host=pair;; pair-provider-fixture)home="$run/dsh";host=stock;;*)exit 2;;esac
[ -f "$home/profiles/$profile/cordis.patch.yml" ] && [ -f "$sdk/apps/cli/lib/bin.js" ] || exit 2
preload=$("$node" --input-type=module -e 'import{pathToFileURL}from"node:url";console.log(pathToFileURL(process.argv[1]).href)' "$repo/scripts/qualification/azure-shared-qa-preload.mjs")
base="$run/fixture-cli:/usr/bin:/bin:/usr/sbin:/sbin"
(exec env -i HOME="$run/home" DSH_HOME="$home" AZURE_CONFIG_DIR="$run/azure" DSH_TELEMETRY_DISABLED=1 PATH="$base" \
  PAIR_AZURE_QA_ROOT="$run" PAIR_AZURE_QA_MODE="${PAIR_AZURE_QA_MODE:-ok}" \
  PAIR_PROVIDER_FIXTURE_CANONICAL=qwen-bailian PAIR_PROVIDER_CATALOG_HOST="$host" PAIR_PROVIDER_CATALOG_RECEIPT="$run/shared-source-catalog.json" \
  PAIR_QWEN_BAILIAN_API_KEY=fixture-only PAIR_FIXTURE_KEY=fixture-only \
  "$node" --import "$preload" "$sdk/apps/cli/lib/bin.js" --profile "$profile" --no-open --host 127.0.0.1 --port 0 >"$run/shared-host.log" 2>&1)& child=$!
printf '%s' "$child" >"$run/shared-host.pid"
trap 'kill -TERM "$child" 2>/dev/null || :' TERM INT
wait "$child"
