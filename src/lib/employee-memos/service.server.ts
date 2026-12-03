import 'server-only';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { AuthLang } from '../auth-copy';
import type { SessionMutationProof } from '../shift-changes/types';
import type { SqlExecutor, SqlStatement } from '../notifications/types';
import { neonNotificationExecutor } from '../data/sql-executor';
import { getWorkspace } from '../data/workspaces';
import {firstReleaseEnabled} from '../first-release';
import { isManagementAuthorizationError, managementSessionCheck } from '../data/management-session';
import { mutationTransaction } from '../data/transaction-composition';
import { starterMemoTemplates, type MemoAction, type MemoDetail, type MemoDirectoryPerson, type MemoResult, type MemoSummary, type MemoTemplate } from './model';

export const employeeMemosEnabled = () => !firstReleaseEnabled() && process.env.NEVORA_EMPLOYEE_MEMOS_ENABLED === '1';
const recipientRoles = ['EMPLOYEE', 'LEAD'] as const;
const personLabel = "btrim(concat_ws(' ',e.first_name,e.last_name))";
const normalize = (sql: string) => "lower(translate(normalize(" + sql + "),'áéíóúüñàèìòùÁÉÍÓÚÜÑÀÈÌÒÙ','aeiouunaeiouAEIOUUNAEIOU'))";

type MemoReadMode = 'attention' | 'all' | 'drafts' | 'history' | 'employee' | 'employee-open';
const pageSize = 30;
type ViewIntent = { action: MemoAction; id: string; revision: number; operation: string };
export function createMemoIntent(proof: SessionMutationProof, action: MemoAction, id = '', revision = 0) {
  const intent = { action, id, revision, operation: randomUUID() };
  return { ...intent, signature: signMemoIntent(proof, intent) };
}
function signMemoIntent(proof: SessionMutationProof, { action, id, revision, operation }: ViewIntent) {
  return createHmac('sha256', Buffer.from(proof.sessionTokenHash, 'hex'))
    .update(JSON.stringify(['nevora-employee-memos-v1', action, id, revision, operation])).digest('hex');
}
export function checkMemoIntent(proof: SessionMutationProof, intent: ViewIntent & { signature: string }) {
  return /^[a-f0-9]{64}$/.test(intent.signature) &&
    timingSafeEqual(Buffer.from(intent.signature, 'hex'), Buffer.from(signMemoIntent(proof, intent), 'hex'));
}

/** Read within the bound company. Employee calls always apply their own ID inside SQL. */
async function memoRead<T>(proof: SessionMutationProof, owner: boolean, build: (workspace: string, zone: string) => SqlStatement,
  executor: SqlExecutor) {
  const workspace = await getWorkspace(executor);
  if (owner ? proof.employee.role !== 'OWNER' : !recipientRoles.some(role => role === proof.employee.role)) {
    return { rows: [] as T[], zone: workspace.timeZone };
  }
  const roles = owner ? ['OWNER'] as const : recipientRoles;
  const membership: SqlStatement = {
    text: `SELECT (CASE WHEN EXISTS(SELECT 1 FROM employees e JOIN locations l ON l.id=e.primary_location_id
      JOIN workspaces w ON w.id=l.workspace_id WHERE e.id=$1 AND w.id=$2 AND w.singleton AND w.active AND w.time_zone=$3)
      THEN '1' ELSE 'management_authorization' END)::integer`,
    values: [proof.employee.id, workspace.id, workspace.timeZone],
  };
  const session = managementSessionCheck(proof, proof.employee.id, roles);
  try {
    const [, , rows] = await executor.transaction([membership, session, build(workspace.id, workspace.timeZone), session, membership]);
    return { rows: rows as T[], zone: workspace.timeZone };
  } catch (error) {
    if (isManagementAuthorizationError(error)) return { rows: [] as T[], zone: workspace.timeZone };
    throw error;
  }
}

const statuses = `m.id::text,m.revision,m.employee_id AS "employeeId",
  coalesce(m.recipient_name,${personLabel}) AS recipient,m.subject,coalesce(m.incident_date::text, '') AS "incidentDate",
  m.updated_at::text AS "updatedAt",m.issued_at::text AS "issuedAt",m.issued_zone AS "issuedZone",m.state,m.restricted,
  status.receipt,status.viewed,status.replaced,status."responseWaiting",status."reviewPending",
  coalesce(m.attendance_fingerprint<>attendance.fingerprint,false) AS "attendanceChanged"`;
