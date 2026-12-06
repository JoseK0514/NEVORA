import {notFound} from 'next/navigation';
import {requireSession} from '@/lib/auth/session';
import {listEmployees} from '@/lib/data/employees';
import {listLocations} from '@/lib/data/locations';
import {payrollFeatureEnabled} from '@/lib/payroll/service';
import {moduleGate} from '@/lib/workspace-presentation/current.server';
import {IssuedStatements} from '@/components/payroll/issued-statements';
import {readPageLang} from '@/lib/i18n/page-lang.server';
import '../payroll-workflow.css';

export async function generateMetadata(){
 const lang=await readPageLang();
 return {title:lang==='es'?'Comprobantes emitidos':'Issued pay statements'};
}

export default async function IssuedStatementsPage(){
 const session=await requireSession();if(session.role!=='OWNER'||!payrollFeatureEnabled())notFound();
 const closed=await moduleGate('payStatements');if(closed)return closed;
 const directory=await Promise.all([listEmployees(),listLocations({includeInactive:true})]).catch(()=>null);
 const locations=new Map(directory?.[1].map(location=>[location.id,location.name]));
 const employees=directory?.[0].map(employee=>({
   id:employee.id,
   name:`${employee.firstName} ${employee.lastName}`,
   locationName:locations.get(employee.primaryLocationId)??null,
 }))??[];
 return <IssuedStatements actorId={session.id} directoryUnavailable={directory===null} employees={employees}/>;
}
