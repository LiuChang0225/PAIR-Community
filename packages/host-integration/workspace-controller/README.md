# PAIR-maintained native workspace controller entry (D2.2)

The entire existing DSH-derived Controller service entry and its paired Remote
error contract are now maintained here. They retain their exact previous
locked output, upstream package name, imports, namespace and MIT license.
Their original source remains in pristine DSH RC1 vendor and the old patch
and lock remain in Git history (Phase4 59e3818f). This is maintained-derived
source, not newly authored PAIR code or a new Cordis service.

The two known original hashes are validated against pristine vendor and the
materialized bytes against the old patch outputs. Both original inputs or
both already-composed exact inputs must be present; mixed/unknown state is
refused before writing. The old patch no longer has these two targets.
Production package interface, existing managed-default/explicit Documents
policy and error shape remain unchanged. No separate registry, session
writer or duplicate remote/service. Controller helpers, package manifest,
tests/docs and Registry/SessionStore hooks remain in their respective
upstream source/patch layers and are separate future ownership work.
Upstream synchronization must compare original vendor and maintained source,
repin each on reviewed changes, and run native controller/registry tests.
