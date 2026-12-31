# Native workspace picker manual adoption (D2.3)

The eight existing DSH-derived files from the complete manual-adoption feedback
patch are now directly maintained here, preserving their exact old patched
bytes and original relative paths. Upstream RC1 MIT source remains pristine
under `vendor/dsh`; source-lock pins both inputs and outputs and the historical
patch and lock SHA-256 (retained in Git history at Phase5 c76a0883). The copied
original license is unchanged. This is maintained-derived source, not a new
original UI or corrected behavior.

The native WorkspacePicker component, CSS, Slot contract, registration,
locales, Browser row and both actual native regression suites are one
coherent cohort. Existing package/version/slot/Remote/Registry identities,
manual add/pending/late response handling, styling and layout all remain
unchanged. No independent duplicate component/service or production package
rename. The stage refuses mixed, unknown or physical alias states before
writing and checks all eight output digests; no old patch executes.
Controller and preparation modules remain independently mounted in the
same original build order. Registry and Session persistence are not moved.
