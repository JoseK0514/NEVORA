# Integration verification

The suites here exercise application entry points with fictional companies,
sessions and time records. The test runner selects a suite through its
repository-root `vitest.*.config.mts` file and the Rstest wrapper.

## Runtime boundaries

- `local-postgres.ts` constructs a disposable database from the canonical
  migration sequence. Check its filename list against `db/migrations/order.ts`.
- `owned-next-app.ts` builds a source-pinned app mirror. Its database adapter
  uses the disposable transport in `owned-pg-transport.ts`. The source hash
  and local adapter are different evidence and both belong in the receipt.
- Read the runner before use. The owned Postgres supervisors take
  `NEVORA_TEST_PG_BIN` and reject a supplied application `DATABASE_URL`.
- The company access adoption fixture records the managers present at
  adoption. Seed the intended roles before asserting scoped visibility.
- `tools/ci-browser-runtime/package.json` pins the browser runtime. Capture
  the role, viewport, source and fixture with any screenshot or timing.
- The ordinary unit suite excludes integration scenarios. Run the relevant
  SQL or browser configuration explicitly when a change affects persistence,
  time, approval, document access or concurrency.
