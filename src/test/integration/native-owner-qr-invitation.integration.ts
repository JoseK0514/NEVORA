import {it,expect,rs} from '@rstest/core';
import {randomBytes,randomUUID} from 'node:crypto';
import {companyAccessFixture} from './company-access-fixture';
import type {AccountEmail} from '../../lib/auth/account-email-copy';
rs.mock('server-only',()=>({}));
import {issueOrRevokeInvitation,readInvitationStatus,invitationProofDigest,invitationEmailFingerprint} from '../../lib/auth/invitations/service.server';
import {issueInvitationQr,QR_INVITATION_MINUTES} from '../../lib/auth/invitations/qr.server';
import {sendQrActivationNotices} from '../../lib/auth/invitations/qr-notice.server';
import {claimInvitation} from '../../lib/auth/invitations/claim.server';
import * as runtimeConfig from '../../lib/workspace-routing/runtime-config.server';
import type {SessionMutationProof} from '../../lib/shift-changes/types';

// Invite by QR code (Jose, Dec 7, 2026: "A, 15-minute QR"; migration 0105), on owned, disposable PostgreSQL databases
// with fictional people. The link's origin is a stand-in, the notice goes to an in-memory mailbox, and no email is sent.
// A bearer is never printed: assertions compare it, they don't show it.
type Fixture=Awaited<ReturnType<typeof companyAccessFixture>>;
const origin='https://qa.example.invalid';
const password='Fictional password 123!';
const channel={origin};

async function ready(f:Fixture,employeeId='target'){
 const s=await readInvitationStatus(f.owner,employeeId,f.db.executor);
 if(s.state!=='ready')throw Error('Expected a ready invitation status');
 return s;
}
async function issueCommand(f:Fixture,employeeId='target'){
 const s=await ready(f,employeeId);
 return {action:'ISSUE' as const,operationId:randomUUID(),expectedEmployeeVersion:s.employeeVersion,expectedInvitationRevision:s.invitationRevision};
}
/** The bearer from a link (single company mode: the fragment carries it unsealed). Never printed. */
function bearerOf(link:string|null):string{
 expect(link?.startsWith(origin+'/activate#proof=')).toBe(true);
 return link!.slice((origin+'/activate#proof=').length);
}
/** Every row the invitation work writes, as text, to check that a bearer is stored nowhere. */
async function storedText(f:Fixture){
 const tables=['company_invitations','company_invitation_events','company_invitation_delivery_events','company_access_operations',
  'company_invitation_issue_counters','company_invitation_claim_counters','company_invitation_qr_issues','company_invitation_qr_notices'];
 let text='';
 for(const table of tables)text+=(await f.q<{t:string|null}>(`SELECT string_agg(x::text,'|') AS t FROM ${table} x`))[0]?.t??'';
 return text;
}
async function counts(f:Fixture){
 return (await f.q(`SELECT (SELECT count(*)::int FROM company_invitations) AS invitations,(SELECT count(*)::int FROM company_access_operations) AS operations,
  (SELECT count(*)::int FROM company_invitation_issue_counters) AS counters,(SELECT count(*)::int FROM company_invitation_qr_issues) AS qr`))[0];
}
function quietRuntime(){
 // No account email in the runtime environment: the activation's own send attempt finds no channel and leaves the
 // notice queued, so the test sends it through the stand-in mailbox below.
 rs.spyOn(runtimeConfig,'workspaceRuntimeEnvironment').mockResolvedValue({});
}

