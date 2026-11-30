import { expect, it } from '@rstest/core';
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { mkdir, writeFile } from "node:fs/promises";
import { createOwnedNextApp } from "./owned-next-app";
import {
  assignOwnedManagerCompanyAccess,
  seedOwnedApp,
  TEST_PASSWORD,
} from "./owned-app-fixture";
import { waitForAdvisorReadBeforeReload } from "./owner-advisor-readiness";
import { hashPassword } from "../../lib/auth/password";
import { fictionalProfile } from "../fixtures/shift-changes";
// Each engine owns its fixture and the unchanged per-test budget, including cleanup.
it.sequential.each(["chromium", "webkit"] as const)("checks Owner Rondo AI against owned PostgreSQL and Next in %s", async (engine) => {
  const evidence = process.env.NEVORA_OWNER_ADVISOR_BROWSER_EVIDENCE;
  if (!evidence) throw Error("Explicit external evidence directory required");
  await mkdir(evidence, { recursive: true });
  const runtime = createRequire(
    resolve("tools/ci-browser-runtime/package.json"),
  )("playwright");
  const { observeDocumentNavigation, observeWindowExceptions, verifyNavigationFetchDiagnostic } = await import(
    pathToFileURL(resolve("scripts/browser-navigation-diagnostic.mjs")).href
  );
  const {observeBrowserCell}=await import(pathToFileURL(resolve('scripts/phase-e-browser-qa.mjs')).href);
  const {verifyReloadFetchDiagnostic}=await import(pathToFileURL(resolve('scripts/browser-reload-diagnostic.mjs')).href);
  const app = await createOwnedNextApp(evidence, { ownerAdvisorEnabled: true });
  const checks: string[] = [],
    external: string[] = [],
    errors: string[] = [];
  const runtimeErrors: unknown[] = [],browserDiagnostics: unknown[]=[];
  let complete = false;
  try {
    await seedOwnedApp(app.database.executor);
    await app.database.executor.query({
      text: "INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('OA-MANAGER','Fictional','Manager','2025550198','MANAGER','loc-1')",
      values: [],
    });
    await app.database.executor.query({
      text: "INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES($1,$2,false)",
      values: ["OA-MANAGER", await hashPassword(TEST_PASSWORD)],
    });
    await assignOwnedManagerCompanyAccess(app.database.executor, "OA-MANAGER");
    await app.database.executor.query({
      text: "INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('OA-EMPLOYEE','Fictional','Employee','2025550197','EMPLOYEE','loc-1')",
      values: [],
    });
    await app.database.executor.query({
      text: "INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES($1,$2,false)",
      values: ["OA-EMPLOYEE", await hashPassword(TEST_PASSWORD)],
    });
    await app.database.executor.query({ text: `UPDATE location_coverage_windows SET start_time='08:00',end_time='12:00' WHERE id='qa-loc-1-1';
      INSERT INTO coverage_window_position_requirements(coverage_window_id,position_id,quantity) VALUES('qa-loc-1-1','qa-pos',1);
      INSERT INTO employee_positions(employee_id,position_id) VALUES('OA-EMPLOYEE','qa-pos');
      INSERT INTO employee_location_eligibility(employee_id,location_id) VALUES('OA-EMPLOYEE','loc-1');
      INSERT INTO availability_windows(id,employee_id,day_of_week,start_time,end_time) VALUES('oa-available','OA-EMPLOYEE',1,'00:00','24:00');
      INSERT INTO weekly_availability_submissions(employee_id,week_start,uses_normal_availability) VALUES('OA-EMPLOYEE','2030-10-07',true),('OA-EMPLOYEE','2030-10-14',true),('OA-EMPLOYEE','2030-10-21',true),('OA-EMPLOYEE','2030-10-28',true);`, values: [] });
    await app.database.executor.query({ text: "INSERT INTO employee_scheduling_settings(employee_id,target_weekly_hours,maximum_weekly_hours,operational_rule_profile) VALUES('OA-EMPLOYEE',20,80,$1::jsonb)", values: [JSON.stringify(fictionalProfile())] });
    const origin = app.url.replace("127.0.0.1", "localhost");
    // Keep browser teardown inside application teardown for this engine.
    {
      const browser = await runtime[engine].launch({ headless: true });
      try {
        const navigationProbe=engine==='webkit'?await verifyNavigationFetchDiagnostic(browser):null;
        const reloadProbe=engine==='webkit'?await verifyReloadFetchDiagnostic(browser):null;
        const authorityReloadProbe=engine==='webkit'?await verifyReloadFetchDiagnostic(browser,{resource:'authority',bothWitnesses:true}):null;
        browserDiagnostics.push({engine,navigationProbe,reloadProbe,authorityReloadProbe});
        for (const actor of ["QAOWNER", "OA-MANAGER", "OA-EMPLOYEE"]) {
          const context = await browser.newContext({
            viewport: { width: 1440, height: 1000 },
            serviceWorkers: "block",
          });
          await context.route(
            "**/*",
            async (route: {
              request(): { url(): string };
              abort(): Promise<void>;
              continue(): Promise<void>;
            }) => {
              const url = new URL(route.request().url());
              if (
                ["http:", "https:"].includes(url.protocol) &&
                url.origin !== origin
              ) {
                external.push(url.origin);
                await route.abort();
              } else await route.continue();
            },
          );
          await context.tracing.start({ screenshots: true, snapshots: true });
          const execution={engine,actor,navigationDiagnostics:[]};browserDiagnostics.push(execution);
          const cell=observeBrowserCell(execution,runtimeErrors,{navigationDiagnosticVerified:navigationProbe?.verified===true,reloadDiagnosticVerified:reloadProbe?.verified===true,authorityDiagnosticVerified:authorityReloadProbe?.verified===true,navigationReadKinds:['notification-read','authority-read'],requireNotificationGetWitness:true,requireAuthorityGetWitness:true});
          await cell.observeContext(context,actor==='QAOWNER'?'manager':'primary');
          const page = await context.newPage();
          let phase = "login";
          const diagnostics: {
            at: string;
            phase: string;
            kind: string;
            url: string;
            message: string;
          }[] = [];
          const record = (kind: string, url: string, message: string) =>
            diagnostics.push({
              at: new Date().toISOString(),
              phase,
              kind,
              url,
              message,
            });
          const pageNavigations=new WeakMap();
          const observedPages=[page];
          const instrumentPage=(observedPage:typeof page)=>{
            const page=observedPage;
          const navigation = observeDocumentNavigation(page, () => origin,{allowSameUrlReload:reloadProbe?.verified===true});
          const knownPath = (value: string) => {
            try {
              const url = new URL(value);
              return url.origin === origin && ["/login", "/app", "/app/ai-manager", "/app/schedule/coverage", "/api/company-access/operational-authority"].includes(url.pathname)
                ? url.pathname : "other";
            } catch { return "unavailable"; }
          };
          page.on("request", (request: { url(): string; method(): string; isNavigationRequest(): boolean; frame(): unknown; headers(): Record<string, string> }) => {
            const path = knownPath(request.url());
            if (request.isNavigationRequest() && request.frame() === page.mainFrame())
              record("document-request", path, JSON.stringify(navigation.snapshot()));
            else if (path === "/api/company-access/operational-authority")
              record("authority-request", path, JSON.stringify({ method: request.method(), companyAccessHeader: request.headers()["x-nevora-company-access"] === "1", navigation: navigation.snapshot() }));
          });
          page.on("requestfinished", (request: { url(): string }) => {
            if (knownPath(request.url()) === "/api/company-access/operational-authority")
              record("authority-finished", "/api/company-access/operational-authority", JSON.stringify(navigation.snapshot()));
          });
          page.on("framenavigated", (frame: { url(): string }) => {
            if (frame === page.mainFrame()) record("document-commit", knownPath(frame.url()), JSON.stringify(navigation.snapshot()));
          });
          page.on("console", (message: { type(): string; text(): string }) =>
            record("console:" + message.type(), page.url(), message.text()),
          );
          page.on(
            "requestfailed",
            (request: {
              url(): string;
              failure(): { errorText: string } | null;
            }) =>
              record(
                "requestfailed",
                request.url(),
                request.failure()?.errorText ?? "",
              ),
          );
          page.on(
            "response",
            (response: { url(): string; status(): number }) => {
              if (knownPath(response.url()) === "/api/company-access/operational-authority")
                record("authority-response", "/api/company-access/operational-authority", JSON.stringify({ status: response.status(), navigation: navigation.snapshot() }));
              if (response.status() >= 400)
                record("http", response.url(), String(response.status()));
            },
          );
          page.on("pageerror", (error: Error) =>
            record("pageerror", page.url(), error.stack ?? error.message),
          );
          page.on("pageerror", (error: Error) =>
            record("pageerror-context", knownPath(page.url()), JSON.stringify({ name: error.name === "Fetch API cannot load http" ? "webkit-native-fetch" : error.name === "TypeError" ? "TypeError" : "other", loadFailed: error.name === "TypeError" && error.message === "Load failed", navigation: navigation.snapshot() })),
          );
          page.setDefaultTimeout(20000);
          page.on("pageerror", (error: Error) =>{
            if(!cell.isNavigationDiagnostic(error))errors.push(
              engine + ":" + actor + ":" + page.url() + ":" + error.message,
            );
          });
            pageNavigations.set(page,navigation);
          };
          instrumentPage(page);
          if(navigationProbe?.verified!==true&&reloadProbe?.verified!==true)await observeWindowExceptions(context, (observedPage:{url():string}, kind: string)=>{
            record("window:"+kind,new URL(observedPage.url()).pathname,JSON.stringify(pageNavigations.get(observedPage)?.snapshot()??null));
            runtimeErrors.push({type:'window-javascript-error',engine,actor,kind});
          });
          try {
            await page.goto(origin + "/login");
            await page.getByLabel("Employee ID", { exact: true }).fill(actor);
            await page
              .getByLabel("Password", { exact: true })
              .fill(TEST_PASSWORD);
            await page
              .getByRole("button", { name: "Sign in", exact: true })
              .click();
            await page.waitForURL(origin + "/app");
            await page.locator(".app-shell.nevora-portal").waitFor();await page.waitForFunction(() => document.querySelector(".portal-notification-bell")?.getAttribute("data-state") === "ready");
            phase =
              actor !== "QAOWNER"
                ? actor + " denial"
                : "Owner real API scenarios";
            if (actor !== "QAOWNER") {
              expect(
                await page
                  .getByRole("link", { name: "Rondo AI", exact: true })
                  .count(),
              ).toBe(0);
              const denialPage=await context.newPage();observedPages.push(denialPage);instrumentPage(denialPage);
              await denialPage.goto(origin + "/app/ai-manager");
              expect(await denialPage.getByLabel("Your question").count()).toBe(0);
              expect(await page.getByRole("link",{name:"Rondo AI",exact:true}).count()).toBe(0);
              const api = await context.request.get(
                origin + "/api/owner/advisor",
                { headers: { "x-nevora-owner-advisor": "1" } },
              );
              expect(api.status()).toBe(403);
              checks.push(engine + ": " + actor + " discovery/page/API denied");
            } else {
              const beforeNotifications = await app.database.executor.query({ text: "SELECT count(*)::int n FROM notifications", values: [] });
              await app.database.executor.query({ text: "DELETE FROM owner_advisor_briefing_reviews WHERE owner_id='QAOWNER'", values: [] });
              await page
                .locator("#desktop-primary-navigation")
                .getByRole("link", { name: "Rondo AI", exact: true })
                .click();
              await page.waitForURL(origin + "/app/ai-manager"); await page.getByText('Tools and saved work', {exact: true}).click();
              await page
                .getByText("Answers to typed questions are off", {
                  exact: true,
                })
                .waitFor();
              expect(
                await page
                  .getByRole("button", { name: "Ask", exact: true })
                  .isDisabled(),
              ).toBe(true);
              const coverageDate = engine === 'chromium' ? '2030-10-07' : '2030-10-14';
              await page.getByLabel('Coverage date', { exact: true }).fill(coverageDate);
              await page.getByRole('button', { name: 'Prepare coverage options', exact: true }).click();
              const proposals = page.getByRole('region', { name: 'Coverage proposals', exact: true });
              await proposals.getByRole('link', { name: 'Review exact replacement', exact: true }).first().waitFor();
              expect(await app.database.executor.query({ text: "SELECT count(*)::int n FROM shifts WHERE date=$1", values: [coverageDate] })).toEqual([{ n: 0 }]);
              await proposals.getByRole('link', { name: 'Review exact replacement', exact: true }).first().click();
              await page.getByRole('heading', { name: 'Review replacement', exact: true }).waitFor();
              await page.locator('.c-review__outcome').getByText(/sees it once you publish the week\./).waitFor();
              expect(await page.locator('input[name="publicationConsent"]').count()).toBe(0);
              await page.getByRole('button', { name: 'Save draft', exact: true }).click();
              await page.waitForURL(/saved=1/);
              await page.getByText('Replacement saved.', { exact: true }).waitFor();
              expect(await app.database.executor.query({ text: "SELECT count(*)::int n FROM shifts WHERE date=$1", values: [coverageDate] })).toEqual([{ n: 1 }]);
              expect(await app.database.executor.query({ text: "SELECT status FROM schedules WHERE week_start=$1", values: [coverageDate] })).toEqual([{ status: 'DRAFT' }]);
              expect(await app.database.executor.query({ text: "SELECT count(*)::int n FROM notifications", values: [] })).toEqual(beforeNotifications);
              checks.push(engine + ': real proposal preview and canonical draft confirmation; no publication or notifications');
              await page.goto(origin + '/app/ai-manager'); await page.getByText('Tools and saved work', {exact: true}).click();
              const publishedDate = engine === 'chromium' ? '2030-10-21' : '2030-10-28';
              await app.database.executor.query({ text: "INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES($1,'loc-1',$2,'PUBLISHED','QAOWNER')", values: ['oa-published-' + engine, publishedDate] });
              await page.getByLabel('Coverage date', { exact: true }).fill(publishedDate);
              await page.getByRole('button', { name: 'Prepare coverage options', exact: true }).focus();
              await page.keyboard.press('Enter');
              await proposals.getByRole('link', { name: 'Review exact replacement', exact: true }).first().click();
              const publish = page.getByRole('button', { name: 'Publish change', exact: true });
              await publish.waitFor();
              await page.locator('.c-review__outcome').getByText(/We’ll notify .+ when you publish\./).waitFor();
              expect(await page.locator('input[name="publicationConsent"]').inputValue()).toBe('on');
              expect(await app.database.executor.query({ text: "SELECT count(*)::int n FROM shifts WHERE date=$1", values: [publishedDate] })).toEqual([{ n: 0 }]);
              expect(await app.database.executor.query({ text: "SELECT count(*)::int n FROM schedule_publication_revisions WHERE week_start=$1", values: [publishedDate] })).toEqual([{ n: 0 }]);
              await publish.focus(); await page.keyboard.press('Enter');
              await page.waitForURL(/saved=1/);
              await page.getByText('Replacement saved.', { exact: true }).waitFor();
              expect(await app.database.executor.query({ text: "SELECT count(*)::int n FROM schedule_publication_revisions WHERE week_start=$1", values: [publishedDate] })).toEqual([{ n: 1 }]);
              checks.push(engine + ': published replacement waits for explicit Publish change confirmation with notification disclosure; keyboard confirmation and canonical revision receipt');
              await page.goto(origin + '/app/ai-manager'); await page.getByText('Tools and saved work', {exact: true}).click();
              await page.getByLabel('Period start', { exact: true }).fill('2026-10-01');
              await page.getByLabel('Period end', { exact: true }).fill('2026-10-07');
              await page.getByLabel('Review language', { exact: true }).selectOption('es');
              await page.getByRole('button', { name: 'Review attendance and payroll', exact: true }).click();
              const periodReview = page.getByRole('region', { name: 'Excepciones del período', exact: true });
              await periodReview.getByText(/Preparación de nómina sin verificar/).waitFor();
              await periodReview.getByText('Nómina desactivada.', { exact: true }).waitFor();
              for (const width of [320, 390, 1440]) {
                await page.setViewportSize({ width, height: 1000 });
                expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
                for (const label of ['Coverage date', 'Period start', 'Period end', 'Review language']) {
                  const bounds = await page.getByLabel(label, { exact: true }).boundingBox();
                  expect(bounds?.height, `${engine} ${width}px ${label} touch target`).toBeGreaterThanOrEqual(44);
                }
                await page.screenshot({ path: resolve(evidence, engine + '-period-' + width + '.png'), fullPage: true });
              }
              checks.push(engine + ': real Spanish recorded-period review without provider; 320/390/1440px no overflow');
              // The briefing scenario mutates loc-1. Keep that owned fixture current at every business-local hour,
              // independently of the earlier 08:00–12:00 proposal fixture and the ordering of loc-2 issues.
              await app.database.executor.query({ text: "UPDATE location_coverage_windows SET start_time='00:00',end_time='24:00' WHERE location_id='loc-1'", values: [] });
              // A poll fired during the outgoing reload in Linux WebKit. Establish a
              // completed, UI-applied real read before this deliberate settled-page reload.
              let releaseReloadRead!: () => void;
              let observedReloadRead!: () => void;
              const releaseBody = new Promise<void>(resolve => { releaseReloadRead = resolve; });
              const bodyHeld = new Promise<void>(resolve => { observedReloadRead = resolve; });
              let reloadReadApplied = false;
              const holdReloadRead = async (route: {request(): {method(): string}; fetch(): Promise<unknown>; fulfill(options: unknown): Promise<void>; continue(): Promise<void>}) => {
                if (route.request().method() !== 'GET') return route.continue();
                const response = await route.fetch();
                observedReloadRead();
                await releaseBody;
                await route.fulfill({response});
              };
              await page.route('**/api/owner/advisor', holdReloadRead);
              const reloadReady = waitForAdvisorReadBeforeReload(page, origin).then(receipt => {reloadReadApplied = true; return receipt;});
              try {
                await Promise.race([
                  bodyHeld,
                  reloadReady.then(() => {throw Error('Reload readiness completed before the held response');}),
                ]);
                await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
                expect(reloadReadApplied, 'real protected response is held, so reload must not start').toBe(false);
                releaseReloadRead();
                const reloadRead = await reloadReady;
                record('reload-read-applied', '/api/owner/advisor', JSON.stringify({...reloadRead, realResponseHeld: true}));
              } finally {
                releaseReloadRead();
                await page.unroute('**/api/owner/advisor', holdReloadRead);
              }
              await page.reload(); await page.getByText('Tools and saved work', {exact: true}).click();
              await page.getByText('Answers to typed questions are off', { exact: true }).waitFor();
              const attention = page.getByRole("region", { name: "Needs your attention", exact: true });
              await attention.getByRole("heading", { name: "Needs your attention", exact: true }).waitFor();
              const issueGroup = attention.locator("ol > li").filter({ hasText: "Main Office" });
              expect(await issueGroup.count()).toBe(1);
              expect(await issueGroup.getByRole("heading", { name: "Review today's planning gaps", exact: true }).count()).toBe(1);
              // When another place has the same issue (Main Office and West Office both have planning gaps at some
              // business-local hours), the briefing groups them under one title and each place keeps its own actions.
              const firstIssue = issueGroup.locator(".oa-subitem").filter({ has: page.getByRole("heading", { name: "Main Office", exact: true }) })
                .or(issueGroup.filter({ hasNot: page.locator(".oa-subitem") }));
              await firstIssue.getByRole("button", { name: "Track this issue", exact: true }).click();
              await page.getByText("Briefing choice saved. Current records were checked again.", { exact: true }).waitFor();
              await firstIssue.getByRole("button", { name: "Later · 1 hour", exact: true }).click();
              await page.getByText("Briefing choice saved. Current records were checked again.", { exact: true }).waitFor();
              await page.reload(); await page.getByText('Tools and saved work', {exact: true}).click();
              await attention.getByRole("button", { name: "Restore to briefing", exact: true }).first().click();
              await page.getByText("Briefing choice saved. Current records were checked again.", { exact: true }).waitFor();
              expect(await firstIssue.getByRole("button", { name: "Tracking", exact: true }).count()).toBe(1);
              await firstIssue.getByRole("button", { name: "Not relevant today", exact: true }).click();
              await page.getByText("Briefing choice saved. Current records were checked again.", { exact: true }).waitFor();
              await app.database.executor.query({ text: "UPDATE location_staffing_settings SET minimum_staff_per_shift=2 WHERE location_id='loc-1'", values: [] });
              await attention.getByRole("button", { name: "Check again", exact: true }).click();
              await attention.getByText("Evidence changed. This issue is shown for review again.", { exact: true }).waitFor();
              // One entry per place: a lone item, or each place inside a grouped item.
              expect(await attention.locator("ol.oa-items > li:not(:has(.oa-subitem)), ol.oa-items .oa-subitem").count()).toBe(2);
              await attention.getByRole("button", { name: "Restore to briefing", exact: true }).first().click();
              await page.getByText("Briefing choice saved. Current records were checked again.", { exact: true }).waitFor();
              await app.database.executor.query({ text: "UPDATE location_staffing_settings SET minimum_staff_per_shift=1 WHERE location_id='loc-1'; DELETE FROM location_coverage_windows WHERE location_id='loc-1'", values: [] });
              await attention.getByRole("button", { name: "Check again", exact: true }).click();
              const setup = attention.locator("ol > li").filter({ has: page.getByRole("heading", { name: "Complete coverage rules", exact: true }) });
              await setup.getByRole("button", { name: "Track this issue", exact: true }).click();
              await page.getByText("Briefing choice saved. Current records were checked again.", { exact: true }).waitFor();
              await app.database.executor.query({ text: "INSERT INTO location_coverage_windows(id,location_id,day_of_week,start_time,end_time) SELECT 'briefing-restored-'||n,'loc-1',n,'00:00','24:00' FROM generate_series(0,6)n", values: [] });
              await attention.getByRole("button", { name: "Check again", exact: true }).click();
              await attention.getByText("Coverage rules are now configured.", { exact: true }).waitFor();
              checks.push(engine + ": actual briefing track/defer/reload/restore, changed-evidence reappearance and canonical setup resolution");
              expect(await page.getByText("Starter questions", {exact: true}).count()).toBe(0);
              for (const width of [320, 390, 1440]) {
                await page.setViewportSize({ width, height: 1000 });
                expect(
                  await page.evaluate(
                    () => document.documentElement.scrollWidth <= innerWidth,
                  ),
                ).toBe(true);
                const defer = firstIssue.getByRole("button", { name: "Later · 1 hour", exact: true });
                await defer.focus();
                await page.keyboard.press(engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab");
                expect(await firstIssue.getByRole("button", { name: "Not relevant today", exact: true }).evaluate((el: HTMLElement) => el === document.activeElement)).toBe(true);
                await page.getByLabel("Your question", { exact: true }).focus();
                expect(
                  await page
                    .getByLabel("Your question", { exact: true })
                    .evaluate(
                      (el: HTMLElement) => el === document.activeElement,
                    ),
                ).toBe(true);
                const nativeTab = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
                const tools = page.locator("#oa-extra");
                const toolsSummary = tools.locator(":scope > summary");
                await page.keyboard.press(nativeTab);
                expect(await toolsSummary.evaluate((el: HTMLElement) => el === document.activeElement)).toBe(true);
                await page.keyboard.press("Enter");
                expect(await tools.evaluate((el: HTMLDetailsElement) => el.open)).toBe(false);
                // The native disclosure retains its closing contents until the kit's
                // discrete transition finishes; assert the settled visible state.
                await page.getByLabel("Your priorities", { exact: true }).waitFor({ state: "hidden" });
                await page.keyboard.press("Enter");
                expect(await tools.evaluate((el: HTMLDetailsElement) => el.open)).toBe(true);
                await page.getByLabel("Your priorities", { exact: true }).waitFor({ state: "visible" });
                // Priorities follow the expanded briefing and workflow controls. Reach
                // them through native keyboard navigation instead of assuming adjacency
                // to the conversation or programmatically focusing the field.
                const priorities = page.getByLabel("Your priorities", { exact: true });
                for (let step = 0; step < 60; step++) {
                  if (await priorities.evaluate((el: HTMLElement) => el === document.activeElement)) break;
                  await page.keyboard.press(nativeTab);
                }
                expect(await priorities.evaluate((el: HTMLElement) => el === document.activeElement)).toBe(true);
                await page.evaluate(() => window.scrollTo(0, 0));
                await page.screenshot({
                  path: resolve(evidence, engine + "-" + width + ".png"),
                  fullPage: true,
                });
                checks.push(
                  engine +
                    ": " +
                    width +
                    "px no horizontal overflow, labeled keyboard fields, disconnected Ask",
                );
              }
              const value = "Fictional priority " + engine;
              await page
                .getByLabel("Your priorities", { exact: true })
                .fill(value);
              await page
                .getByRole("button", { name: "Save priorities", exact: true })
                .click();
              await page
                .getByText("Priorities saved.", { exact: true })
                .waitFor();
              await page.reload(); await page.getByText('Tools and saved work', {exact: true}).click();
              await page
                .getByText("Answers to typed questions are off", {
                  exact: true,
                })
                .waitFor();
              expect(
                await page
                  .getByLabel("Your priorities", { exact: true })
                  .inputValue(),
              ).toBe(value);
              checks.push(engine + ": real priority save and reload");
              const priorities = page.getByLabel("Your priorities", { exact: true });
              await priorities.focus();
              await priorities.press("ControlOrMeta+a");
              await priorities.pressSequentially("Unsaved review");
              expect(await priorities.inputValue()).toBe("Unsaved review");
              // A settled authority read is the boundary under test. First establish that
              // the browser actually entered the draft, then wait for the next real GET.
              const renewal = await page.waitForResponse((reply: {url():string;request():{method():string}}) =>
                reply.url() === origin + "/api/owner/advisor" && reply.request().method() === "GET");
              expect(renewal.status()).toBe(200);
              expect(await renewal.finished()).toBeNull();
              await page.waitForFunction(() => new Promise(resolve => requestAnimationFrame(() => resolve(true))));
              expect(
                await page
                  .getByLabel("Your priorities", { exact: true })
                  .inputValue(),
              ).toBe("Unsaved review");
              checks.push(
                engine + ": draft survives proactive authority refresh",
              );
              const beforeConflict = await context.request.get(
                origin + "/api/owner/advisor",
                { headers: { "x-nevora-owner-advisor": "1" } },
              );
              const conflictSnapshot = await beforeConflict.json();
              const otherSave = await context.request.post(
                origin + "/api/owner/advisor",
                {
                  headers: { "x-nevora-owner-advisor": "1", Origin: origin },
                  data: {
                    op: "save_priorities",
                    requestId: crypto.randomUUID(),
                    expectedRevision: conflictSnapshot.profile.revision,
                    priorities: "Other Owner edit",
                  },
                },
              );
              expect(otherSave.status()).toBe(200);
              await page
                .getByRole("button", { name: "Refresh history", exact: true })
                .click();
              await page
                .getByRole("heading", {
                  name: "Currently saved priorities",
                  exact: true,
                })
                .waitFor();
              await page
                .getByText("Other Owner edit", { exact: true })
                .waitFor();
              expect(
                await page
                  .getByLabel("Your priorities", { exact: true })
                  .inputValue(),
              ).toBe("Unsaved review");
              expect(
                await page
                  .getByRole("button", { name: "Save priorities", exact: true })
                  .isDisabled(),
              ).toBe(true);
              await page
                .getByRole("button", {
                  name: "I’ve reviewed the saved priorities",
                  exact: true,
                })
                .click();
              expect(
                await page
                  .getByRole("button", { name: "Save priorities", exact: true })
                  .isEnabled(),
              ).toBe(true);
              const reviewed = await otherSave.json();
              const laterSave = await context.request.post(
                origin + "/api/owner/advisor",
                {
                  headers: { "x-nevora-owner-advisor": "1", Origin: origin },
                  data: {
                    op: "save_priorities",
                    requestId: crypto.randomUUID(),
                    expectedRevision: reviewed.profile.revision,
                    priorities: "Changed after review",
                  },
                },
              );
              expect(laterSave.status()).toBe(200);
              await page
                .getByRole("button", { name: "Refresh history", exact: true })
                .click();
              await page
                .getByText("Changed after review", { exact: true })
                .waitFor();
              expect(
                await page
                  .getByLabel("Your priorities", { exact: true })
                  .inputValue(),
              ).toBe("Unsaved review");
              expect(
                await page
                  .getByRole("button", { name: "Save priorities", exact: true })
                  .isDisabled(),
              ).toBe(true);
              await page.screenshot({
                path: resolve(evidence, engine + "-priority-review.png"),
                fullPage: true,
              });
              await page
                .getByRole("button", {
                  name: "I’ve reviewed the saved priorities",
                  exact: true,
                })
                .click();
              await page
                .getByRole("button", { name: "Save priorities", exact: true })
                .click();
              await page
                .getByText("Priorities saved.", { exact: true })
                .waitFor();
              checks.push(
                engine +
                  ": real pre-save revision drift and post-review drift each block Save and preserve draft until explicit review",
              );
              await page.evaluate(() =>
                window.dispatchEvent(new Event("blur")),
              );
              // A visible online second window remains usable. The existing
              // lifecycle retires on pagehide, not merely loss of focus.
              expect(await page.getByLabel("Your priorities", { exact: true }).inputValue()).toBe("Unsaved review");
              await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
              await page
                .getByText(
                  "Current information is hidden until access is refreshed.",
                  { exact: true },
                )
                .waitFor();
              expect(
                await page
                  .getByLabel("Your priorities", { exact: true })
                  .count(),
              ).toBe(0);
              const resumedRead = page.waitForResponse((response: {url(): string; request(): {method(): string}}) => response.url().endsWith("/api/owner/advisor") && response.request().method() === "GET");
              await page.evaluate(() =>
                window.dispatchEvent(new Event("pageshow")),
              );
              expect((await resumedRead).status()).toBe(200);
              await page
                .getByText("Answers to typed questions are off", {
                  exact: true,
                })
                .waitFor();
              checks.push(
                engine +
                  ": simulated visible blur preserves data; pagehide retires private data; pageshow performs a real fresh read",
              );
              const api = await context.request.get(
                origin + "/api/owner/advisor",
                { headers: { "x-nevora-owner-advisor": "1" } },
              );
              expect(api.status()).toBe(200);
              const saved = await api.json();
              expect(saved.connection).toBe("unavailable");
              phase = "Owner UI fixtures";
              // Deliberately substituted UI-only responses; no provider or inference involved.
              let fixtureMode = "answer";
              let posts = 0;
              await context.route(
                "**/api/owner/advisor",
                async (route: {
                  request(): { method(): string };
                  fulfill(options: unknown): Promise<void>;
                  abort(): Promise<void>;
                }) => {
                  const stamp = {
                    authority: saved.authority,
                    observedAt: new Date().toISOString(),
                    validForMs: 15000,
                  };
                  if (route.request().method() === "GET")
                    return route.fulfill({
                      status: 200,
                      json: { ...saved, ...stamp, connection: "available" },
                    });
                  posts++;
                  if (fixtureMode === "cancel") {
                    await new Promise((r) => setTimeout(r, 1500));
                    return route.abort();
                  }
                  if (fixtureMode === "error")
                    return route.fulfill({
                      status: 429,
                      json: { state: "error", code: "daily_limit" },
                    });
                  return route.fulfill({
                    status: 200,
                    json: {
                      state: "answered",
                      ...stamp,
                      answer: {
                        text: "Because coverage is missing. <script>bad</script> https://evil.invalid",
                        sources: [
                          {
                            label: "Published schedule",
                            href: "/app/schedule?week=2026-10-19",
                            observedAt: stamp.observedAt,
                          },
                        ],
                      },
                    },
                  });
                },
              );
              await page
                .getByRole("button", { name: "Refresh history", exact: true })
                .click();
              await page.getByText("Starter questions", {exact: true}).click();
              await page.getByRole("button", {name: "What needs my attention today?", exact: true}).click();
              expect(await page.getByLabel("Your question", {exact: true}).inputValue()).toBe("What needs my attention today?");
              await page
                .getByLabel("Your question", { exact: true })
                .fill("Fixture question");
              await page
                .getByRole("button", { name: "Ask", exact: true })
                .click();
              await page
                .getByRole("article", { name: "Latest answer" })
                .waitFor();
              expect(await page.locator(".oa-answer script").count()).toBe(0);
              expect(
                await page.locator(".oa-answer a").getAttribute("href"),
              ).toBe("/app/schedule?week=2026-10-19");
              await page.screenshot({
                path: resolve(evidence, engine + "-fixture-answer.png"),
                fullPage: true,
              });
              fixtureMode = "error";
              await page
                .getByLabel("Your question", { exact: true })
                .fill("Fixture limit");
              await page
                .getByRole("button", { name: "Ask", exact: true })
                .click();
              await page
                .getByText(
                  "Today’s investigation limit has been reached. Try again tomorrow.",
                  { exact: true },
                )
                .waitFor();
              fixtureMode = "cancel";
              await page
                .getByRole("button", { name: "Ask", exact: true })
                .click();
              await page
                .getByRole("button", { name: "Cancel", exact: true })
                .click();
              await page.getByText(/The result is unknown/).waitFor();
              expect(posts).toBe(3);
              checks.push(
                engine +
                  ": UI FIXTURE ONLY answer escaping/sources, daily limit, cancel and no automatic POST retry",
              );
            }
          } catch (error) {
            await page.screenshot({
              path: resolve(evidence, engine + "-" + actor + "-failure.png"),
              fullPage: true,
            });
            throw error;
          } finally {
            phase = "teardown";
            cell.setPhase('context-close');
            for(const observedPage of observedPages)await observedPage.evaluate(() =>
              window.dispatchEvent(new Event("pagehide")),
            );
            // Context close drains canceled reads; pagehide deliberately pauses the bell.
            await context.tracing.stop({
              path: resolve(evidence, engine + "-" + actor + "-trace.zip"),
            });
            await context.close();
            await writeFile(
              resolve(evidence, engine + "-" + actor + "-diagnostics.json"),
              JSON.stringify(diagnostics, null, 2),
            );
          }
        }
      } finally {
        await browser.close();
      }
    }
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
    expect(runtimeErrors).toEqual([]);
    complete = true;
  } finally {
    await app.close();
    await writeFile(
      resolve(evidence, `report-${engine}.json`),
      JSON.stringify(
        {
          complete,
          engine,
          runtimeRoot: app.root,
          checks,
          external,
          errors,
          runtimeErrors,
          browserDiagnostics,
          source: app.sourceHashes,
          providerConfigured: false,
          fixtureScope:
            "answer/error/cancel UI interception and simulated blur/pagehide/pageshow lifecycle events; workflows, priority and access use real owned database; no provider configured",
        },
        null,
        2,
      ),
    );
  }
});
