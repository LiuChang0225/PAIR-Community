#!/bin/sh
# Start an explicitly synthetic QA host only. No reads from the caller's HOME or credentials.
set -eu
mode="$1"; run="$2"; revision="$3"; scenario="$4"
[ -f "$run/.pair-provider-test-fixture" ]||exit 2
case "$revision" in ''|*[!a-zA-Z0-9-]*)exit 2;;esac
case "$scenario" in signed|cold) extra="$run/fixture-cli:"; [ -x "$run/fixture-cli/az" ]||exit 2;; missing) extra='';; proof) extra='';; *)exit 2;;esac
pathbase='/usr/bin:/bin:/usr/sbin:/sbin'; prefix="$run/runtime-$revision-$scenario"
case "$mode" in
stock)
 cli='/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'
 (exec env -i HOME="$run/home" AZURE_CONFIG_DIR="$run/azure" DSH_HOME="$run/dsh" DSH_TELEMETRY_DISABLED=1 PATH="$extra$pathbase" \
  PAIR_PROVIDER_FIXTURE_CANONICAL="${PAIR_PROVIDER_FIXTURE_CANONICAL:-qwen-bailian}" PAIR_PROVIDER_CATALOG_HOST="$mode" PAIR_PROVIDER_CATALOG_RECEIPT="$run/catalog-$revision-$scenario.json" PAIR_PROVIDER_FIXTURE_ENDPOINT="${PAIR_PROVIDER_FIXTURE_ENDPOINT:-}" PAIR_PROVIDER_FIXTURE_RECEIPT="${PAIR_PROVIDER_FIXTURE_RECEIPT:-}" PAIR_QWEN_BAILIAN_API_KEY=fixture-only PAIR_FIXTURE_KEY=fixture-only \
  "$cli" --profile pair-provider-fixture --no-open --host 127.0.0.1 --port 0 >"$prefix.log" 2>&1)& ;;
pair)
 r="$(cat "$run/source-runtime")"; [ -e "$r/pair-runtime-prototype.mjs" ]||exit 2
 (exec env -i HOME="$run/home" AZURE_CONFIG_DIR="$run/azure" DSH_TELEMETRY_DISABLED=1 PYTHONDONTWRITEBYTECODE=1 PATH="$extra$pathbase" \
  PAIR_PROVIDER_FIXTURE_CANONICAL="${PAIR_PROVIDER_FIXTURE_CANONICAL:-qwen-bailian}" PAIR_PROVIDER_CATALOG_HOST="$mode" PAIR_PROVIDER_CATALOG_RECEIPT="$run/catalog-$revision-$scenario.json" PAIR_PROVIDER_FIXTURE_ENDPOINT="${PAIR_PROVIDER_FIXTURE_ENDPOINT:-}" PAIR_PROVIDER_FIXTURE_RECEIPT="${PAIR_PROVIDER_FIXTURE_RECEIPT:-}" PAIR_QWEN_BAILIAN_API_KEY=fixture-only PAIR_FIXTURE_KEY=fixture-only \
  "$r/bin/node" "$r/pair-runtime-prototype.mjs" start --runtime "$r" --work "$run/work" --port 0 >"$prefix.log" 2>&1)& ;;
*)exit 2;;esac
child=$!; printf %s "$child" >"$prefix.pid"
trap 'kill -TERM "$child" 2>/dev/null || :' TERM INT
wait "$child"