it('issues for exactly 15 minutes, shows the link once, works once and queues the activation notice',async()=>{
 const f=await companyAccessFixture();
 try{
  quietRuntime();
  const command=await issueCommand(f);
  const issued=await issueInvitationQr(f.owner,'target',command,channel,f.db.executor);
  if(issued.state!=='issued')throw Error('Expected a QR invitation');
  const bearer=bearerOf(issued.link);
  expect(bearer).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const [row]=await f.q<{lifetime:string;digest:string;matches:boolean}>(`SELECT (expires_at-issued_at)::text AS lifetime,proof_digest AS digest,
   to_char(expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')=$1 AS matches FROM company_invitations WHERE employee_id='target'`,[issued.expiresAt]);
  expect(QR_INVITATION_MINUTES).toBe(15);
  expect(row).toEqual({lifetime:'00:15:00',digest:invitationProofDigest(bearer),matches:true});
  // Only the digest is stored: the bearer appears in no row.
  expect((await storedText(f)).includes(bearer)).toBe(false);
  // The truthful delivery state, on the status and on the operation receipt.
  expect(await readInvitationStatus(f.owner,'target',f.db.executor)).toMatchObject({state:'ready',invitation:{state:'ISSUED'},delivery:'SHOWN_IN_PERSON'});
  expect((await f.q<{d:string}>("SELECT receipt->>'delivery' AS d FROM company_access_operations"))[0].d).toBe('SHOWN_IN_PERSON');
  expect((await f.q('SELECT employee_id,issuer_employee_id FROM company_invitation_qr_issues'))).toEqual([{employee_id:'target',issuer_employee_id:'owner'}]);
  // A replay of the same operation never shows the link again.
  expect(await issueInvitationQr(f.owner,'target',command,channel,f.db.executor)).toEqual({state:'issued',link:null,expiresAt:issued.expiresAt});
  expect(await counts(f)).toMatchObject({invitations:1,operations:1,qr:1});
  expect(await f.q('SELECT count(*)::int n FROM company_invitation_qr_notices')).toEqual([{n:0}]);
  // It works once.
  expect(await claimInvitation(bearer,password,f.db.executor)).toEqual({state:'activated',employeeId:'target'});
  expect((await claimInvitation(bearer,password,f.db.executor)).state).toBe('invalid');
  expect(await f.q("SELECT count(*)::int n FROM employee_credentials WHERE employee_id='target'")).toEqual([{n:1}]);
  // The activation queued the notice in its own transaction; no channel was available, so it waits.
  expect(await f.q('SELECT employee_id,state,attempts FROM company_invitation_qr_notices')).toEqual([{employee_id:'target',state:'QUEUED',attempts:0}]);
  const mailbox:{email:string;message:AccountEmail}[]=[];
  const stand={origin,async send(email:string,message:AccountEmail){mailbox.push({email,message});}};
  expect(await sendQrActivationNotices({channel:stand,executor:f.db.executor})).toBe(1);
  expect(mailbox.map(m=>m.email)).toEqual(['target@example.invalid']);
  expect(mailbox[0].message.subject).toContain('NEVORA');
  expect(mailbox[0].message.text.includes(bearer)).toBe(false);
  expect(await f.q('SELECT state,attempts,completed_at IS NOT NULL AS done FROM company_invitation_qr_notices')).toEqual([{state:'PROVIDER_ACCEPTED',attempts:1,done:true}]);
  // Sent once: a later sweep finds nothing to send.
  expect(await sendQrActivationNotices({channel:stand,executor:f.db.executor})).toBe(0);
  expect(mailbox).toHaveLength(1);
  // An activated person can't be issued another QR.
  const after=await ready(f);
  expect(after.invitation?.state).toBe('CONSUMED');
  expect((await issueInvitationQr(f.owner,'target',{action:'ISSUE',operationId:randomUUID(),expectedEmployeeVersion:after.employeeVersion,expectedInvitationRevision:after.invitationRevision},channel,f.db.executor)).state).toBe('invalid');
  expect((await storedText(f)).includes(bearer)).toBe(false);
 }finally{rs.restoreAllMocks();await f.db.dispose();}
});

it('retires the earlier link, emailed or QR, and stops at the issue limit shared with email invitations',async()=>{
 const f=await companyAccessFixture();
 try{
  quietRuntime();
  const emailed:string[]=[];
  const saved=await issueOrRevokeInvitation(f.owner,'target',await issueCommand(f),{async send(v){emailed.push(v.proof);return {providerAccepted:true};}},f.db.executor);
  expect(saved.state).toBe('saved');expect(emailed).toHaveLength(1);
  const first=await issueInvitationQr(f.owner,'target',await issueCommand(f),channel,f.db.executor);
  if(first.state!=='issued')throw Error('Expected the first QR');
  expect(await f.q("SELECT retired_reason FROM company_invitations WHERE employee_id='target' ORDER BY revision")).toEqual([{retired_reason:'REISSUED'},{retired_reason:null}]);
  const second=await issueInvitationQr(f.owner,'target',await issueCommand(f),channel,f.db.executor);
  if(second.state!=='issued')throw Error('Expected the second QR');
  expect(await f.q("SELECT retired_reason FROM company_invitations WHERE employee_id='target' ORDER BY revision")).toEqual([{retired_reason:'REISSUED'},{retired_reason:'REISSUED'},{retired_reason:null}]);
  // Three issues for this person in this 15-minute window: the fourth, by email or QR, waits.
  const before=await counts(f);
  const limited=await issueInvitationQr(f.owner,'target',await issueCommand(f),channel,f.db.executor);
  expect(limited.state).toBe('limited');
  if(limited.state==='limited'){expect(limited.retryAfterMs).toBeGreaterThan(0);expect(limited.retryAfterMs).toBeLessThanOrEqual(15*60*1000);}
  expect((await issueOrRevokeInvitation(f.owner,'target',await issueCommand(f),{async send(){throw Error('not sent');}},f.db.executor)).state).toBe('limited');
  expect(await counts(f)).toEqual(before);
  // The emailed link and the first QR no longer work; the newest one does.
  expect((await claimInvitation(emailed[0],password,f.db.executor)).state).toBe('invalid');
  expect((await claimInvitation(bearerOf(first.link),password,f.db.executor)).state).toBe('invalid');
  expect((await claimInvitation(bearerOf(second.link),password,f.db.executor)).state).toBe('activated');
  expect(await f.q('SELECT count(*)::int n FROM company_invitation_qr_notices')).toEqual([{n:1}]);
 }finally{rs.restoreAllMocks();await f.db.dispose();}
});

