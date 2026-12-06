import {parsePostgresUrl} from "../src/lib/postgres-url";
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import {canonicalCompanyManifest,lockFreshCompany,installCompanyBase,insertOwnerProfile,installCompanyFinal,type OwnerPasswordOrigin} from '../src/lib/company-bootstrap/server';
export {migrationBody} from '../src/lib/company-bootstrap/server';
import {passwordRejection} from '../src/lib/auth/password-policy';
import {passwordRejectionMessage} from '../src/lib/auth/password-requirements';
import { hashPassword } from '../src/lib/auth/password';
import { normalizePhoneNumber } from '../src/lib/phone';
import { validateWorkspaceProfile } from '../src/lib/workspace/validation';
import { newCompanyEarlyGraceStatement } from '../src/lib/clocker/new-company-grace';

type Environment = Record<string, string | undefined>;
export type OwnerInput = {
  id: string; firstName: string; lastName: string; phone: string;
  email: string | null; password: string;
};
export type CompanyInput = {
  name: string; timeZone: string; locationName: string;
  locationShortName: string; locationKey: string; owner: OwnerInput;
};

function text(env: Environment, key: string, maximum: number): string {
  const value = env[key]?.trim() ?? '';
  if (!value || [...value].length > maximum || /[\p{Cc}\p{Cf}]/u.test(value)) {
    throw new Error(`${key} is required and must contain at most ${maximum} readable characters.`);
  }
  return value;
}

export function readOwnerInput(env: Environment): OwnerInput {
  const id = text(env, 'BOOTSTRAP_EMPLOYEE_ID', 128).toUpperCase();
  if ([...id].length > 128) throw new Error('BOOTSTRAP_EMPLOYEE_ID is too long.');
  const firstName = text(env, 'BOOTSTRAP_FIRST_NAME', 160);
  const lastName = text(env, 'BOOTSTRAP_LAST_NAME', 160);
  const phone = normalizePhoneNumber(text(env, 'BOOTSTRAP_PHONE', 32));
  if (!phone) throw new Error('BOOTSTRAP_PHONE must be a valid ten-digit phone number.');
  const email = env.BOOTSTRAP_EMAIL?.trim() || null;
  if (email && (email.length > 254 || /[\s\p{Cc}\p{Cf}]/u.test(email) || !/^[^@]+@[^@]+$/.test(email))) {
    throw new Error('BOOTSTRAP_EMAIL must be a valid email address.');
  }
  const password = env.BOOTSTRAP_PASSWORD ?? '';
  const reason=passwordRejection(password,{employeeId:id,companyName:env.COMPANY_NAME??''});
  if(reason)throw new Error('BOOTSTRAP_PASSWORD: '+passwordRejectionMessage('en',reason));
  return { id, firstName, lastName, phone, email, password };
}

export function readCompanyInput(env: Environment): CompanyInput {
  const profile = validateWorkspaceProfile({
    name: text(env, 'COMPANY_NAME', 160),
    timeZone: text(env, 'COMPANY_TIME_ZONE', 100),
  });
  const locationKey = text(env, 'COMPANY_LOCATION_KEY', 64);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(locationKey)) {
    throw new Error('COMPANY_LOCATION_KEY must be lowercase URL-safe text.');
  }
  return {
    ...profile,
    locationName: text(env, 'COMPANY_LOCATION_NAME', 160),
    locationShortName: text(env, 'COMPANY_LOCATION_SHORT_NAME', 48),
    locationKey,
    owner: readOwnerInput(env),
  };
}

export function readOwnerLocations(env: Environment) {
  const primaryLocationId = text(env, 'BOOTSTRAP_PRIMARY_LOCATION_ID', 128);
  const eligibleLocationIds = [...new Set(text(env, 'BOOTSTRAP_ELIGIBLE_LOCATION_IDS', 16000)
    .split(',').map(value => value.trim()).filter(Boolean))];
  if (!eligibleLocationIds.includes(primaryLocationId)) {
    throw new Error('BOOTSTRAP_ELIGIBLE_LOCATION_IDS must include the primary location.');
  }
  return { primaryLocationId, eligibleLocationIds };
}