const statusJoin = `CROSS JOIN LATERAL (SELECT
  max(kind) FILTER (WHERE kind IN ('acknowledged','declined')) AS receipt,
  count(*) FILTER(WHERE kind='viewed')>0 AS viewed,count(*) FILTER(WHERE kind='replaced')>0 AS replaced,
  coalesce(max(sequence) FILTER(WHERE kind='response'),0)>coalesce(max(sequence) FILTER(WHERE kind='reviewed'),0) AS "responseWaiting",
  coalesce(max(sequence) FILTER(WHERE kind IN ('response','declined')),0)>coalesce(max(sequence) FILTER(WHERE kind='reviewed'),0) AS "reviewPending",
  coalesce(max(sequence) FILTER(WHERE kind IN ('response','declined')),0)::text AS "reviewCursor"
  FROM employee_memo_events WHERE workspace_id=m.workspace_id AND memo_id=m.id) status`;
// Guard the function call itself. PostgreSQL can start a lateral function scan
// before it applies a WHERE filter, even when a memo has no attendance data.
const attendanceJoin = `LEFT JOIN LATERAL jsonb_to_record(
  CASE WHEN m.category='attendance' AND m.incident_date IS NOT NULL AND m.state IN ('draft','issued')
    THEN (SELECT jsonb_build_object('fingerprint', facts.fingerprint, 'blocked', facts.blocked)
      FROM public.nevora_employee_memo_attendance(m.workspace_id,m.employee_id,m.incident_date,coalesce(m.issued_zone,$2)) facts)
  END
) AS attendance(fingerprint text, blocked boolean) ON true`;

export async function listMemos(proof: SessionMutationProof, mode: MemoReadMode, input: { employee?: string; page?: number } = {},
  executor = neonNotificationExecutor()) {
  const own = mode === 'employee' || mode === 'employee-open';
  const where = {
    attention: "m.state='issued' AND (status.\"reviewPending\" OR m.attendance_fingerprint<>attendance.fingerprint)",
    all: "m.state IN ('issued','withdrawn')",
    drafts: "m.state='draft'",
    history: "m.employee_id=$3 AND m.state IN ('issued','withdrawn')",
    employee: "m.employee_id=$3 AND m.state IN ('issued','withdrawn') AND NOT m.restricted",
    'employee-open': "m.employee_id=$3 AND m.state='issued' AND NOT m.restricted AND status.receipt IS NULL",
  }[mode];
  const { rows, zone } = await memoRead<MemoSummary>(proof, !own, (workspace, timeZone) => ({
    text: `SELECT ${statuses} FROM employee_memos m JOIN employees e ON e.id=m.employee_id
      ${statusJoin} ${mode === 'attention' ? attendanceJoin : 'LEFT JOIN LATERAL (SELECT NULL::text AS fingerprint WHERE $2::text IS NOT NULL) attendance ON true'}
      WHERE m.workspace_id=$1 AND ($3::text IS NULL OR m.employee_id=$3) AND (${where})
      ORDER BY coalesce(m.issued_at,m.updated_at) DESC,m.id DESC LIMIT $4 OFFSET $5`,
    values: [workspace, timeZone, own ? proof.employee.id : mode === 'history' ? input.employee ?? '' : null, pageSize + 1, (input.page ?? 0) * pageSize],
  }), executor);
  return { rows: rows.slice(0, pageSize), more: rows.length > pageSize, zone };
}

export async function findMemoPeople(proof: SessionMutationProof, input: { search?: string; selected?: string; pick?: boolean; page?: number },
  executor = neonNotificationExecutor()) {
  const { rows } = await memoRead<MemoDirectoryPerson>(proof, true, workspace => ({
    text: `SELECT e.id,${personLabel} AS name,l.name AS location,e.role,e.active,h.count AS "historyCount",
      (count(*) OVER (PARTITION BY ${normalize(personLabel)}, ${normalize('l.name')}))>1 AS "sharedIdentity"
      FROM employees e JOIN locations l ON l.id=e.primary_location_id
      CROSS JOIN LATERAL (SELECT count(*)::int AS count FROM employee_memos m
        WHERE m.workspace_id=$1 AND m.employee_id=e.id AND m.issued_at IS NOT NULL) h
      WHERE l.workspace_id=$1 AND (e.role IN ('EMPLOYEE','LEAD') OR h.count>0)
      AND (NOT $4::boolean OR e.active AND e.role IN ('EMPLOYEE','LEAD'))
      AND ($2::text IS NULL OR strpos(${normalize(personLabel + "||' '||e.id||' '||l.name")},${normalize('$2::text')})>0)
      AND ($3::text IS NULL OR e.id=$3)
      ORDER BY (h.count>0) DESC,lower(e.last_name),lower(e.first_name),e.id LIMIT $5 OFFSET $6`,
    values: [workspace, input.search?.trim() || null, input.selected ?? null, input.pick ?? false, pageSize + 1, (input.page ?? 0) * pageSize],
  }), executor);
  return { people: rows.slice(0, pageSize), more: rows.length > pageSize };
}

