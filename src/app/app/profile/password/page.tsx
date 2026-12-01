import {redirect} from 'next/navigation';
import {requireSessionMutationProof} from '@/lib/auth/session';
import {readPageLang} from '@/lib/i18n/page-lang.server';
import {canChangeOwnPassword} from '@/lib/auth/password-change';
import {PasswordChangeForm} from './password-change-form';
import {passwordChangeCopy} from './copy';
import './password-change.css';

export async function generateMetadata(){
 return {title:passwordChangeCopy[await readPageLang()].title};
}

export default async function ChangePasswordPage(){
 const proof=await requireSessionMutationProof();
 if(!canChangeOwnPassword(proof.employee.role))redirect('/app/profile');
 return <PasswordChangeForm actorId={proof.employee.id} lang={await readPageLang()}/>;
}
