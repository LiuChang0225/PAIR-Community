# Native PAIR 0.3 Meeting reading view

Apply the source diff to the native client, not the historical PAIRNEW Web
client. The expected original views.tsx is available in the locked official
product's Meeting source map. Runtime generation is offline and touches no
product input:

    node compose.cjs --carrier "$REVIEWED_PRODUCT" --output "$NEW_DELTA"

This verifies four Meeting inputs and writes only the byte-locked client.js and
client.js.map to a new output directory. The other product packages need not be
present or unchanged. Stage the two outputs into the same relative paths of
the isolated integration candidate after the baseline checks. No live cutover,
signing, account changes, or deployment is performed.
