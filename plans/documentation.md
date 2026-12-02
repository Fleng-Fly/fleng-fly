# Developer documentation status

## Completed

Twelve numbered Markdown sections, central index, all ordinary API operation/schema references, model/relationship inventory, configuration reference, implementation/draft/UI distinctions, workflow diagrams, preserved historical documents and source-derived contributor/operations guides. Existing source changes remain untouched and no commit/deployment is performed.

Current automated checks and independent documentation review are recorded in the [validation report](../docs/12-reference/validation-report.md). Source/model/config/example/link checks use scripts/check-docs.py with no new toolchain.

Repository root cleanup (2026-12-02): README rewritten as the project entry point; root guides moved to `docs/01-getting-started/` and `docs/qa/`; superseded `FLENG_*` reports and an outdated frontend copy removed (see the [preservation register](../docs/12-reference/documentation-migration.md#repository-root-cleanup-2026-12-02)).

## Unverified external integrations

Live PostgreSQL, current hosting/proxy/cookies, real provider/SMTP and backup/restore need external evidence. No claim of production readiness or human linguistic approval is made.

## Next

Maintain numbered guides with code changes; perform teacher/translator review before draft publication; verify deployment and durable storage separately. Reconcile old stage checkboxes during their owning feature work rather than rewriting historical evidence in this documentation task.
