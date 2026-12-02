import { createHash, randomUUID } from 'node:crypto';
import { expect, it, rs } from '@rstest/core';
import { Client } from 'pg';
import { canonicalCompanyManifest, installCompanyBase, insertOwnerProfile } from '../../lib/company-bootstrap/server';
import { communicationDevelopmentAllowedSql, communicationIntentAllowedSql } from '../../lib/communications/sql';
import { communicationAuthority, executeCommunicationCommand, previewCommunicationAudience, readCommunication } from '../../lib/communications/service.server';
import { executeConversationCommand, readConversations } from '../../lib/conversations/service.server';
import { readActivePresentation } from '../../lib/workspace-presentation/service';
import type { CommunicationDraft } from '../../lib/communications/types';
import type { SessionMutationProof } from '../../lib/shift-changes/types';
import { createDisposableFuelCommunicationsPreviewDatabase, createDisposableFoundationDatabase } from './local-postgres';

const fuelWorkspaceId = 'e0705dd9-1cf1-44c3-95ee-a6f607982b36';
const session = 'a'.repeat(64);
const actor = (id: string, role: SessionMutationProof['employee']['role'], location: string, token: string): SessionMutationProof => ({
  employee: { id, role, firstName: 'Fictional', lastName: id, primaryLocationId: location },
  sessionTokenHash: token,
});
const owner = actor('preview-owner', 'OWNER', 'loc-fuel', session);
const member = actor('preview-member', 'EMPLOYEE', 'loc-fuel', 'b'.repeat(64));
const outsider = actor('other-site-worker', 'EMPLOYEE', 'loc-other', 'c'.repeat(64));

function simulatePreviewEnvironment() {
  const endpoint = 'ep-raspy-water-bc43f4oj.c-16.us-east-1.aws.neon.tech';
  const settings = {
    VERCEL_ENV: 'preview',
    VERCEL_PROJECT_ID: 'prj_gGWZI2AJQoCXuvxCZhU67JHeToCK',
    VERCEL_GIT_COMMIT_REF: 'nevora-fuel-demo',
    NEVORA_WORKSPACE_MODE: 'single_company',
    NEVORA_FUEL_COMMUNICATIONS_PREVIEW: '1',
    DATABASE_URL: 'postgresql://fictional@' + endpoint + '/fuel_demo_20261201',
    NEVORA_APP_DATABASE_URL: 'postgresql://fictional@' + endpoint + '/fuel_demo_20261201',
  };
  // The supplied executor keeps all application SQL on the owned loopback.
  for (const [key, value] of Object.entries(settings)) rs.stubEnv(key, value);
}

async function createFixture(client: Client) {
  await client.query('BEGIN');
  const manifest = await canonicalCompanyManifest();
  await installCompanyBase(client, manifest, {
    workspaceId: fuelWorkspaceId,
    name: 'Fictional Fuel',
    timeZone: 'America/Puerto_Rico',
    locationId: 'loc-fuel',
    locationName: 'Fuel #2',
    locationShortName: 'Fuel #2',
    locationKey: 'fuel-preview-site',
  });
  await insertOwnerProfile(client, {
    id: 'preview-owner', firstName: 'Fictional', lastName: 'Owner', phone: '7875550100', email: null,
  }, 'loc-fuel', ['loc-fuel'], { active: true });
  await client.query(
    "INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES($1,'preview-owner',now()+interval '1 day')",
    [session],
  );
  for (const migration of manifest.final.slice(0, -1)) await client.query(migration.body);
  await client.query('COMMIT');
  return manifest.final.at(-1)!;
}

function directCommand(client: Client, operationId: string, conversationId: string, peerId = 'preview-member') {
  const command = { kind: 'CREATE_DIRECT', operationId, conversationId, locationId: 'loc-fuel', peerId, context: null };
  const hash = createHash('sha256').update(JSON.stringify(command)).digest('hex');
  return client.query(
    "SELECT conversation_apply($1, 'preview-owner', $2, $3::jsonb, $4) AS result",
    [fuelWorkspaceId, session, JSON.stringify(command), hash],
  );
}