it('refuses an expired QR and queues no notice',async()=>{
 const f=await companyAccessFixture();
 try{
  quietRuntime();
  const s=await ready(f),bearer=randomBytes(32).toString('base64url'),id=randomUUID();
  const [w]=await f.q<{id:string;generation:string}>("SELECT w.id,v.generation FROM workspaces w JOIN operational_subject_versions v ON v.workspace_id=w.id AND v.employee_id='owner'");
  // Issued 16 minutes ago for 15: expired a minute ago.
  await f.q(`INSERT INTO company_invitations(workspace_id,id,employee_id,revision,target_version,email_fingerprint,issuer_employee_id,issuer_generation,proof_digest,issued_at,expires_at)
   VALUES($1,$2,'target',$3,$4,$5,'owner',$6,$7,clock_timestamp()-interval '16 minutes',clock_timestamp()-interval '1 minute')`,
   [w.id,id,s.invitationRevision+1,s.employeeVersion,invitationEmailFingerprint('target@example.invalid'),w.generation,invitationProofDigest(bearer)]);
  await f.q("INSERT INTO company_invitation_qr_issues(workspace_id,invitation_id,employee_id,issuer_employee_id) VALUES($1,$2,'target','owner')",[w.id,id]);
  expect(await readInvitationStatus(f.owner,'target',f.db.executor)).toMatchObject({state:'ready',invitation:{state:'EXPIRED'},delivery:'SHOWN_IN_PERSON'});
  expect((await claimInvitation(bearer,password,f.db.executor)).state).toBe('invalid');
  expect(await f.q("SELECT count(*)::int n FROM employee_credentials WHERE employee_id='target'")).toEqual([{n:0}]);
  expect(await f.q('SELECT count(*)::int n FROM company_invitation_qr_notices')).toEqual([{n:0}]);
  // The record of where it went is append-only.
  await expect(f.q('DELETE FROM company_invitation_qr_issues')).rejects.toThrow();
 }finally{rs.restoreAllMocks();await f.db.dispose();}
});

it("refuses another company's Owner, a Manager, and a company that can't send the notice, without writing",async()=>{
 // Two companies, each in its own database as in production; the test runs one database at a time.
 // Company B: its own Owner and person, with ids and a session company A has never seen. B's Owner can invite in B.
 const ownerB:SessionMutationProof={employee:{id:'owner-b',firstName:'Owner',lastName:'B',role:'OWNER',primaryLocationId:'loc-1'},sessionTokenHash:'c'.repeat(64)};
 const b=await companyAccessFixture();
 try{
  quietRuntime();
  await b.q(`INSERT INTO employees(id,first_name,last_name,phone,email,role,primary_location_id) VALUES
   ('owner-b','Owner','B','555011','owner-b@example.invalid','OWNER','loc-1'),('person-b','Person','B','555012','person-b@example.invalid','EMPLOYEE','loc-1');
   INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('c',64),'owner-b',clock_timestamp()+interval '1 hour')`);
  const s=await readInvitationStatus(ownerB,'person-b',b.db.executor);
  if(s.state!=='ready')throw Error('Expected company B to be ready');
  expect((await issueInvitationQr(ownerB,'person-b',{action:'ISSUE',operationId:randomUUID(),expectedEmployeeVersion:s.employeeVersion,expectedInvitationRevision:s.invitationRevision},channel,b.db.executor)).state).toBe('issued');
 }finally{rs.restoreAllMocks();await b.db.dispose();}
 const a=await companyAccessFixture();
 try{
  quietRuntime();
  const before=await counts(a),command=await issueCommand(a);
  // B's Owner against A's person, and A's Owner against B's person.
  expect((await issueInvitationQr(ownerB,'target',command,channel,a.db.executor)).state).toBe('unavailable');
  expect((await issueInvitationQr(a.owner,'person-b',{...command,operationId:randomUUID()},channel,a.db.executor)).state).toBe('unavailable');
  // A Manager can't invite.
  expect((await issueInvitationQr(a.manager,'target',{...command,operationId:randomUUID()},channel,a.db.executor)).state).toBe('unavailable');
  // No account email for this company: no QR, since the activation notice couldn't go out.
  expect(await issueInvitationQr(a.owner,'target',{...command,operationId:randomUUID()},null,a.db.executor)).toEqual({state:'unavailable',reason:'delivery_unavailable'});
  expect(await counts(a)).toEqual(before);
  // The same command from A's own Owner works.
  expect((await issueInvitationQr(a.owner,'target',command,channel,a.db.executor)).state).toBe('issued');
 }finally{rs.restoreAllMocks();await a.db.dispose();}
});