export function readSetupTarget(env: Environment): string {
  if (!['development', 'production'].includes(env.NEVORA_SETUP_ENVIRONMENT ?? '')) {
    throw new Error('Select NEVORA_SETUP_ENVIRONMENT=development or production explicitly.');
  }
  const value = env.NEVORA_SETUP_DATABASE_URL;
  if (!value) throw new Error('NEVORA_SETUP_DATABASE_URL is required; DATABASE_URL is never used for setup.');
  let url: URL;
  try { url = parsePostgresUrl(value); } catch { throw new Error('Invalid setup database URL.'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.hash) {
    throw new Error('Invalid setup database URL.');
  }
  const name = decodeURIComponent(url.pathname.slice(1));
  if (!name || name !== env.NEVORA_SETUP_DATABASE_NAME || ['postgres', 'template0', 'template1'].includes(name)) {
    throw new Error('NEVORA_SETUP_DATABASE_NAME must match the selected application database.');
  }
  if (env.NEVORA_SETUP_ENVIRONMENT === 'production' && url.searchParams.get('sslmode') !== 'verify-full') {
    throw new Error('Production setup requires sslmode=verify-full.');
  }
  return value;
}

async function insertOwner(client: Client, owner: Omit<OwnerInput, "password">, passwordHash: string, primaryLocationId: string, eligibleLocationIds: string[], passwordOrigin:OwnerPasswordOrigin='OPERATOR') {
  return insertOwnerProfile(client,owner,primaryLocationId,eligibleLocationIds,{active:true,passwordHash,passwordOrigin});
}

export async function bootstrapOwner(client: Client, owner: OwnerInput, locations: ReturnType<typeof readOwnerLocations>) {
  const passwordHash = await hashPassword(owner.password);
  await client.query('BEGIN');
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('nevora.company.setup',0))");
    const workspace = await client.query('SELECT id,name FROM workspaces WHERE singleton=true AND active=true FOR SHARE');
    if (workspace.rowCount !== 1) throw new Error('One active configured company is required.');
    const rejection=passwordRejection(owner.password,{employeeId:owner.id,companyName:workspace.rows[0].name});
    if(rejection)throw new Error(passwordRejectionMessage('en',rejection));
    const activeLocations = await client.query(`SELECT id FROM locations
      WHERE id=ANY($1::text[]) AND workspace_id=$2 AND active=true ORDER BY id FOR SHARE`,
    [locations.eligibleLocationIds, workspace.rows[0].id]);
    if (activeLocations.rowCount !== locations.eligibleLocationIds.length) {
      throw new Error('Every selected location must be active and belong to the configured company.');
    }
    const existing = await client.query('SELECT id FROM employees WHERE upper(id)=upper($1)', [owner.id]);
    if (existing.rowCount) throw new Error('The owner employee ID already exists.');
    await insertOwner(client, owner, passwordHash, locations.primaryLocationId, locations.eligibleLocationIds);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

/** Fresh catalog/company targets must contain no other application objects, in any user schema. */
export async function assertEmptyDatabase(client: Pick<Client,'query'>) {
  const identity=await client.query('SELECT current_database() AS name');
  if(['postgres','template0','template1'].includes(identity.rows[0]?.name))throw Error('A maintenance database cannot be initialized.');
  const existing=await client.query(`SELECT 1 FROM pg_namespace n
    WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%'
    AND (n.nspname='commerce' OR EXISTS(SELECT 1 FROM pg_class c WHERE c.relnamespace=n.oid) OR EXISTS(SELECT 1 FROM pg_proc p WHERE p.pronamespace=n.oid) OR EXISTS(SELECT 1 FROM pg_type t WHERE t.typnamespace=n.oid)) LIMIT 1`);
  if(existing.rowCount)throw Error('Company setup requires an empty public schema and empty database; existing databases are never reset.');
}

/** Historical migrations remain the schema authority. Strip only their outer
 * transaction markers so the entire fresh install has one atomic boundary. */
type CredentialCompanyInput = Omit<CompanyInput, 'owner'> & { owner: Omit<OwnerInput, 'password'> };
async function hashCompanyEnrollment(input: CompanyInput) {
  const rejection=passwordRejection(input.owner.password,{employeeId:input.owner.id,companyName:input.name});
  if(rejection)throw new Error(passwordRejectionMessage('en',rejection));
  return hashPassword(input.owner.password);
}
export async function setupCompany(client: Client, input: CompanyInput) {
  return setupCompanyWithCredential(client,input,await hashCompanyEnrollment(input));
}
export async function setupCompanyWithCredential(client: Client, input: CredentialCompanyInput, passwordHash: string,
  afterInstall?: (client: Client, ids: { workspaceId: string; locationId: string }) => Promise<void>,passwordOrigin:OwnerPasswordOrigin='OPERATOR') {
  if (!/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/i.test(passwordHash)) throw Error('Invalid owner credential hash.');
  const manifest=await canonicalCompanyManifest();
  const workspaceId = randomUUID(), locationId = randomUUID();
  await client.query('BEGIN');
  try {
    await lockFreshCompany(client);
    await assertEmptyDatabase(client);
    await installCompanyBase(client,manifest,{workspaceId,name:input.name,timeZone:input.timeZone,locationId,locationName:input.locationName,locationShortName:input.locationShortName,locationKey:input.locationKey});
    await insertOwner(client, input.owner, passwordHash, locationId, [locationId],passwordOrigin);
    // Immutable access adoption must bind the configured company and real employees.
    await installCompanyFinal(client,manifest);
    // Dec 2, 2026: a new company starts with the 10-minute early clock-in allowance, recorded as the Owner's version 1.
    const grace = newCompanyEarlyGraceStatement(workspaceId, input.owner.id);
    await client.query(grace.text, grace.values);
    if (afterInstall) await afterInstall(client,{workspaceId,locationId});
    await client.query('COMMIT');
    return { workspaceId, locationId };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
