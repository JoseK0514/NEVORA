import {expect,it} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
import {ScheduleShiftForm} from '@/components/schedule-shift-form';
import {PortalLangProvider} from '@/lib/i18n/portal-lang';
import {copy} from './page-copy';

it.each(['en','es'] as const)('renders draft visibility with the same language as the creation controls: %s',lang=>{
 const html=renderToStaticMarkup(<PortalLangProvider lang={lang}><ScheduleShiftForm mode="add" formId="fictional" action={async()=>({})} employees={[]} positions={[]} locations={[]} weekStart="2030-10-07" date="2030-10-07" hidden={{weekStart:'2030-10-07'}} cancelHref="/app/schedule?week=2030-10-07" status={<p>{copy[lang].savedBeforePublishing}</p>} /></PortalLangProvider>);
 expect(html).toContain(copy[lang].savedBeforePublishing);
 expect(html).toContain(lang==='es'?'Guardar turno':'Save shift');
 expect(html).not.toContain(copy[lang==='es'?'en':'es'].savedBeforePublishing);
});