export async function listMemoTemplates(proof: SessionMutationProof, lang: AuthLang, executor = neonNotificationExecutor()) {
  type Stored = MemoTemplate & { deleted: boolean };
  const { rows } = await memoRead<Stored>(proof, true, workspace => ({
    text: `SELECT id,revision,name,subject,category,facts,next_step AS "nextStep",deleted_at IS NOT NULL AS deleted
      FROM employee_memo_templates WHERE workspace_id=$1 ORDER BY lower(name),id`,
    values: [workspace],
  }), executor);
  if (proof.employee.role !== 'OWNER') return [];
  const shared = new Map(starterMemoTemplates(lang).map(template => [template.id, template]));
  for (const { deleted, ...template } of rows) {
    if (deleted) shared.delete(template.id);
    else shared.set(template.id, template);
  }
  return [...shared.values()];
}

export async function canReadEmployeeMemo(proof: SessionMutationProof, id: string, executor = neonNotificationExecutor()) {
  const { rows } = await memoRead<{ present: 1 }>(proof, false, workspace => ({
    text: `SELECT 1 AS present FROM employee_memos WHERE workspace_id=$1 AND id=$2
      AND employee_id=$3 AND issued_at IS NOT NULL AND NOT restricted`,
    values: [workspace, id, proof.employee.id],
  }), executor);
  return rows.length === 1;
}

export async function readMemo(proof: SessionMutationProof, id: string, owner: boolean, executor = neonNotificationExecutor()) {
  const { rows } = await memoRead<MemoDetail>(proof, owner, (workspace, zone) => ({
    text: `SELECT ${statuses},m.category,m.facts,m.expectation,m.next_step AS "nextStep",m.issuer_name AS issuer,
      coalesce(m.issued_zone,$2) AS zone,coalesce(m.issued_location,l.name) AS location,
      attendance.fingerprint AS "attendanceFingerprint",coalesce(attendance.blocked,false) AS "attendanceBlocked",status."reviewCursor",
      (SELECT old.id::text FROM employee_memos old WHERE old.workspace_id=m.workspace_id AND old.id=m.replaces_id
        AND ($4 OR NOT old.restricted)) AS replaces,
      (SELECT next.id::text FROM employee_memos next WHERE next.workspace_id=m.workspace_id AND next.replaces_id=m.id
        AND next.issued_at IS NOT NULL AND ($4 OR NOT next.restricted)) AS replacement,
      (SELECT next.id::text FROM employee_memos next WHERE $4 AND NOT m.restricted AND m.state='issued'
        AND next.workspace_id=m.workspace_id AND next.replaces_id=m.id AND next.state='draft') AS "replacementDraft",
      jsonb_build_object('id',e.id,'name',${personLabel},'location',l.name,'role',e.role,'active',e.active,'historyCount',0) AS person,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('kind',h.kind,'time',h.occurred_at,'name',h.actor_name,'note',h.note)
        ORDER BY h.sequence),'[]'::jsonb) FROM employee_memo_events h WHERE h.workspace_id=m.workspace_id AND h.memo_id=m.id
        AND ($4 OR h.kind NOT IN ('reviewed','restricted'))) AS events
      FROM employee_memos m JOIN employees e ON e.id=m.employee_id JOIN locations l ON l.id=e.primary_location_id AND l.workspace_id=m.workspace_id
      ${statusJoin} ${attendanceJoin} WHERE m.workspace_id=$1 AND m.id=$3
      AND (($4 AND m.state<>'discarded') OR (NOT $4 AND m.employee_id=$5 AND m.issued_at IS NOT NULL AND NOT m.restricted))`,
    values: [workspace, zone, id, owner, proof.employee.id],
  }), executor);
  return rows[0] ?? null;
}

export async function applyMemoCommand(proof: SessionMutationProof, operation: string, command: { action: MemoAction } & Record<string, unknown>,
  executor = neonNotificationExecutor()) {
  const workspace = await getWorkspace(executor);
  const [rows] = await mutationTransaction(executor, [{
    text: 'SELECT public.nevora_employee_memo_command($1,$2,$3,$4,$5::jsonb) AS result',
    values: [workspace.id, proof.employee.id, proof.sessionTokenHash, operation, JSON.stringify(command)],
  }]);
  return (rows[0] as { result: MemoResult }).result;
}

export async function hasOpenMemo(proof: SessionMutationProof, executor = neonNotificationExecutor()) {
  const { rows } = await memoRead<{ pending: boolean }>(proof, false, workspace => ({
    text: `SELECT EXISTS(SELECT 1 FROM employee_memos m WHERE m.workspace_id=$1 AND m.employee_id=$2
      AND m.state='issued' AND NOT m.restricted AND NOT EXISTS(SELECT 1 FROM employee_memo_events h
        WHERE h.workspace_id=m.workspace_id AND h.memo_id=m.id AND h.kind IN ('acknowledged','declined'))) AS pending`,
    values: [workspace,proof.employee.id],
  }), executor);
  return rows[0]?.pending ?? false;
}