it('requires operator approval to create a Fuel conversation, retains replay and revokes access when approval is removed', async () => {
  const database = await createDisposableFuelCommunicationsPreviewDatabase();
  const client = new Client({ connectionString: database.connectionString });
  const appRole = 'nv_app_' + randomUUID().replaceAll('-', '').slice(0, 24);
  const workerRole = 'nv_worker_' + randomUUID().replaceAll('-', '').slice(0, 24);
  try {
    await client.connect();
    const migration = await createFixture(client);
    const operationId = randomUUID();
    const conversationId = randomUUID();
    await expect(directCommand(client, operationId, conversationId)).rejects.toThrow('conversation_activation_held');
    await client.query(`CREATE ROLE ${appRole} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
      CREATE ROLE ${workerRole} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    await client.query("INSERT INTO onboarding_runtime_roles(kind,login_role) VALUES('APP',$1),('WORKER',$2)", [appRole, workerRole]);
    await client.query(migration.body);
    expect((await client.query(`SELECT ${communicationDevelopmentAllowedSql()} AS local,
      public.nevora_fuel_communications_preview($1) AS eligible`, [fuelWorkspaceId])).rows)
      .toEqual([{ local: false, eligible: false }]);
    await expect(directCommand(client, operationId, conversationId)).rejects.toThrow('conversation_activation_held');

    await client.query('INSERT INTO nevora_fuel_communications_preview_approval(workspace_id) VALUES($1)', [fuelWorkspaceId]);
    expect((await client.query(`SELECT public.nevora_fuel_communications_preview($1) AS fuel,
      public.nevora_fuel_communications_preview(NULL) AS singleton,
      public.nevora_fuel_communications_preview('another-workspace') AS other`, [fuelWorkspaceId])).rows)
      .toEqual([{ fuel: true, singleton: true, other: false }]);
    const rights = (await client.query(`SELECT
      has_function_privilege($1,'public.nevora_fuel_communications_preview(text)','EXECUTE') AS app_can_check,
      has_function_privilege($2,'public.nevora_fuel_communications_preview(text)','EXECUTE') AS worker_can_check,
      has_table_privilege($1,'public.nevora_fuel_communications_preview_approval','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS app_table_access
    `, [appRole, workerRole])).rows;
    expect(rights).toEqual([{ app_can_check: true, worker_can_check: false, app_table_access: false }]);

    await client.query(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id)
      VALUES('preview-member','Fictional','Member','7875550101','EMPLOYEE','loc-fuel')`);
    await expect(directCommand(client, randomUUID(), randomUUID(), 'nonmember')).rejects.toThrow('conversation_denied');
    const committed = await directCommand(client, operationId, conversationId);
    expect(committed.rows[0]?.result).toMatchObject({ status: 'committed', conversationId });
    expect((await directCommand(client, operationId, conversationId)).rows).toEqual(committed.rows);

    await client.query(
      "INSERT INTO locations(id,workspace_id,clocker_key,name,short_name) VALUES('loc-other',$1,'second-site','Fuel #110','Fuel #110')",
      [fuelWorkspaceId],
    );
    await client.query(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id)
      VALUES('other-site-worker','Fictional','Other','7875550102','EMPLOYEE','loc-other')`);
    for (const p of [member, outsider]) {
      await client.query(
        "INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES($1,$2,now()+interval '1 day')",
        [p.sessionTokenHash, p.employee.id],
      );
    }
    expect((await readActivePresentation(fuelWorkspaceId, database.executor)).modules.updates).toBe(false);
    simulatePreviewEnvironment();
    expect((await readActivePresentation(fuelWorkspaceId, database.executor)).modules.updates).toBe(true);
    const inbox = await readConversations(member, { kind: 'INBOX', cursor: null, archived: false }, database.executor);
    expect(inbox).toMatchObject({ state: 'ready', conversations: [{ id: conversationId }] });
    if (inbox.state !== 'ready' || inbox.kind !== 'INBOX') throw new Error('Missing conversation inbox');
    const thread = inbox.conversations[0];
    const reply = {
      kind: 'SEND' as const, operationId: randomUUID(), authority: inbox.authority, conversationId,
      membershipEpoch: thread.membershipEpoch, expectedRevision: thread.revision,
      messageId: randomUUID(), body: 'I will check the receiving area before opening.',
    };
    const replyReceipt = await executeConversationCommand(member, reply, database.executor);
    expect(replyReceipt).toMatchObject({ status: 'committed', sequence: '1' });
    expect(await executeConversationCommand(member, reply, database.executor)).toEqual(replyReceipt);
    expect((await client.query('SELECT count(*)::int AS count FROM conversation_messages')).rows).toEqual([{ count: 1 }]);

    const draft: CommunicationDraft = {
      type: 'LOCATION_ANNOUNCEMENT',
      scope: { kind: 'LOCATION', locationId: 'loc-fuel' },
      title: 'Tuesday delivery',
      body: 'Please clear the receiving area before opening.',
      acknowledgement: 'REQUIRED',
      expiresAt: null,
    };
    const preview = await previewCommunicationAudience(owner, draft, database.executor);
    expect(preview).toMatchObject({ state: 'ready', count: 1 });
    if (preview.state !== 'ready') throw new Error('Missing announcement preview');
    const published = await executeCommunicationCommand(owner, {
      kind: 'PUBLISH', operationId: randomUUID(), authority: preview.authority, draft, audienceFingerprint: preview.fingerprint,
    }, database.executor);
    expect(published).toMatchObject({ status: 'committed' });
    if (published.status !== 'committed') throw new Error('Missing announcement receipt');
    const received = await readCommunication(member, published.id, database.executor);
    expect(received).toMatchObject({ state: 'ready', title: draft.title, ownAcknowledgedAt: null });
    expect(await readCommunication(outsider, published.id, database.executor)).toMatchObject({ state: 'unauthorized' });
    if (received.state !== 'ready') throw new Error('Missing announcement');
    expect(await executeCommunicationCommand(member, {
      kind: 'ACKNOWLEDGE', operationId: randomUUID(), authority: communicationAuthority(member),
      communicationId: published.id, expectedRevisionId: published.version, contentHash: received.contentHash,
    }, database.executor)).toMatchObject({ status: 'committed' });
    expect(await readCommunication(owner, published.id, database.executor)).toMatchObject({
      state: 'ready', management: { recipients: [{ employeeId: member.employee.id, acknowledgedAt: expect.any(String) }] },
    });
    expect((await client.query(`SELECT ${communicationIntentAllowedSql()} AS may_dispatch
      FROM notifications n WHERE n.source_kind = 'COMMUNICATION'`)).rows).toEqual([{ may_dispatch: false }]);

    await client.query('DELETE FROM nevora_fuel_communications_preview_approval WHERE workspace_id=$1', [fuelWorkspaceId]);
    expect((await readActivePresentation(fuelWorkspaceId, database.executor)).modules.updates).toBe(false);
    await expect(directCommand(client, operationId, conversationId)).rejects.toThrow('conversation_activation_held');
    expect((await client.query('SELECT count(*)::int AS count FROM conversations')).rows).toEqual([{ count: 1 }]);
  } finally {
    rs.unstubAllEnvs();
    await client.end();
    await database.dispose();
  }
});

it('keeps the hosted check closed on another database even with an approval row', async () => {
  const database = await createDisposableFoundationDatabase({ mode: 'empty' });
  const client = new Client({ connectionString: database.connectionString });
  try {
    await client.connect();
    const migration = await createFixture(client);
    await client.query(migration.body);
    await client.query('INSERT INTO nevora_fuel_communications_preview_approval(workspace_id) VALUES($1)', [fuelWorkspaceId]);
    expect((await client.query('SELECT public.nevora_fuel_communications_preview($1) AS permitted', [fuelWorkspaceId])).rows)
      .toEqual([{ permitted: false }]);
  } finally {
    await client.end();
    await database.dispose();
  }
});
