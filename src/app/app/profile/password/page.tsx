import {redirect} from 'next/navigation';
import {requireSessionMutationProof} from '@/lib/auth/session';
import {readPageLang} from '@/lib/i18n/page-lang.server';
import {canChangeOwnPassword} from '@/lib/auth/password-change';
import {PasswordChangeForm} from './password-change-form';
import {passwordChangeCopy} from './copy';
import {passkeysFlagOn} from '@/lib/passkeys/client';
import './password-change.css';

export async function generateMetadata(){
 return {title:passwordChangeCopy[await readPageLang()].title};
}

export default async function ChangePasswordPage(){
 const proof=await requireSessionMutationProof();
 if(!canChangeOwnPassword(proof.employee.role))redirect('/app/profile');
 // Passkeys are removed by a password change only where they exist: with the feature off, the effect line leaves them out.
 return <PasswordChangeForm actorId={proof.employee.id} lang={await readPageLang()} passkeys={passkeysFlagOn()}/>;
}
