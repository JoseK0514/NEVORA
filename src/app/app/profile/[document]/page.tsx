import {readPageLang} from '@/lib/i18n/page-lang.server';
import {effectiveLine} from '@/components/legal/policy-copy';
import {accountCopy,employeeDocumentTitle} from '@/components/employee-b/account-copy';
import {employeePolicyHref} from '@/lib/legal/policy-navigation';
import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {requireSessionMutationProof} from '@/lib/auth/session';
import {POLICY_DOCUMENTS,POLICY_FACTS,POLICY_OPERATOR,policiesVisible} from '@/lib/legal/policies';
import {BlockView} from '@/components/legal/legal-document';
import {EmployeeProfileDocumentFrame} from '@/components/employee-mobile/profile';
import {CaretDownIcon} from '@phosphor-icons/react/dist/ssr/CaretDown';
import {EmployeeDocumentB} from '@/components/employee-b/account-b';
import {BHost} from '@/components/employee-b/account-host';

export async function generateMetadata({params}:{params:Promise<{document:string}>}){
 const {document}=await params;
 const doc=POLICY_DOCUMENTS.find(item=>item.slug===document),lang=await readPageLang();
 return {title:doc?employeeDocumentTitle(doc.slug,lang):accountCopy(lang).common.profile};
}

export default async function EmployeePolicyPage({params,searchParams}:{params:Promise<{document:string}>;searchParams?:Promise<{from?:string|string[]}>}){
 if(!policiesVisible())notFound();
 const {document}=await params,doc=POLICY_DOCUMENTS.find(item=>item.slug===document);if(!doc)notFound();
 // Review F2 (NV-100): an Owner's or Manager's Profile holds the policies under "Privacy and terms", so the link opens it there.
 const proof=await requireSessionMutationProof();if(!['EMPLOYEE','LEAD'].includes(proof.employee.role))redirect('/app/profile#profile-privacy');
 const lang=await readPageLang(),copy=accountCopy(lang),title=employeeDocumentTitle(doc.slug,lang);
 const fromDeletion=(await searchParams)?.from==='deletion';
 const back=fromDeletion?'/app/account/delete':'/app/help',backLabel=fromDeletion?copy.deletion.title:copy.help.title;
 const sub=doc.effective?`${effectiveLine(lang,POLICY_FACTS.EFFECTIVE_DATE)} · ${POLICY_OPERATOR}`:POLICY_OPERATOR;
 return <><BHost><EmployeeDocumentB doc={doc} sub={sub} back={back} lang={lang} documents={POLICY_DOCUMENTS}/></BHost><EmployeeProfileDocumentFrame title={title} sub={sub} back={back} backLabel={backLabel}>
  {lang==='es'?<p>{copy.doc.englishBody}</p>:null}<p className="em-document-summary" lang="en">{doc.summary}</p>
  {doc.sections.map((section,index)=><details lang="en" className="em-document-section" key={section.heading} open={index===0}>
   <summary><h2 className="em-document-heading">{section.heading}</h2><CaretDownIcon size={20} weight="bold" aria-hidden="true"/></summary>
   <div>{section.blocks.map((block,index)=><BlockView key={index} block={block} context="employee" fromDeletion={fromDeletion}/>)}</div>
  </details>)}
  {doc.slug==='account-deletion'?<p><Link className="em-request-secondary" href="/app/account/delete">{copy.doc.reviewDeletion}</Link></p>:null}
  <nav className="em-document-links" aria-label={copy.doc.links}>{POLICY_DOCUMENTS.map(other=>other.slug===doc.slug?<span key={other.slug} aria-current="page">{employeeDocumentTitle(other.slug,lang)}</span>:<Link key={other.slug} href={employeePolicyHref(other.slug,fromDeletion)}>{employeeDocumentTitle(other.slug,lang)}</Link>)}</nav>
 </EmployeeProfileDocumentFrame></>;
}
