import {mutationTransaction} from './transaction-composition';
import { createHash, randomUUID } from 'node:crypto';
import type { Location } from '../domain';
import type { SqlExecutor, SqlStatement } from '../notifications/types';
import { neonNotificationExecutor } from './notification-transactions';
import { getWorkspace, workspaceReadGuard } from './workspaces';
import type { SessionMutationProof } from "../shift-changes/types";
import { assertManagementProof, managementSessionStatements } from "./management-session";
import { locationRetirementError, locationRetirementGuard } from './location-retirement';
export class LocationUnavailableError extends Error { constructor(){super('Location configuration is unavailable.');} }
export class LocationPermissionError extends Error { constructor(){super('Only an active Owner may edit locations.');} }
export class LocationConcurrencyError extends Error { constructor(){super('Location changed while you were editing. Your entries are preserved; reload and review the latest details before saving.');} }
export type CatalogLocation = Location & { address?: string | null; updatedAt: string };
const fields='id, workspace_id AS "workspaceId", clocker_key AS "clockerKey", name, short_name AS "shortName", active, updated_at::text AS "updatedAt"';
const catalogFields=fields+', address';
export async function listLocations(options: { includeInactive?: boolean } = {}, executor: SqlExecutor = neonNotificationExecutor()): Promise<CatalogLocation[]> {
 try { const workspace=await getWorkspace(executor);return await executor.query<CatalogLocation>({text:`SELECT ${catalogFields} FROM locations WHERE workspace_id=$1 ${options.includeInactive?'':'AND active=true'} ORDER BY id`,values:[workspace.id]}); }catch {throw new LocationUnavailableError();}
}
export async function findActiveLocationByClockerKey(key: string, executor: SqlExecutor = neonNotificationExecutor()): Promise<Location | null> {
 try {const workspace=await getWorkspace(executor);const rows=await executor.query<Location>({text:`SELECT ${fields} FROM locations WHERE workspace_id=$1 AND clocker_key=$2 AND active=true`,values:[workspace.id,key]});return rows[0]??null;}catch {throw new LocationUnavailableError();}
}
function names(input:{name:string;shortName:string}) {
 const name=input.name.trim(),shortName=input.shortName.trim();
 if(!name||[...name].length>160)throw new Error('Location name must contain 1–160 characters.');
 if(!shortName||[...shortName].length>48)throw new Error('Short name must contain 1–48 characters.');
 return {name,shortName};
}
function normalizeAddress(value: string | null | undefined): string | null | undefined {
 if (value == null) return value;
 if (typeof value !== 'string') throw new Error('Location address must be text.');
 const address=value.replace(/\r\n?/g,'\n').trim();
 if ([...address].length>300 || /[\p{Cc}]/u.test(address.replaceAll('\n','')))
  throw new Error('Location address must be at most 300 characters and contain only printable text or line breaks.');
 return address || null;
}
function actorGuard(actorEmployeeId:string):SqlStatement[]{return [
 {text:'SELECT id FROM employees WHERE id=$1 ORDER BY id FOR SHARE',values:[actorEmployeeId]},
 {text:"SELECT (CASE WHEN EXISTS(SELECT 1 FROM employees WHERE id=$1 AND active=true AND role='OWNER') THEN '1' ELSE 'location_permission_denied' END)::integer",values:[actorEmployeeId]},
];}
async function mutate(statements:SqlStatement[],executor:SqlExecutor,proof:SessionMutationProof,actorEmployeeId:string):Promise<CatalogLocation>{
 try {
   const results = await mutationTransaction(executor, [...statements, ...managementSessionStatements(proof, actorEmployeeId, ['OWNER'])]);
   const location = results[statements.length - 1]?.[0] as CatalogLocation | undefined;
   if (!location) throw new Error('Location not found.');
   return location;
 } catch (error) {
   if (error instanceof Error && 'code' in error && error.code === '22P02' && error.message === 'invalid input syntax for type integer: "location_version_conflict"') throw new LocationConcurrencyError();
   if (error instanceof Error && error.message.includes('location_permission_denied')) throw new LocationPermissionError();
   throw locationRetirementError(error) ?? error;
 }
}
export async function createLocation(input: { name: string; shortName: string; clockerKey?: string; address?: string | null; operationId?: string; actorEmployeeId: string; proof: SessionMutationProof }, executor?: SqlExecutor): Promise<CatalogLocation> {
 assertManagementProof(input.proof,input.actorEmployeeId);
 const profile=names(input),address=normalizeAddress(input.address)??null;
 const operation=input.operationId;
 if(operation!==undefined&&!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operation))throw new Error('A valid location request is required.');
 const sql=executor??neonNotificationExecutor(),workspace=await getWorkspace(sql);
 // The same Owner can verify their original insert after a lost response. Another workspace or Owner has a different ID.
 const id=operation?'loc-'+createHash('sha256').update(JSON.stringify([workspace.id,input.actorEmployeeId,operation.toLowerCase()])).digest('hex').slice(0,32):randomUUID();
 const key=input.clockerKey??`location-${id}`;
 if(key.length>64||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key))throw new Error('Clocker key must be lowercase URL-safe text up to 64 characters.');
 const values=[id,workspace.id,key,profile.name,profile.shortName,address];
 return mutate([...workspaceReadGuard(workspace),...actorGuard(input.actorEmployeeId),...managementSessionStatements(input.proof,input.actorEmployeeId,['OWNER']),
  {text:`INSERT INTO locations(id,workspace_id,clocker_key,name,short_name,active,address) VALUES($1,$2,$3,$4,$5,true,$6) ON CONFLICT(id) DO NOTHING`,values},
  {text:`SELECT (CASE WHEN EXISTS(SELECT 1 FROM locations WHERE id=$1 AND workspace_id=$2 AND clocker_key=$3 AND name=$4 AND short_name=$5 AND address IS NOT DISTINCT FROM $6 AND active) THEN '1' ELSE 'location_version_conflict' END)::integer`,values},
  {text:`SELECT ${catalogFields} FROM locations WHERE id=$1 AND workspace_id=$2`,values:[id,workspace.id]}],sql,input.proof,input.actorEmployeeId);
}
/** Owner catalog edit with exact timestamp-text concurrency; catalog deactivation retains referenced operational history. */
export async function updateLocation(input: { id: string; name: string; shortName: string; address?: string | null; active: boolean; expectedUpdatedAt: string; actorEmployeeId: string; proof: SessionMutationProof }, executor?: SqlExecutor): Promise<CatalogLocation> {
 assertManagementProof(input.proof,input.actorEmployeeId);
 if(!input.expectedUpdatedAt)throw new LocationConcurrencyError();
 const profile=names(input),address=normalizeAddress(input.address);if(typeof input.active!=='boolean')throw new Error('Choose an active state.');
 const sql=executor??neonNotificationExecutor(),workspace=await getWorkspace(sql);
 return mutate([
   // Schedule, Clocker and correction writers lock the workspace first. Take
   // the exclusive lock before any other locks for the cross-workflow check.
   ...(!input.active ? [{ text: 'SELECT id FROM workspaces WHERE id=$1 AND singleton FOR UPDATE', values: [workspace.id] }] : []),
   ...workspaceReadGuard(workspace),
   ...actorGuard(input.actorEmployeeId),
   { text: 'SELECT id FROM locations WHERE id=$1 AND workspace_id=$2 ORDER BY id FOR UPDATE', values: [input.id, workspace.id] },
   ...managementSessionStatements(input.proof, input.actorEmployeeId, ['OWNER']),
   { text: `SELECT (CASE WHEN EXISTS(SELECT 1 FROM locations WHERE id=$1 AND workspace_id=$2 AND updated_at::text=$3) THEN '1' ELSE 'location_version_conflict' END)::integer`, values: [input.id, workspace.id, input.expectedUpdatedAt] },
   ...(!input.active ? [locationRetirementGuard(input.id, workspace.id, workspace.timeZone)] : []),
   { text: `UPDATE locations SET name=$1,short_name=$2,active=$3,address=CASE WHEN $6::boolean THEN $7::text ELSE address END,updated_at=GREATEST(clock_timestamp(),updated_at+interval '1 microsecond') WHERE id=$4 AND workspace_id=$5 RETURNING ${catalogFields}`, values: [profile.name, profile.shortName, input.active, input.id, workspace.id, address !== undefined, address ?? null] },
 ], sql, input.proof, input.actorEmployeeId);
}
