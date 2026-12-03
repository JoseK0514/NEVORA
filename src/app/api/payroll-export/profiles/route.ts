import {getSession,requireSessionMutationProof} from '@/lib/auth/session';
import {firstReleaseEnabled} from '@/lib/first-release';
import {parseExportProfile} from '@/lib/payroll-export/model';
import {readExportProfiles,saveExportProfile} from '@/lib/payroll-export/service';
import {payrollExportReviewReason} from '@/lib/payroll-export/errors';
import {payrollExportLaunchRefusal} from '@/lib/payroll-export/launch-guard.server';
import {correctionBoundary,correctionJson,readCorrectionJson} from '@/lib/time-corrections/http.server';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(request:Request){
 const boundary=correctionBoundary(request,false,'x-nevora-payroll-export');if(boundary)return correctionJson({state:'unavailable'},boundary);
 try{const session=await getSession();if(!session)return correctionJson({state:'unavailable'},401);if(request.headers.get('x-nevora-actor')&&request.headers.get('x-nevora-actor')!==session.id)return correctionJson({state:'unavailable'},403);if(!['OWNER','MANAGER'].includes(session.role))return correctionJson({state:'unavailable'},403);
 const launchRefusal=payrollExportLaunchRefusal();
 if(launchRefusal)return launchRefusal;
 const proof=await requireSessionMutationProof();
 return correctionJson({state:'ready',profiles:firstReleaseEnabled()?[]:await readExportProfiles(proof)});
 }catch{return correctionJson({state:'unavailable'},503);}
}
export async function POST(request:Request){
 const boundary=correctionBoundary(request,true,'x-nevora-payroll-export',65536);if(boundary)return correctionJson({state:'unavailable'},boundary);
 try{const session=await getSession();if(!session)return correctionJson({state:'unavailable'},401);if(request.headers.get('x-nevora-actor')&&request.headers.get('x-nevora-actor')!==session.id)return correctionJson({state:'unavailable'},403);if(!['OWNER','MANAGER'].includes(session.role))return correctionJson({state:'unavailable'},403);
 const launchRefusal=payrollExportLaunchRefusal();
 if(launchRefusal)return launchRefusal;
 if(firstReleaseEnabled())return correctionJson({state:'unavailable'},404);
 let body;try{body=await readCorrectionJson(request,65536);if(!body||typeof body!=='object'||Array.isArray(body))throw new Error('Invalid mapping command');parseExportProfile((body as {profile?:unknown}).profile);}catch{return correctionJson({state:'invalid'},400);}
 const profile=await saveExportProfile(await requireSessionMutationProof(),body);return correctionJson({state:'saved',profile});
 }catch(error){const reason=payrollExportReviewReason(error);if(reason)return correctionJson({state:'invalid',reason},400);const message=error instanceof Error?error.message:'';return correctionJson({state:message.includes('CONFLICT')?'conflict':'unavailable'},message.includes('CONFLICT')?409:503);}
}
