import { expect, it } from '@rstest/core';
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createOwnedNextApp } from "./owned-next-app";
import { seedOwnedApp, TEST_PASSWORD } from "./owned-app-fixture";
import { fictionalProfile } from "../fixtures/shift-changes";
import {withManagementBrowserEvidence,type ManagementCaptureState} from './management-browser-evidence';
import {clickAdvisorRefresh,readAdvisorPrivatePresence,assertAdvisorRetired} from './owner-advisor-retirement';

it("compares real joint day plans with discoverable keyboard review and private retirement", async () => {
  const root = process.env.NEVORA_OWNER_ADVISOR_BROWSER_EVIDENCE;
  if (!root) throw Error("Explicit external evidence directory required");
  const evidence = resolve(root, "coverage-plans");
  await mkdir(evidence, { recursive: true });
  const requireRuntime = createRequire(resolve("tools/ci-browser-runtime/package.json"));
  const runtime = requireRuntime("playwright");
  const axe = await readFile(requireRuntime.resolve("axe-core/axe.min.js"), "utf8");
  const app = await createOwnedNextApp(evidence, { ownerAdvisorEnabled: true });
  const checks: string[] = [], external: string[] = [], errors: string[] = [], consoleMessages: unknown[] = [];
  const observations:{engine:string;events:unknown[];dropped:number}[]=[];
  let complete = false,browserClosed=false,appClosed=false,browser:{close():Promise<void>}|undefined;
  let captureState:ManagementCaptureState|'not_needed'='not_needed',failureShot:((active:()=>boolean)=>Promise<void>)|undefined;
  await withManagementBrowserEvidence(async()=>{
    await seedOwnedApp(app.database.executor);
    const q = (text: string, values: unknown[] = []) => app.database.executor.query({ text, values });
    await q(`UPDATE location_coverage_windows SET start_time='08:00',end_time='12:00';
      UPDATE location_staffing_settings SET requires_designated_lead=true WHERE location_id='loc-2';
      INSERT INTO coverage_window_position_requirements(coverage_window_id,position_id,quantity) VALUES('qa-loc-2-1','qa-pos',1);
      INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES
      ('OA-JOINT-A','Fictional <script>window.nevoraJointInjected=true</script>','Lead','555-0111','LEAD','loc-1'),
      ('OA-JOINT-B','Fictional','Specialist','555-0112','EMPLOYEE','loc-1'),
      ('OA-JOINT-C','Fictional','Backup','555-0113','LEAD','loc-1');
      INSERT INTO employee_location_eligibility(employee_id,location_id) VALUES('OA-JOINT-A','loc-1'),('OA-JOINT-A','loc-2'),('OA-JOINT-B','loc-1'),('OA-JOINT-C','loc-1'),('OA-JOINT-C','loc-2');
      INSERT INTO availability_windows(id,employee_id,day_of_week,start_time,end_time) SELECT id||'-av',id,1,'08:00','12:00' FROM employees WHERE id LIKE 'OA-JOINT-%';
      INSERT INTO weekly_availability_submissions(employee_id,week_start,uses_normal_availability) SELECT id,'2030-10-07',true FROM employees WHERE id LIKE 'OA-JOINT-%';`);
    await q("INSERT INTO employee_scheduling_settings(employee_id,maximum_weekly_hours,operational_rule_profile) SELECT id,40,$1::jsonb FROM employees WHERE id LIKE 'OA-JOINT-%'", [JSON.stringify(fictionalProfile())]);
    const before = await q("SELECT (SELECT count(*)::int FROM shifts) shifts,(SELECT count(*)::int FROM schedules) schedules,(SELECT count(*)::int FROM notifications) notifications,(SELECT count(*)::int FROM owner_advisor_requests WHERE kind='ask') asks");
    const origin = app.url.replace("127.0.0.1", "localhost");
    for (const engine of ["chromium", "webkit"]) {
      await q("INSERT INTO employee_positions(employee_id,position_id) VALUES('OA-JOINT-A','qa-pos'),('OA-JOINT-C','qa-pos') ON CONFLICT DO NOTHING");
      const activeBrowser = await runtime[engine].launch({ headless: true });browser=activeBrowser;
      const context = await activeBrowser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
      const page = await context.newPage();
      let phase = "login", posts = 0,scenarioComplete=false;
      const observation={engine,events:[] as unknown[],dropped:0},started=Date.now();observations.push(observation);
      const mark=(kind:string,detail:Record<string,unknown>={})=>{if(observation.events.length<64)observation.events.push({kind,phase,elapsedMs:Date.now()-started,...detail});else observation.dropped++;};
      failureShot=async isActive=>{if(isActive())await Promise.all([
        page.screenshot({path:resolve(evidence,`${engine}-failed.png`),fullPage:true,timeout:1500}),
        context.tracing.stop({path:resolve(evidence,`${engine}-trace.zip`)}),
      ]);};
      page.on('response',(response:{url():string;status():number;request():{method():string}})=>{
        const url=new URL(response.url());if(url.origin===origin&&response.request().method()==='GET'&&['/api/owner/advisor','/api/company-access/operational-authority'].includes(url.pathname))mark('authority-response',{path:url.pathname,status:response.status()});
      });
      page.on('framenavigated',(frame:{url():string})=>{if(frame===page.mainFrame()){const path=new URL(frame.url()).pathname;mark('navigation',{path:['/login','/app','/app/ai-manager'].includes(path)?path:'other'});}});
      try {
        await context.tracing.start({ screenshots: true, snapshots: true });
        await context.route("**/*", async (route: { request(): { url(): string }; abort(): Promise<void>; continue(): Promise<void> }) => {
          const url = new URL(route.request().url());
          if (["http:", "https:"].includes(url.protocol) && url.origin !== origin) { external.push(url.origin); await route.abort(); }
          else await route.continue();
        });
        page.on("pageerror", (error: Error) => errors.push(`${engine}:${phase}:${error.message}`));
        page.on("console", (message: { type(): string; text(): string }) => {
          if (["warning", "error"].includes(message.type())) consoleMessages.push({ engine, phase, type: message.type(), text: message.text() });
        });
        page.on("request", (request: { url(): string; method(): string }) => { if (request.url().endsWith("/api/owner/advisor") && request.method() === "POST") posts++; });
        page.setDefaultTimeout(20000);
        await page.goto(origin + "/login");
        await page.getByLabel("Employee ID", { exact: true }).fill("QAOWNER");
        await page.getByLabel("Password", { exact: true }).fill(TEST_PASSWORD);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await page.waitForURL(origin + "/app");
        await page.locator(".app-shell.nevora-portal").waitFor();await page.waitForFunction(() => document.querySelector(".portal-notification-bell")?.getAttribute("data-state") === "ready");
        await page.locator('a[href="/app/more"]:visible').first().click();await page.waitForURL(origin+"/app/more");const advisorEntry=page.locator("main").getByRole("link",{name:"Rondo AI",exact:true});
        await advisorEntry.evaluate((el:HTMLElement)=>el.scrollIntoView({block:"center",inline:"nearest"}));
        const entryTarget=await advisorEntry.evaluate((el:HTMLElement)=>{const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y);return {width:innerWidth,height:innerHeight,rect:r.toJSON(),owned:hit===el||(hit!==null&&el.contains(hit))};});
        await writeFile(resolve(evidence,engine+"-entry-pointer.json"),JSON.stringify(entryTarget,null,2));
        expect(entryTarget.owned,"Ordinary scrolling must expose the real Rondo AI link to pointer input").toBe(true);
        await advisorEntry.click();
        await page.waitForURL(origin + "/app/ai-manager"); await page.getByText('Tools and saved work', {exact: true}).click();
        const compare = page.getByRole("button", { name: "Compare day plans", exact: true });
        await compare.waitFor();
        expect(await page.getByRole("button", { name: "Ask", exact: true }).isDisabled()).toBe(true);
        const date = page.getByLabel("Coverage date", { exact: true });

        phase = "native empty-date validation";
        const priorPosts = posts;
        await date.fill(""); await compare.click();
        const invalid = await date.evaluate((input: HTMLInputElement) => ({ missing: input.validity.valueMissing, focused: document.activeElement === input }));
        expect(invalid).toEqual({ missing: true, focused: true });
        expect(posts).toBe(priorPosts);
        checks.push(`${engine}: empty date receives native field validation without an API request`);

        phase = "normal comparison and discovery";
        await date.fill("2030-10-07");
        const request = page.waitForResponse((response: { url(): string; request(): { method(): string } }) => response.url().endsWith("/api/owner/advisor") && response.request().method() === "POST");
        await compare.click();
        const response = await request;
        expect(response.status()).toBe(200);
        const body = await response.json();
        const plans = body.answer.coveragePlans;
        expect(plans.alternatives[0]).toMatchObject({ status: "COMPLETE", addedMinutes: 480, remaining: { total: 0 } });
        expect(plans.alternatives[0].assignments).toHaveLength(2);
        const result = page.getByRole("region", { name: "Day plan comparison", exact: true });
        await result.waitFor();
        const heading = result.getByRole("heading", { name: /^Day plan comparison/ });
        // waitFor/getByRole do not auto-scroll. A normal comparison must reveal its result.
        await expect.poll(() => heading.evaluate((el: HTMLElement) => document.activeElement === el)).toBe(true);
        const discovery = await heading.evaluate((el: HTMLElement) => { const b = el.getBoundingClientRect(); return { focused: document.activeElement === el, visible: b.top >= 0 && b.bottom <= innerHeight, top: b.top, bottom: b.bottom }; });
        await writeFile(resolve(evidence, `${engine}-discovery.json`), JSON.stringify(discovery, null, 2));
        expect(discovery.focused).toBe(true); expect(discovery.visible).toBe(true);
        await page.keyboard.press(engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab");
        expect(await result.getByText("What this plan covers", { exact: true }).evaluate((el: HTMLElement) => document.activeElement === el)).toBe(true);
        await page.keyboard.press("Enter");
        await result.getByText(`Source fingerprint: ${plans.sourceVersion}`, { exact: true }).waitFor();
        expect(await result.locator("script").count()).toBe(0);
        expect(await page.evaluate(() => Object.hasOwn(window, "nevoraJointInjected"))).toBe(false);
        expect(await result.getByRole("button", {name:"Review draft changes", exact:true}).count()).toBe(plans.alternatives.length);
        expect(await result.getByRole("button", {name:/^Save .*draft/}).count()).toBe(0);
        await writeFile(resolve(evidence, `${engine}-plan.json`), JSON.stringify(plans, null, 2));
        checks.push(`${engine}: real read-only API jointly allocates both locations; normal click reveals focused result; keyboard reaches scope; source and untrusted labels are safe`);

        phase = "responsive accessibility";
        await page.evaluate(axe);
        for (const width of [320, 390, 1440]) {
          await page.setViewportSize({ width, height: 844 });
          const layout = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth,
            shortTargets: [...document.querySelectorAll<HTMLElement>(".oa-answer summary, #oa-coverage-date, .oa form button")].filter(el => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height < 44).map(el => ({ text: el.textContent, height: el.getBoundingClientRect().height })) }));
          const audit = await page.evaluate("axe.run('.oa', {runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21aa']}})");
          await writeFile(resolve(evidence, `${engine}-${width}-audit.json`), JSON.stringify({ layout, audit }, null, 2));
          await page.screenshot({ path: resolve(evidence, `${engine}-${width}.png`), fullPage: true });
          expect(layout.overflow).toBe(false); expect(layout.shortTargets).toEqual([]); expect(audit.violations).toEqual([]);
        }
        checks.push(`${engine}: actual plan results reflow at 320/390/1440 with 44px controls and zero automated accessibility violations`);

        phase = "fresh source and honest remaining needs";
        await q("DELETE FROM employee_positions WHERE employee_id IN('OA-JOINT-A','OA-JOINT-C')");
        await date.fill("2030-10-07");
        const nextResponse = page.waitForResponse((r: { url(): string; request(): { method(): string } }) => r.url().endsWith("/api/owner/advisor") && r.request().method() === "POST");
        await compare.click();
        const fresh = await (await nextResponse).json();
        expect(fresh.answer.coveragePlans.sourceVersion).not.toBe(plans.sourceVersion);
        expect(fresh.answer.coveragePlans.alternatives[0].status).not.toBe("COMPLETE");
        await result.getByRole("article", { name: "Day plan 1", exact: true }).getByRole("heading", { name: /Leaves some time uncovered|Search limit reached/ }).waitFor();
        await result.getByText(/^Time still uncovered/).first().click();
        await result.getByText(/Customer Support: 1 needed/).first().waitFor();
        await page.screenshot({ path: resolve(evidence, `${engine}-remaining.png`), fullPage: true });
        checks.push(`${engine}: a new request uses changed qualifications, new fingerprint and actual remaining position needs`);

        phase='authorized native refresh';mark('refresh-click-start');
        const authorizedRefresh=page.waitForResponse((response:{url():string;request():{method():string}})=>response.url().endsWith('/api/owner/advisor')&&response.request().method()==='GET');
        await clickAdvisorRefresh(page);mark('refresh-click-finished');expect((await authorizedRefresh).status()).toBe(200);
        await result.waitFor();checks.push(`${engine}: native Refresh history remains actionable with current authorized server response`);

        phase = "live authority retirement";
        mark('revocation-start');
        await q("DELETE FROM employee_sessions WHERE employee_id='QAOWNER'");
        mark('revocation-committed');
        const denied=()=>observation.events.some((event:unknown)=>typeof event==='object'&&event!==null&&'kind'in event&&event.kind==='authority-response'&&'status'in event&&[401,403].includes(Number(event.status)));
        await expect.poll(denied,{timeout:20000}).toBe(true);
        await result.waitFor({ state: "hidden" });
        const presence=await readAdvisorPrivatePresence(page,[plans.sourceVersion,fresh.answer.coveragePlans.sourceVersion]);assertAdvisorRetired(denied(),presence);
        mark('private-retirement-observed',presence);
        await page.screenshot({ path: resolve(evidence, `${engine}-retired.png`), fullPage: true });
        checks.push(`${engine}: real session revocation and denied server authority remove the private result and both source fingerprints without interacting with a retired document`);
        scenarioComplete=true;
      } catch (error) {
        mark('scenario-failed');
        await writeFile(resolve(evidence, `${engine}-failure.json`), JSON.stringify({ phase, failureKind:'assertion_or_browser_failure',observation }, null, 2));
        throw error;
      } finally {
        if(scenarioComplete){
          await context.tracing.stop({ path: resolve(evidence, `${engine}-trace.zip`) });
          await context.close(); await activeBrowser.close();browser=undefined;
        }
      }
    }
    expect(await q("SELECT (SELECT count(*)::int FROM shifts) shifts,(SELECT count(*)::int FROM schedules) schedules,(SELECT count(*)::int FROM notifications) notifications,(SELECT count(*)::int FROM owner_advisor_requests WHERE kind='ask') asks")).toEqual(before);
    expect(external).toEqual([]); expect(errors).toEqual([]);
    complete = true;
  },{
    releaseBarriers(){},
    captureFailure:async isActive=>{await failureShot?.(isActive);},recordCapture(state){captureState=state;},
    closeBrowser:async()=>{await browser?.close();browserClosed=true;},
    closeApp:async()=>{await app.close();appClosed=true;},
    writeReport:async()=>{await writeFile(resolve(evidence, "report.json"), JSON.stringify({ complete:complete&&browserClosed&&appClosed,assertionsComplete:complete,browserClosed,appClosed,captureState,checks, external, errors, consoleMessages,observations,source: app.sourceHashes,
      providerConfigured: false, fixtureScope: "real Next/login/API/owned PostgreSQL with fictional people; no API interception, model call or simulated lifecycle event" }, null, 2));
    },
  });
});
