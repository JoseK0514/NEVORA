# Workplace update publication and acknowledgement

On November 28, 2026, an Owner and two employees signed in with separate fictional accounts on final product revision `f1ee4e54bd18c8c3926d70e1449d0c54f7a331b2`. The test used a loopback Next server, an ownership-marked PostgreSQL 17 database and one Chromium process. The Owner used a 1440 × 900 desktop viewport. The employee assigned to the announcement location used a 390 × 900 phone viewport. The second employee belonged to a different location.

| Action | Observed result |
| --- | --- |
| Publish for one location | The Owner wrote a location announcement, selected its recipients' location, requested confirmation, viewed the audience preview and pressed “Publish update.” The published version's recipient records included the assigned employee and excluded the other. |
| Read | The employee opened Updates and followed the announcement link. Reading its full text created zero acknowledgement receipts. The other employee had no link in Updates. Opening the direct detail URL from that account displayed an unavailable state and withheld the text. |
| Confirm | The assigned employee focused “Confirm I read it” and pressed Enter. Exactly one receipt identified the employee and published revision. The Owner reopened the recipient list and saw that person's confirmation timestamp. |
| Revise | The Owner edited the message and published a new version through the same form. The previous receipt stayed with the original. Submitting the old version again returned 409 and created zero receipts for the revision. The employee reloaded the link and saw the new text and a fresh confirmation action. The Owner saw “Not yet” for that employee. |
| Withdraw | The Owner withdrew the announcement using the confirmation dialog. The employee reloaded the original URL and saw the unavailable state. The text and confirmation action disappeared. The database retained one receipt for version one and zero for version two. |

Deputy’s location audience, explicit confirmation and management recipient list informed the checks for these three transitions. NEVORA also binds its receipt to the person and version displayed. [Deputy News Feed and posts](https://help.deputy.com/hc/en-au/articles/4689257989903-News-Feed-and-posts)

## Test evidence

The two existing PostgreSQL suites passed all 46 cases on integrated revision `811e94ed07cefe5fd53a7d79b58b384a09a40a70`. They cover duplicate acknowledgement, concurrent revision or withdrawal, stale session and location access, loss of management scope, and operation recovery. With the existing test harness and its admitted loopback exchange database, run:

```sh
node scripts/run-rstest.mjs run --maxWorkers=1 --config vitest.employee-mobile-communications.config.mts src/test/integration/phase-e-communication-ack.integration.ts src/test/integration/company-access-communications.integration.ts
```

Desktop evidence lives in `~/.codex/nevora-evidence/employee-cleanup-73e6031d/`. The browser replay is `updates-journey.cjs`. The final product run’s five screenshots and `results.json` are in `updates-final/`. The earlier integrated run and database output are in `updates-combined-811e94ed/` and `updates-database-811e94ed.log`. The same browser journey also passed at `12fd890a81cae3b1a0ded40d41edf2d722fc6554` in `updates-live/`.

The application permits live company Updates only in its ownership-marked local test environment. Hosted activation, push delivery, physical devices and the historical three-engine UI suite were outside this run.

For a separate browser replay, run from the verified checkout with the repository’s owned test-database environment, the packaged replay directory and a new evidence directory. The script resolves Playwright and the application from that checkout.

```sh
node --conditions=react-server --import ./scripts/node-server-context.mjs --import tsx "$REPLAY_DIR/updates-journey.cjs" "$OUTPUT_DIR/updates"
```
