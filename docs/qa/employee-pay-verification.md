# Employee pay statements and corrections

On November 28, 2026, three separate fictional password sessions exercised the final product revision `f1ee4e54bd18c8c3926d70e1449d0c54f7a331b2` on a loopback Next server and an ownership-marked PostgreSQL 17 database. Chromium ran the paid employee at 390 × 900 and the Owner and coworker at 1440 × 900. External payroll mode used a fictional provider import. Push delivery stayed disabled.

| Step | Observed result |
| --- | --- |
| Prepare | The employee saw “No published statements yet.” The Owner approved the reviewed import through the authenticated payroll endpoint. The worker generated a PDF. Until publication, the employee list excluded it and its direct viewer returned 404. |
| Publish | The Owner submitted PUBLISH. The worker recorded the publication and generated the employee's notification. The notification returned 303 to the exact statement. The PDF returned 200, a valid PDF signature, a matching SHA-256 and private, no-store headers. |
| Correct | The Owner submitted CORRECT with revised fictional provider metadata, approved the new revision and explicitly published it. Before publication the employee saw only the original. Afterward, opening the original notification showed the replaced statement. The employee used the keyboard to follow “Use the corrected statement.” Both published PDFs remained available to that employee. On the final product revision, the original was 1,870 bytes and the replacement 1,881 bytes. |
| Refused file | A different signed-in employee saw neither document ID in their statement list. Both PDFs and the private notice returned 404. Opening the protected viewer directly showed “That statement isn’t available.” A missing statement link gave the same recovery to the intended employee. |
| Read failure and recovery | Aborting the employee's statement-list request hid the previously displayed PDF link. “Try again” restored it after the connection became available. |
| Stale notice and access change | A change to the fixture workspace version invalidated both real notification links with 404. The employee’s independently authorized PDF still returned 200. Disabling Pay statements in the workspace then hid the open link and made that PDF return 404. |

The employee’s document belongs to a particular person and payroll period. Publication and correction history are issued records. A payday or a PDF does not prove a transfer. These distinctions guided the separate list, file, recipient and prior-version checks. [Gusto employee pay stub](https://docs.gusto.com/embedded-payroll/reference/get-v1-payrolls-payroll_uuid-employees-employee_uuid-pay_stub) · [Payroll Engine payroll model](https://github.com/Payroll-Engine/PayrollEngine)

## Reproduction and evidence

With a clean candidate checkout, the existing PostgreSQL and browser harness dependencies, and an explicit ownership-marked disposable database, run the three selected cases:

```sh
node scripts/run-rstest.mjs run --maxWorkers=1 --config vitest.configurable-payroll-integration.config.mts -t 'own statements link a published correction|private open denies another employee|freezes approved inputs'
```

Three database tests passed on integrated revision `811e94ed07cefe5fd53a7d79b58b384a09a40a70`. An additional 26 tests passed there across the protected document routes, Employee Pay components, private PDF error messages, scheduled paydays and history. The name filter excluded 44 other tests. The separate browser journey used the production service commands and PDF worker. The Owner invoked the authenticated HTTP actions from their signed-in session. Employee and coworker navigation and recovery used the rendered UI. No management payroll form interaction, bank transfer, provider delivery or native PDF viewer was certified by this run.

## Cross-browser regression

The historical suite initially stopped at a retired “Recent pay” heading. Employee and Lead now share a page with “Last pay statement,” “Earlier” and history. The repaired suite follows those controls and tests the app under both light and dark device preferences. NEVORA keeps the approved light appearance in both. It exercises the 320, 390 and 430 pixel layouts, 200% text, keyboard focus, PDF contents and access, corrected history, loading and failed reads, retry, revoked access, signed-out recovery and landscape.

The first rendered check exposed a pay-period caption with a 4.312:1 contrast ratio. Revision `aa9ee055fdc82fb7c9d22418f02e49c6114732b9` uses the existing opaque white text token for that caption. Chromium, WebKit and Firefox each measured 5.216:1 at 320, 390 and 430 pixels. The small status dot sits beside the status label. For this one label, the regression samples the painted background under its text range and compares that with its rendered text colour. All measured text must meet the same 4.5:1 threshold.

The checked-in suite passed all three tests on revision `1e91c1771c510e36cd0cda72db66af4c0b172f6d` using its repository configuration. The three engines passed 198 contrast checks, six width/device-preference combinations for both Pay and its statement detail. The lowest ratio was 4.957:1. The WebKit session signed in as a Lead. Chromium included a separate Manager session at phone width. The run captured 129 screenshots across the three engines in `pay-tracked-1e91c177/`. The runner output is in `pay-tracked-1e91c177.log`. TypeScript typechecking also passed.

With the existing admitted, ownership-marked loopback exchange database, the checked-in configuration runs the three engines serially:

```sh
NEVORA_EMPLOYEE_PAY_EVIDENCE="$OUTPUT_DIR/pay-matrix" node scripts/run-rstest.mjs run --maxWorkers=1 --config vitest.employee-mobile-pay.config.mts src/test/integration/employee-mobile-pay.integration.ts
```

Desktop replay material is under `~/.codex/nevora-evidence/employee-cleanup-73e6031d/`: `pay-journey.cjs`, `pay-final/results.json`, seven screenshots in `pay-final/`, `pay-database-811e94ed.log` and `pay-unit-811e94ed.log`. The original browser pass and historical harness failure at `cc0872a2fcf672a1a403cab800a62cbb53f90b0c` are in `pay-live/` and `pay-original-harness.log`. The captured npm runtime, browser and application all used the isolated candidate checkout.

For a separate browser replay, run from the verified checkout with the repository’s owned test-database environment, the packaged replay directory and a new evidence directory. The script resolves Playwright and the application from that checkout.

```sh
node --conditions=react-server --import ./scripts/node-server-context.mjs --import tsx "$REPLAY_DIR/pay-journey.cjs" "$OUTPUT_DIR/pay"
```
