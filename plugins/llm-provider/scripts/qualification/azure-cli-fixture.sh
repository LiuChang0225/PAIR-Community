#!/bin/sh
case "$1:$2" in
  account:show) printf '%s\n' '{"tenantId":"11111111-1111-1111-1111-111111111111","id":"22222222-2222-2222-2222-222222222222","name":"Synthetic native QA","environmentName":"AzureCloud","user":{"name":"demo@example.invalid","type":"user"}}';;
  version:*) printf '%s\n' '{"azure-cli":"2.80.0","azure-cli-core":"2.80.0"}';;
  account:get-access-token)
    # In dedicated QA-only isolated profiles, prove a real native single-model test fails
    # on local reauthentication BEFORE any inference; never write CLI args or credential output.
    d=${AZURE_CONFIG_DIR%/azure}
    case " $* " in
      *'https://ai.azure.com'*) [ -f "$d/.pair-provider-test-fixture" ] && printf '%s\n' inference-token >>"$d/fixture-token-counts"; printf '%s\n' 'AADSTS50076: synthetic local MFA reauthentication required' >&2;;
      *) [ -f "$d/.pair-provider-test-fixture" ] && printf '%s\n' arm-token >>"$d/fixture-token-counts"; printf '%s\n' 'Synthetic offline fixture: ARM intentionally unavailable' >&2;;
    esac; exit 1;;
  *) printf '%s\n' 'Unsupported synthetic invocation' >&2; exit 1;;
esac
