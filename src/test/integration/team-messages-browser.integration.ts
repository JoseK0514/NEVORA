import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, it } from '@rstest/core';
import { hashPassword } from '../../lib/auth/password';
import { SESSION_COOKIE } from '../../lib/auth/session-cookie';
import { createOwnedNextApp, ownedProductionRequested } from './owned-next-app';
import { seedOwnedApp, TEST_PASSWORD } from './owned-app-fixture';
import { OWNED_COLLAB_ORIGIN } from './owned-collab-origin';
import { startOwnedTlsProxy } from './owned-tls-proxy';

it('lets an Owner and Employee find Team messages and exchange a private reply on desktop and mobile', async () => {
  const evidence = process.env.NEVORA_EMPLOYEE_MESSAGES_EVIDENCE;
  if (!evidence) throw new Error('Choose external NEVORA_EMPLOYEE_MESSAGES_EVIDENCE');
  const browserRequire = createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE ??
    resolve('tools/ci-browser-runtime/package.json'));
  const { chromium, webkit } = browserRequire('playwright-core');
  const production = ownedProductionRequested();
  const app = await createOwnedNextApp(evidence, { production, ...(production ? { portalHttpsOrigin: OWNED_COLLAB_ORIGIN } : {}) });
  const origin = production ? OWNED_COLLAB_ORIGIN : app.url;
  const proxy = production ? await startOwnedTlsProxy({ [origin]: app.url }).catch(async error => {
    await app.close();
    throw error;
  }) : null;
  const checks: { engine: string; test: string }[] = [];
  const q = (text: string, values: unknown[] = []) => app.database.executor.query({ text, values });
  try {
    await seedOwnedApp(app.database.executor);
    for (const migration of ['0062_conversations.sql', '0100_fuel_communications_preview.sql']) {
      await q(await readFile('db/migrations/' + migration, 'utf8'));
    }
    await q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES
      ('TM-ALEX','Alex','Rivera','7875550101','EMPLOYEE','loc-1'),
      ('TM-SAM','Sam','Soto','7875550102','EMPLOYEE','loc-2')`);
    for (const id of ['TM-ALEX', 'TM-SAM']) {
      await q('INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES($1,$2,false)', [id, await hashPassword(TEST_PASSWORD)]);
    }

    for (const [engine, browserType] of [['chromium', chromium], ['webkit', webkit]] as const) {
      const browser = await browserType.launch({ headless: true });
      const record = (test: string) => checks.push({ engine, test });
      try {
        await q("DELETE FROM user_language_preferences WHERE employee_id='TM-SAM'");
        const login = async (id: string, width: number) => {
          const session = await browser.newContext({
            viewport: { width, height: 910 }, reducedMotion: 'reduce', serviceWorkers: 'block',
            ...(proxy ? { proxy: { server: proxy.server }, ignoreHTTPSErrors: true } : {}),
          });
          const page = await session.newPage();
          await page.goto(origin + '/login');
          await page.getByLabel('Employee ID', { exact: true }).fill(id);
          await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
          await page.getByRole('button', { name: 'Sign in', exact: true }).click();
          await page.waitForURL(origin + '/app');
          if (production) {
            expect((await session.cookies(origin)).some((cookie: { name: string; secure: boolean }) =>
              cookie.name === SESSION_COOKIE && cookie.secure)).toBe(true);
          }
          return page;
        };
        const owner = await login('QAOWNER', 1440);
        const stats = () => owner.locator('.tm-page');
        await owner.locator('a[href="/app/team-messages"]:visible').first().click();
        await owner.waitForURL(origin + '/app/team-messages');
        // Fuel review (Dec 2, 2026): the phone hero and the desktop band each carry the button; only one shows.
        const newConversation = stats().getByRole('button', { name: 'New conversation', exact: true }).filter({ visible: true });
        await newConversation.waitFor();
        if (engine === 'chromium') await stats().getByText('No conversations yet', { exact: true }).waitFor();
        await newConversation.focus();
        await owner.keyboard.press('Enter');
        await stats().getByLabel('Location', { exact: true }).waitFor();
        expect(await owner.evaluate(() => document.activeElement?.id)).toBe('team-messages-title');
        await stats().getByLabel('Location', { exact: true }).selectOption('loc-1');
        await stats().getByRole('radio', { name: 'Group', exact: true }).check();
        const thread = 'Opening shift · ' + engine;
        await stats().getByLabel('Group name', { exact: true }).fill(thread);
        const alex = stats().getByRole('checkbox', { name: 'Alex Rivera', exact: true });
        while (!(await alex.count())) {
          const more = stats().getByRole('button', { name: 'More people', exact: true });
          if (!(await more.count())) throw new Error('Alex not available in the Main Office. ' + await stats().innerText());
          await more.click();
          await stats().getByLabel('Location', { exact: true }).waitFor();
        }
        await alex.check();
        expect(await stats().getByRole('checkbox', { name: 'Sam Soto', exact: true }).count()).toBe(0);
        await stats().getByRole('button', { name: 'Start conversation', exact: true }).click();
        await stats().getByRole('heading', { name: thread, exact: true }).waitFor();
        await stats().getByText('No messages yet. Send the first one.', { exact: true }).waitFor();
        record('Owner keyboard flow created a group for the selected location');

        const ownerMessage = 'Please check the receiving area · ' + engine;
        await stats().getByLabel('Your message', { exact: true }).fill(ownerMessage);
        let committed = false;
        await owner.route('**/api/conversations/commands', async (route: { request(): { postDataJSON(): { kind: string } }; fetch(): Promise<{ ok(): boolean }>; abort(): Promise<void>; continue(): Promise<void> }) => {
          if (route.request().postDataJSON().kind !== 'SEND' || committed) { await route.continue(); return; }
          const response = await route.fetch();
          committed = response.ok();
          await route.abort();
        });
        await stats().getByLabel('Your message', { exact: true }).press('Control+Enter');
        await stats().getByRole('button', { name: 'Check if it sent', exact: true }).waitFor();
        await stats().getByRole('button', { name: 'Check if it sent', exact: true }).click();
        await stats().getByText(ownerMessage, { exact: true }).waitFor();
        expect(committed).toBe(true);
        expect(await q('SELECT count(*)::int AS count FROM conversation_messages WHERE body=$1', [ownerMessage]))
          .toEqual([{ count: 1 }]);
        record('Lost send response recovered the original saved message exactly once');

        // Isolate the dropped read from the mark-as-read refresh that follows an incoming message.
        const ownerDraft = stats().getByLabel('Your message', { exact: true });
        const draftAfterReconnect = 'Draft stays visible during a retry';
        await ownerDraft.fill(draftAfterReconnect);
        let attempts = 0;
        let allowRetry!: () => void;
        const retryGate = new Promise<void>(resolve => { allowRetry = resolve; });
        const historyRoute = '**/api/conversations/history';
        await owner.route(historyRoute, async (route: { abort(): Promise<void>; continue(): Promise<void> }) => {
          attempts += 1;
          if (attempts === 1) await route.abort();
          else { await retryGate; await route.continue(); }
        });
        try {
          await owner.evaluate(() => window.dispatchEvent(new Event('focus')));
          await expect.poll(() => attempts, { timeout: 6000 }).toBeGreaterThan(0);
          const reconnecting = stats().getByText('Reconnecting to messages…', { exact: true });
          await reconnecting.waitFor({ timeout: 6000 });
          expect(await stats().getByText(ownerMessage, { exact: true }).isVisible()).toBe(true);
          expect(await ownerDraft.inputValue()).toBe(draftAfterReconnect);
          allowRetry();
          await reconnecting.waitFor({ state: 'hidden' });
          expect(attempts).toBeGreaterThan(1);
          expect(await ownerDraft.inputValue()).toBe(draftAfterReconnect);
          await ownerDraft.fill('');
        } finally {
          allowRetry();
          await owner.unroute(historyRoute);
        }
        record('A failed refresh kept the open group and its unsent draft until the retry succeeded');

        const employee = await login('TM-ALEX', 390);
        await employee.goto(origin + '/app/more');
        await employee.locator('a[href="/app/team-messages"]:visible').first().click();
        await employee.waitForURL(origin + '/app/team-messages');
        const mobile = employee.locator('.tm-page');
        await mobile.getByRole('button', { name: new RegExp(thread) }).click();
        await mobile.getByText(ownerMessage, { exact: true }).waitFor();
        // Opening the thread at its newest messages marks it read in the background.
        await expect.poll(async () => ((await q("SELECT m.read_through::int AS through FROM conversation_members m JOIN conversations c ON c.workspace_id=m.workspace_id AND c.id=m.conversation_id WHERE m.employee_id='TM-ALEX' AND m.ended_at IS NULL AND c.title=$1", [thread]))[0] as { through?: number } | undefined)?.through, { timeout: 15000 }).toBeGreaterThan(0);
        const reply = 'I will check before opening · ' + engine;
        const replyField = mobile.getByLabel('Your message', { exact: true });
        await replyField.fill(reply);
        await replyField.press('Control+Enter');
        await mobile.getByText(reply, { exact: true }).waitFor();
        expect(await employee.evaluate(() => document.activeElement?.id)).toBe('team-reply');
        await owner.bringToFront();
        await stats().getByText(reply, { exact: true }).waitFor({ timeout: 25000 });
        record('Employee found messages from More, the thread was marked read on opening, and the Employee replied to the Owner');

        const history = stats().getByRole('list', { name: 'Message history', exact: true });
        const longMessage = Array.from({ length: 32 }, (_, index) => `History fixture line ${index + 1}`).join('\n');
        const ownerReply = stats().getByLabel('Your message', { exact: true });
        const historySend = owner.waitForRequest((request: { url(): string; postDataJSON(): { kind?: string } | null }) =>
          request.url().endsWith('/api/conversations/commands') && request.postDataJSON()?.kind === 'SEND');
        await ownerReply.fill(longMessage);
        await ownerReply.press('Control+Enter');
        const { conversationId } = (await historySend).postDataJSON();
        await history.getByText('History fixture line 32', { exact: false }).waitFor();
        await expect.poll(() => history.evaluate((element: HTMLElement) => element.scrollTop)).toBeGreaterThan(48);
        await history.evaluate((element: HTMLElement) => { element.scrollTop = 0; });
        const newMessage = 'Arrived while reading earlier messages · ' + engine;
        const sent = await employee.evaluate(async ({ conversationId, newMessage }: { conversationId: string; newMessage: string }) => {
          const post = (path: string, data: unknown) => fetch(path, {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nevora-Conversation': '1' },
            body: JSON.stringify(data),
          });
          const inbox = await post('/api/conversations/query', { kind: 'INBOX', cursor: null, archived: false });
          const { authority, conversations } = await inbox.json();
          const conversation = conversations.find((item: { id: string }) => item.id === conversationId);
          if (!conversation) return 'conversation_unavailable';
          const response = await post('/api/conversations/commands', {
            kind: 'SEND', authority, conversationId, membershipEpoch: conversation.membershipEpoch,
            expectedRevision: conversation.revision, operationId: crypto.randomUUID(), messageId: crypto.randomUUID(), body: newMessage,
          });
          return (await response.json()).status;
        }, { conversationId, newMessage });
        expect(sent).toBe('committed');
        await owner.evaluate(() => window.dispatchEvent(new Event('focus')));
        const showNew = stats().getByRole('button', { name: 'New messages ↓', exact: true });
        await showNew.waitFor();
        expect(await history.getByText(newMessage, { exact: true }).count()).toBe(0);
        expect(await history.evaluate((element: HTMLElement) => element.scrollTop)).toBe(0);
        await showNew.focus();
        await owner.keyboard.press('Enter');
        await history.getByText(newMessage, { exact: true }).waitFor();
        await expect.poll(() => history.evaluate((element: HTMLElement) => document.activeElement === element)).toBe(true);
        record('Incoming messages preserve the reading position until the Owner reveals them with the keyboard');

        for (const width of [320, 390, 768, 1440]) {
          await employee.setViewportSize({ width, height: 910 });
          expect(await mobile.evaluate((node: HTMLElement) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
          const send = mobile.getByRole('button', { name: 'Send message', exact: true });
          expect(await send.evaluate((node: HTMLElement) => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
        }
        await employee.setViewportSize({ width: 320, height: 910 });
        await employee.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
        expect(await mobile.evaluate((node: HTMLElement) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
        const back = mobile.getByRole('link', { name: 'Back', exact: true });
        const actions = employee.locator('.mobile-header-actions:visible').first();
        const sx = await back.boundingBox();
        const ax = await actions.boundingBox();
        expect(sx).not.toBeNull();
        expect(ax).not.toBeNull();
        expect(sx!.x + sx!.width).toBeLessThanOrEqual(ax!.x + 1);
        await employee.screenshot({ path: resolve(evidence, engine + '-team-messages-mobile.png'), fullPage: false });
        await employee.evaluate(() => { document.documentElement.style.fontSize = ''; });
        await employee.setViewportSize({ width: 390, height: 910 });
        record('No panel overflow at 320, 390, 768 or 1440px, or at 320px with 200% text');

        if (engine === 'chromium') {
          await employee.addScriptTag({ path: browserRequire.resolve('axe-core/axe.min.js') });
          const violations = await employee.evaluate(async () => {
            const { axe } = window as unknown as { axe: { run(selector: string, options: unknown): Promise<{
              violations: { id: string; nodes: { target: string[] }[] }[];
            }> } };
            const { violations } = await axe.run('.tm-page', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
            return violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(node => node.target) }));
          });
          expect(violations).toEqual([]);
          record('Automated WCAG A and AA checks found no violations on the Team Messages thread');
        }

        // The hero's back link returns to the inbox in place.
        await mobile.getByRole('link', { name: 'Back', exact: true }).click();
        await mobile.getByRole('button', { name: 'New conversation', exact: true }).filter({ visible: true }).click();
        const colleague = mobile.getByRole('radio', { name: 'Fictional Owner', exact: true });
        await colleague.waitFor();
        expect(await mobile.getByRole('radio', { name: 'Group', exact: true }).count()).toBe(0);
        await colleague.check();
        await mobile.getByRole('button', { name: 'Start conversation', exact: true }).click();
        await mobile.getByRole('heading', { name: 'Fictional Owner', exact: true }).waitFor();
        const direct = 'I can cover the counter · ' + engine;
        await mobile.getByLabel('Your message', { exact: true }).fill(direct);
        await mobile.getByRole('button', { name: 'Send message', exact: true }).click();
        await mobile.getByText(direct, { exact: true }).waitFor();
        record('Employee started a private one-to-one conversation and sent a message');

        const outside = await login('TM-SAM', 390);
        await outside.goto(origin + '/app/team-messages');
        await outside.getByText('No conversations yet', { exact: true }).waitFor();
        expect(await outside.getByText(ownerMessage, { exact: true }).count()).toBe(0);
        record('The other location did not receive the group conversation');
        await q("INSERT INTO user_language_preferences(employee_id,language) VALUES('TM-SAM','es')");
        await outside.reload();
        await outside.getByRole('heading', { name: 'Mensajes del equipo', exact: true }).waitFor();
        await outside.getByRole('button', { name: 'Nueva conversación', exact: true }).filter({ visible: true }).click();
        await outside.getByLabel('Localidad', { exact: true }).waitFor();
        expect(await outside.locator('.tm-page').getAttribute('lang')).toBe('es');
        record('Spanish preference localized the inbox and new conversation on mobile');
      } finally {
        await browser.close();
      }
    }
  } finally {
    try {
      await writeFile(resolve(evidence, 'team-messages-browser.json'), JSON.stringify(checks, null, 2) + '\n');
    } finally {
      try { await proxy?.close(); } finally { await app.close(); }
    }
  }
});
