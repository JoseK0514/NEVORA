# Company database migrations

A company database has an ordered base schema, an initial company and owner, and
a final schema. Control-plane migrations live separately in `db/control-migrations`.

## Applying the schema

- `order.ts` classifies each filename as base, final or held. Repeated numeric
  prefixes make filename sorting unsafe.
- `src/lib/company-bootstrap/server.ts` verifies the target is empty, then
  applies the canonical manifest in a transaction. Its initial workspace
  replaces seeds introduced by historical migrations.
- `scripts/setup-company.mts` selects its database through
  `NEVORA_SETUP_DATABASE_URL` and `NEVORA_SETUP_DATABASE_NAME`. The operator
  explicitly selects the environment. A second setup refuses existing data.
- Final migration 0032 captures the managers present at adoption. Install it
  after the intended people exist. Keep the two held Phase F files excluded.
- For an existing tenant, use the applicable migration runbook and recorded
  migration filenames. Fresh company setup is only for an empty target.

## Verification

`npm run check:onboarding-manifest` checks SQL file hashes and their order.
`src/test/migration-order.test.ts` checks the fixture’s base migration list
against the canonical sequence. Verify a fresh or upgraded schema using a
separate database and check readback after a new connection. Restore a snapshot
to a different branch when rehearsing recovery. Compare both the schema and
the expected business records before considering a cutover.
