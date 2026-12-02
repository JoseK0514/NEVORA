import Link from 'next/link';
import { CaretLeftIcon } from '@phosphor-icons/react/dist/ssr/CaretLeft';
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass';
import { WarningCircleIcon } from '@phosphor-icons/react/dist/ssr/WarningCircle';
import { BButtonLink, BCard, BChip, BHero, BRow, BScreen, BStack } from '@/components/owner-b/b-kit';
import type { ReactNode } from 'react';
import { CorpBody, CorpButtonLink, CorpCard, CorpNav, CorpPage, CorpRow, CorpRows, CorpSegments, CorpTitle } from '@/components/corp/corp';
import type { AuthLang } from '@/lib/auth-copy';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { employeeMemoChip, employeeMemoListQuery, employeeMemos, isMemoEmployeeId, memoHistoryOrigin, memoListDate, memoPreviewView, memoStatus, memoTabs, memoText, myMemosTitle, ownerMemos, reviewMemosTitle, withEmployeeMemoList, type MemoDirectoryPerson, type MemoSummary, type MemoTab } from '@/lib/employee-memos/model';
import { createMemoIntent, findMemoPeople, listMemos, listMemoTemplates } from '@/lib/employee-memos/service.server';
import { EmployeeDirectoryFilters, EmployeeSearchInput } from '@/components/employee-directory-filters';
import { MemoMobileHeader } from './memo-mobile-header';
import { MemoConfirmation, MemoEditFields, MemoForm, MemoSubmit, TemplateEditFields } from './memo-form';
import './memos.css';

export type MemoQuery = Record<string, string | string[] | undefined>;
export const getParam = (query: MemoQuery, key: string) => typeof query[key] === 'string' ? query[key] : '';
const readPage = (query: MemoQuery, key = 'page') => Math.min(10000, Math.max(0, Math.trunc(Number(getParam(query,key)) || 0)));
export function memoHref(root: string, params: Record<string,string | number | undefined> = {}) {
  const search = new URLSearchParams();
  for (const [key,value] of Object.entries(params)) if (value !== undefined && value !== '') search.set(key,String(value));
  return root + (search.size ? '?' + search.toString() : '');
}

export function roleLabel(role: string, lang: AuthLang) {
  if (role === 'OWNER') return memoText(lang,'Owner','Dueño');
  if (role === 'MANAGER') return memoText(lang,'Manager','Gerente');
  return role === 'LEAD' ? memoText(lang,'Team lead','Líder de equipo') : memoText(lang,'Employee','Empleado');
}

export function MemoShell({ lang, title, back, actions, phoneActions, phonePerson, children }: {
  lang: AuthLang; title: string; back?: {href:string;label:string}; actions?: ReactNode; phoneActions?: ReactNode;
  phonePerson?: { id: string; name: string; location: string; back: { href: string; label: string } }; children: ReactNode;
}) {
  return <CorpPage className={phonePerson ? 'memo-page memo-page--phone-history' : 'memo-page'} lang={lang} label={title}>
    <MemoMobileHeader employeeId={phonePerson?.id}>
      <BHero title={phonePerson?.name ?? title} titleId="memo-phone-title" back={phonePerson?.back ?? back}
        sub={phonePerson?.location} right={phoneActions} />
    </MemoMobileHeader>
    <CorpTitle title={title} id="memo-title" actions={actions} sub={back &&
      <Link className="memo-back" href={back.href} prefetch={false}><CaretLeftIcon weight="bold" size={16} aria-hidden="true" /> {back.label}</Link>} />
    {children}
  </CorpPage>;
}

export function MemoLink({ href, children, secondary = false }: { href: string; children: ReactNode; secondary?: boolean }) {
  return <Link className={secondary ? 'memo-button memo-button--secondary' : 'memo-button'} href={href} prefetch={false}>{children}</Link>;
}

function Pages({ page, more, href, lang }: { page: number; more: boolean; href: (page: number)=>string; lang: AuthLang }) {
  if (!page && !more) return null;
  return <nav className="memo-actions" aria-label={memoText(lang,'More results','Más resultados')}>
    {page > 0 && <MemoLink href={href(page-1)} secondary>{memoText(lang,'Previous','Anterior')}</MemoLink>}
    {more && <MemoLink href={href(page+1)} secondary>{memoText(lang,'Next','Siguiente')}</MemoLink>}
  </nav>;
}

export function MemoRecords({ rows, zone, lang, empty, owner, attention = false, showRecipient = owner, employeeListQuery }: {
  rows: MemoSummary[]; zone: string; lang: AuthLang; empty: string; owner: boolean; attention?: boolean; showRecipient?: boolean;
  employeeListQuery?: URLSearchParams;
}) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  if (!rows.length) return <CorpBody>{empty}</CorpBody>;
  return <ul className="memo-list">{rows.map(row => <li className="memo-record" key={row.id}>
    <div className="memo-record__body">
      <Link href={owner ? ownerMemos + '/' + row.id
        : withEmployeeMemoList(employeeMemos + '/' + row.id, employeeListQuery ?? new URLSearchParams())} prefetch={false}>{row.subject || t('Untitled draft','Borrador sin título')}</Link>
      {showRecipient && <Link href={memoHref(ownerMemos,{ tab:'employees',employee:row.employeeId })} prefetch={false}>{row.recipient}</Link>}
      <small>{row.issuedAt ? t('Sent','Enviado') : t('Updated','Actualizado')} {memoListDate(row,lang,zone)}</small>
    </div>
    <div className="memo-record__meta">
      {attention && row.attendanceChanged && <span className="memo-tag memo-tag--notice"><WarningCircleIcon size={15} weight="bold" aria-hidden="true" />{t('Attendance changed','Cambió la asistencia')}</span>}
      {attention && row.responseWaiting && <span className="memo-tag memo-tag--notice"><WarningCircleIcon size={15} weight="bold" aria-hidden="true" />{t('New response','Nueva respuesta')}</span>}
      <span className="memo-tag">{owner ? memoStatus(row,lang) : employeeMemoChip(row,lang).label}</span>
    </div>
  </li>)}</ul>;
}

/** Profile → My memos for an Employee or Lead (Profile E2E, Dec 1, 2026): the Direction B sub-page frame Calendar has. The
 * band holds the way back and the title, the shell's search, bell and avatar float over it, and the page's cards are lifted
 * under it. `children` stay the page's own (b-keep: the memo's forms render once); `screen` is drawn inside the B screen
 * (the list, which has no forms). The corporate title and nav stay for layouts without Direction B. Owner screens keep
 * MemoShell. */
export function EmployeeMemoShell({ lang, title, back, phoneAction, screen, children }: {
  lang: AuthLang; title: string; back: { href: string; label: string }; phoneAction?: ReactNode; screen?: ReactNode; children: ReactNode;
}) {
  return <CorpPage className="memo-page memo-page--employee em-account c-page--narrow" lang={lang} labelledBy="memo-page-title">
    <BScreen back>
      <BHero back={back} title={title} titleId="b-memo-title" right={phoneAction} />
      {screen ? <BStack>{screen}</BStack> : null}
    </BScreen>
    <CorpNav phoneOnly back={back} title={title} titleId="memo-page-title" right={phoneAction} />
    <CorpTitle wide title={title} actions={phoneAction} />
    {screen ? children : <div className="b-keep eb-keep memo-keep">{children}</div>}
  </CorpPage>;
}

/** The Employee's memo list as kit rows: the subject, the date sent and what the memo asks of them, with a chevron. */
function EmployeeMemoRows({ rows, zone, lang, empty, listQuery, label }: {
  rows: MemoSummary[]; zone: string; lang: AuthLang; empty: string; listQuery: URLSearchParams; label: string;
}) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  return <BCard id="b-employee-memos" label={label}>
    {rows.length ? <ul className="b-list">{rows.map(row => {
      const chip = employeeMemoChip(row,lang);
      return <BRow key={row.id} href={withEmployeeMemoList(employeeMemos + '/' + row.id, listQuery)} chevron
        title={row.subject || t('Untitled memo','Memorando sin título')}
        chip={<BChip tone={chip.tone}>{chip.label}</BChip>}
        sub={(row.issuedAt ? t('Sent','Enviado') : t('Updated','Actualizado')) + ' ' + memoListDate(row,lang,zone)} />;
    })}</ul> : <p className="memo-empty">{empty}</p>}
  </BCard>;
}

function PeopleSearch({ lang, search, template, selected, resultsShown, picking = false }: {
  lang: AuthLang; search: string; template?: string; selected?: string; resultsShown: number; picking?: boolean;
}) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  const label = t('Search by name or employee ID','Buscar por nombre o ID de empleado');
  const inputId = picking ? 'memo-recipient-search' : 'memo-directory-search';
  return <EmployeeDirectoryFilters key={inputId} action={ownerMemos} className="memo-search" pendingClassName="c-sr"
    linkNavigationScope=".memo-page" pendingLabel={t('Updating employees…','Actualizando la lista de empleados…')}>
    <input type="hidden" name={picking ? 'view' : 'tab'} value={picking ? 'new' : 'employees'} />
    {template && <input type="hidden" name="template" value={template} />}
    {selected && <input type="hidden" name="employee" value={selected} />}
    <label className="memo-search-field" htmlFor={inputId}>
      <MagnifyingGlassIcon size={18} weight="bold" aria-hidden="true" />
      <EmployeeSearchInput id={inputId} query={search} label={label}
        placeholder={t('Name or ID','Nombre o ID')} maxLength={100} autoComplete="off" />
    </label>
    <p className="c-sr" role="status">{search.trim() && (resultsShown===0
      ? t('No matching employees.','No se encontraron empleados.')
      : resultsShown===1 ? t('One employee shown.','Se muestra un empleado.')
      : t(resultsShown+' employees shown.','Se muestran '+resultsShown+' empleados.'))}</p>
  </EmployeeDirectoryFilters>;
}

function PersonRows({ people, lang, selected, search, peoplePage = 0, template, choosing = false }: {
  people: MemoDirectoryPerson[]; lang: AuthLang; selected?: string; search: string; peoplePage?: number;
  template?: string; choosing?: boolean;
}) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  if (!people.length) return <CorpBody>{search
    ? t('No employees match your search.','La búsqueda no encontró empleados.')
    : t('No employees to show.','No hay empleados para mostrar.')}</CorpBody>;

  const rows = (members: MemoDirectoryPerson[]) => <ul className="memo-list">{members.map(person => {
    const current = selected===person.id;
    const identity = [person.location,
      person.sharedIdentity || person.id.toLocaleLowerCase()===search.trim().toLocaleLowerCase() ? person.id : '',
      person.active ? '' : t('Inactive','Inactivo')].filter(Boolean).join(' · ');
    return <li key={person.id}>
      <Link className="memo-person" aria-current={current ? 'true' : undefined} prefetch={false}
        href={memoHref(ownerMemos,choosing ? { view:'new',employee:person.id,template,q:search } :
          { tab:'employees',employee:person.id,q:search,peoplePage })}>
        <span className="memo-person__identity"><strong>{person.name}</strong>
          <small className="memo-muted">{identity}</small></span>
        {current && <CheckIcon className="memo-person__check" weight="bold" size={17} aria-hidden="true" />}
      </Link>
    </li>;
  })}</ul>;

  if (choosing) return rows(people);
  const withHistory = people.filter(person=>person.historyCount > 0);
  const withoutHistory = people.filter(person=>!person.historyCount);
  return <>
    {!!withHistory.length && <section aria-labelledby="memos-with-history">
      <h3 id="memos-with-history" className="memo-section-label">{t('With memo history','Con historial de memorandos')}</h3>
      {rows(withHistory)}
    </section>}
    {!!withoutHistory.length && <section aria-labelledby="memos-without-history">
      <h3 id="memos-without-history" className="memo-section-label">{t('No issued memos','Sin memorandos enviados')}</h3>
      {rows(withoutHistory)}
    </section>}
  </>;
}

export function memoHistoryHref(employee: string, query: MemoQuery) {
  return memoHref(ownerMemos,{ tab:'employees', employee, q:getParam(query,'q').slice(0,100),
    peoplePage:readPage(query,'peoplePage') || undefined, page:readPage(query) || undefined });
}

const canWriteTo = (person: MemoDirectoryPerson) => person.active && ['EMPLOYEE','LEAD'].includes(person.role);

async function EmployeesTab({ lang, proof, query, selected, directory }: {
  lang: AuthLang; proof: SessionMutationProof; query: MemoQuery; selected?: MemoDirectoryPerson;
  directory: Awaited<ReturnType<typeof findMemoPeople>>;
}) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  const search = getParam(query,'q').slice(0,100);
  const peoplePage = readPage(query,'peoplePage');
  const page = readPage(query);
  const history = selected ? await listMemos(proof,'history',{ employee:selected.id,page }) : null;
  const historyTitle = t('Memo history','Historial de memorandos');
  return <CorpCard as="div" id="memo-employee-workspace">
    <div className="memo-split" data-memo-person-selected={selected ? 'true' : undefined}>
      <section className="memo-directory" aria-label={t('Employee directory','Directorio')}>
        <CorpBody><PeopleSearch lang={lang} search={search} selected={selected?.id} resultsShown={directory.people.length} /></CorpBody>
        <PersonRows people={directory.people} lang={lang} selected={selected?.id} search={search} peoplePage={peoplePage} />
        {(peoplePage > 0 || directory.more) && <CorpBody><Pages page={peoplePage} more={directory.more} lang={lang}
          href={value=>memoHref(ownerMemos,{ tab:'employees',q:search,employee:selected?.id,peoplePage:value })} /></CorpBody>}
      </section>
      <section className="memo-history" id="memos-history" aria-labelledby="memo-history-title">
        {selected && <div className="memo-history-person">
          <div className="memo-history-identity">
            <h2>{selected.name}</h2>
            <p>{selected.location} · {selected.id}</p>
          </div>
          {canWriteTo(selected) && <CorpButtonLink href={memoHref(ownerMemos,{ view:'new',employee:selected.id,
            from:memoHistoryOrigin,q:search,peoplePage:peoplePage || undefined,page:page || undefined })} prefetch={false}>
            {t('New memo','Nuevo memorando')}
          </CorpButtonLink>}
        </div>}
        <h2 className="memo-history-title" id="memo-history-title">{historyTitle}</h2>
        {history?.rows.length ? <CorpRows>{history.rows.map(memo=>{
          const timestamp = memo.issuedAt ?? memo.updatedAt;
          const date = memoListDate(memo,lang,history.zone);
          const status = memoStatus(memo,lang);
          return <li key={memo.id}>
            <CorpRow bold href={memoHref(ownerMemos+'/'+memo.id,{ from:memoHistoryOrigin,q:search,peoplePage:peoplePage || undefined,page:page || undefined })}
              prefetch={false} label={`${memo.subject}, ${date}, ${status}`}
              title={<span aria-hidden="true">{memo.subject}</span>}
              detail={<time aria-hidden="true" dateTime={timestamp}>{date}</time>}
              trail={<span className="memo-history-status" aria-hidden="true">{status}</span>} chevron />
          </li>;
        })}</CorpRows> : <CorpBody>{selected
          ? t('This employee has no issued memos.','Esta persona no tiene memorandos enviados.')
          : t('Select an employee to see their memo history.','Selecciona una persona para ver su historial de memorandos.')}</CorpBody>}
        {history && (page > 0 || history.more) && <CorpBody><Pages page={page} more={history.more} lang={lang}
          href={value=>memoHref(ownerMemos,{ tab:'employees',q:search,employee:selected?.id,peoplePage,page:value })} /></CorpBody>}
      </section>
    </div>
  </CorpCard>;
}

async function TemplatesTab({ lang, proof, query }: { lang: AuthLang; proof: SessionMutationProof; query: MemoQuery }) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  const templates = await listMemoTemplates(proof,lang);
  const requested = getParam(query,'template');
  const selected = templates.find(item=>item.id===requested);
  const templatesHref = memoHref(ownerMemos,{ tab:'templates' });
  if (selected || requested === 'new') return <CorpCard id="memos-edit-template" label={selected ? t('Edit template','Editar plantilla') : t('New template','Nueva plantilla')}>
    <CorpBody><div className="memo-stack">
      <MemoForm lang={lang} intent={createMemoIntent(proof,'template_save',selected?.id,selected?.revision)}>
        <TemplateEditFields key={requested} lang={lang} template={selected} />
        <div className="memo-actions">
          <MemoSubmit className="memo-button">{t('Save template','Guardar plantilla')}</MemoSubmit>
          <Link className="memo-link" href={templatesHref} prefetch={false}>{t('Cancel','Cancelar')}</Link>
        </div>
      </MemoForm>
      {selected && <details className="memo-fold"><summary>{t('Remove template','Eliminar plantilla')}</summary>
        <MemoForm lang={lang} intent={createMemoIntent(proof,'template_delete',selected.id,selected.revision)}>
          <p>{t('This removes the template from the picker. Existing drafts and sent memos keep their text.','La plantilla dejará de aparecer en el selector. Los borradores y memorandos ya enviados conservarán su texto.')}</p>
          <MemoConfirmation>{t('I want to remove this template.','Quiero eliminar esta plantilla.')}</MemoConfirmation>
          <div className="memo-actions"><MemoSubmit className="memo-button memo-button--danger">{t('Remove this template','Eliminar esta plantilla')}</MemoSubmit></div>
        </MemoForm>
      </details>}
    </div></CorpBody>
  </CorpCard>;
  return <CorpCard id="memos-templates" label={t('Memo templates','Plantillas de memorandos')} aside={
    <CorpButtonLink href={memoHref(ownerMemos,{ tab:'templates',template:'new' })} kind="secondary" prefetch={false}>{t('Add template','Añadir plantilla')}</CorpButtonLink>
  }>
    {!templates.length && <CorpBody>{t('Add a template for a memo you send often.','Añade una plantilla para un memorando frecuente.')}</CorpBody>}
    <ul className="memo-list">{templates.map(template=><li className="memo-record" key={template.id}>
      <div className="memo-record__body"><strong>{template.name}</strong><small>{template.guide?.facts ?? (template.category==='attendance' ? t('Attendance','Asistencia') : t('General','General'))}</small></div>
      <div className="memo-actions">
        <Link className="memo-link" href={memoHref(ownerMemos,{ view:'new',template:template.id })} prefetch={false}
          aria-label={t('Use template','Usar plantilla')+' · '+template.name}>{t('Use','Usar')}</Link>
        <MemoLink href={memoHref(ownerMemos,{ tab:'templates',template:template.id })} secondary>{t('Edit','Editar')}<span className="sr-only"> {template.name}</span></MemoLink>
      </div>
    </li>)}</ul>
  </CorpCard>;
}

async function CreateMemo({ lang, proof, query }: { lang: AuthLang; proof: SessionMutationProof; query: MemoQuery }) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  const id = getParam(query,'employee');
  const template = getParam(query,'template');
  const search = getParam(query,'q').slice(0,100);
  const page = readPage(query);
  const chosen = isMemoEmployeeId(id) ? (await findMemoPeople(proof,{ selected:id,pick:true })).people[0] : undefined;
  if (!chosen) {
    const directory = await findMemoPeople(proof,{ search,pick:true,page });
    return <CorpCard label={t('Choose an employee','Elegir a una persona')} id="memo-pick">
      <CorpBody><PeopleSearch lang={lang} search={search} template={template} resultsShown={directory.people.length} picking /></CorpBody>
      <PersonRows people={directory.people} lang={lang} search={search} template={template} choosing />
      {(page > 0 || directory.more) && <CorpBody><Pages lang={lang} page={page} more={directory.more} href={value=>memoHref(ownerMemos,{ view:'new',template,q:search,page:value })} /></CorpBody>}
    </CorpCard>;
  }
  const templates = await listMemoTemplates(proof,lang);
  return <CorpCard label={t('Write the memo','Redactar el memorando')} id="memo-compose">
    <CorpBody><div className="memo-stack">
      <div>
        <strong>{chosen.name}</strong> <span className="memo-muted">{[roleLabel(chosen.role,lang),chosen.location,chosen.id].join(' · ')}</span>
        <div><Link className="memo-link" href={memoHref(ownerMemos,{ view:'new',template,q:search })} prefetch={false}>{t('Choose another employee','Elegir a otra persona')}</Link></div>
      </div>
      <p className="memo-muted">{t('Add the incident date, subject and what happened before sending.','Añade la fecha, el asunto y lo que ocurrió antes de enviar.')}</p>
      <MemoForm intent={createMemoIntent(proof,'save')} lang={lang}>
        <input type="hidden" name="employeeId" value={chosen.id} />
        <MemoEditFields lang={lang} draft={false} templates={templates} selected={templates.some(item=>item.id===template) ? template : ''}
          initial={{ category:'general',subject:'',incidentDate:'',facts:'',expectation:'',nextStep:'' }} />
        <ComposerButtons lang={lang} />
      </MemoForm>
    </div></CorpBody>
  </CorpCard>;
}

export function ComposerButtons({ lang }: { lang: AuthLang }) {
  return <div className="memo-actions">
    <MemoSubmit name="next" value="draft" className="memo-button memo-button--secondary">{memoText(lang,'Save draft','Guardar borrador')}</MemoSubmit>
    <MemoSubmit name="next" value={memoPreviewView} className="memo-button" pendingLabel={memoText(lang,'Preparing preview…','Preparando vista previa…')}>
      {memoText(lang,'Preview memo','Revisar memorando')}
    </MemoSubmit>
  </div>;
}

export async function OwnerMemoWorkspace({ lang, proof, query }: { lang: AuthLang; proof: SessionMutationProof; query: MemoQuery }) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  const newMemo = getParam(query,'view')==='new';
  const requested = getParam(query,'tab') as MemoTab;
  const tab = memoTabs.includes(requested) ? requested : 'attention';
  const tabLabels = {
    attention:t('Review','Revisar'),
    all:t('All','Todos'),
    drafts:t('Drafts','Borradores'),
    employees:t('People','Equipo'),
    templates:t('Presets','Modelos'),
  };
  const listLabels = { ...tabLabels, attention:t('Needs attention','Requieren atención'),
    all:t('All memos','Todos los memorandos') };
  const page = readPage(query);
  const employee = getParam(query,'employee');
  const [directory, chosen] = !newMemo && tab==='employees' ? await Promise.all([
    findMemoPeople(proof,{ search:getParam(query,'q').slice(0,100),page:readPage(query,'peoplePage') }),
    isMemoEmployeeId(employee) ? findMemoPeople(proof,{ selected:employee }) : null,
  ]) : [null,null];
  const selected = chosen?.people[0];
  const showNew = !newMemo && !selected;
  const composeHref = memoHref(ownerMemos,{ view:'new' });
  const listing = !newMemo && tab !== 'employees' && tab !== 'templates' ? await listMemos(proof,tab,{ page }) : null;
  return <MemoShell lang={lang} title={newMemo ? t('New memo','Nuevo memorando') : t('Memos','Memorandos')}
    back={newMemo && getParam(query,'from')===memoHistoryOrigin && isMemoEmployeeId(employee)
      ? { href:memoHistoryHref(employee,query),label:t('Memo history','Historial de memorandos') }
      : { href:newMemo ? ownerMemos : '/app/employees',label:newMemo ? t('Memos','Memorandos') : t('Team','Equipo') }}
    phonePerson={selected ? { id:selected.id,name:selected.name,location:selected.location+' · '+selected.id,
      back:{href:memoHref(ownerMemos,{tab:'employees',q:getParam(query,'q').slice(0,100),peoplePage:readPage(query,'peoplePage') || undefined})+'#memo-directory-search',
        label:t('Employees','Empleados')} } : undefined}
    actions={showNew && <CorpButtonLink href={composeHref} prefetch={false}>{t('New memo','Nuevo memorando')}</CorpButtonLink>}
    phoneActions={selected && canWriteTo(selected)
      ? <BButtonLink kind="white" full href={memoHref(ownerMemos,{view:'new',employee:selected.id,from:memoHistoryOrigin,q:getParam(query,'q').slice(0,100),
        peoplePage:readPage(query,'peoplePage') || undefined,page:readPage(query) || undefined})} prefetch={false}>{t('New memo','Nuevo memorando')}</BButtonLink>
      : showNew && <BButtonLink kind="white" href={composeHref} prefetch={false}>{t('New memo','Nuevo memorando')}</BButtonLink>}>
    {!newMemo && <div className="memo-segments"><CorpSegments label={t('Memo sections','Secciones de memorandos')} items={memoTabs.map(item=>({
      key:item,href:memoHref(ownerMemos,{ tab:item }),current:tab===item,prefetch:false,
      ariaLabel:tabLabels[item],
      label:<span aria-hidden="true">{tabLabels[item]}</span>,
    }))} /></div>}
    {newMemo ? <CreateMemo proof={proof} lang={lang} query={query} /> :
      directory ? <EmployeesTab proof={proof} lang={lang} query={query} selected={selected} directory={directory} /> :
      tab==='templates' ? <TemplatesTab proof={proof} lang={lang} query={query} /> :
      listing && <div className="memo-stack"><CorpCard ariaLabel={listLabels[tab]} id="memos-worklist">
        <MemoRecords lang={lang} owner rows={listing.rows} zone={listing.zone} attention={tab==='attention'}
          empty={tab==='attention' ? t('No memos need your attention.','Ningún memorando requiere tu atención.') :
            tab==='drafts' ? t('No drafts yet.','Todavía no hay borradores.') : t('No memos have been sent yet.','Todavía no se han enviado memorandos.')} />
      </CorpCard><Pages lang={lang} page={page} more={listing.more} href={value=>memoHref(ownerMemos,{ tab,page:value })} /></div>}
  </MemoShell>;
}

export async function EmployeeMemoWorkspace({ lang, proof, query }: { lang: AuthLang; proof: SessionMutationProof; query: MemoQuery }) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  const listQuery = employeeMemoListQuery(getParam(query,'view'), getParam(query,'page'));
  const page = Number(listQuery.get('page'));
  const open = listQuery.get('view')==='todo';
  const data = await listMemos(proof,open ? 'employee-open' : 'employee',{ page });
  const title = open ? reviewMemosTitle(lang) : myMemosTitle(lang);
  const empty = open ? t('You have no memos to review.','No tienes memorandos pendientes de revisar.') : t('You have no memos yet.','Todavía no tienes memorandos.');
  const pageHref = (value: number) => memoHref(employeeMemos,{ view:open?'todo':undefined,page:value });
  // Back to Profile lands on its My memos row (the Profile page focuses the row its hash names).
  return <EmployeeMemoShell lang={lang} title={title}
    back={{ href:open ? '/app' : '/app/profile#profile-memos',label:open ? t('Home','Inicio') : t('Profile','Perfil') }}
    phoneAction={open && <BButtonLink kind="white" href={employeeMemos} prefetch={false}>{t('My memos','Mis memorandos')}</BButtonLink>}
    screen={<>
      <EmployeeMemoRows rows={data.rows} zone={data.zone} lang={lang} empty={empty} listQuery={listQuery} label={title} />
      {page > 0 || data.more ? <nav className="memo-pages" aria-label={t('More results','Más resultados')}>
        {page > 0 && <BButtonLink kind="quiet" href={pageHref(page-1)} prefetch={false}>{t('Previous','Anterior')}</BButtonLink>}
        {data.more && <BButtonLink kind="quiet" href={pageHref(page+1)} prefetch={false}>{t('Next','Siguiente')}</BButtonLink>}
      </nav> : null}
    </>}>
    {/* Layouts without Direction B: the corporate card, as before. */}
    <div className="memo-stack"><CorpCard id="employee-memos">
      <MemoRecords lang={lang} owner={false} rows={data.rows} zone={data.zone} employeeListQuery={listQuery} empty={empty} />
    </CorpCard><Pages lang={lang} page={page} more={data.more} href={pageHref} /></div>
  </EmployeeMemoShell>;
}

export function MemoUnavailable({ lang, owner }: { lang: AuthLang; owner: boolean }) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  const home = { href:'/app',label:t('Home','Inicio') };
  const title = t('Memo unavailable','Memorando no disponible');
  const card = <CorpCard id="memo-unavailable">
    <CorpBody><div className="memo-stack">
      <p>{t('This memo may have been removed, or it may belong to another account.','Es posible que se haya retirado el memorando o que pertenezca a otra cuenta.')}</p>
      <div className="memo-actions">
        <MemoLink href={owner ? '/app/employees' : '/app/profile'} secondary>{owner ? t('Go to Team','Ir al equipo') : t('Go to Profile','Ir al perfil')}</MemoLink>
      </div>
    </div></CorpBody>
  </CorpCard>;
  if (!owner) return <EmployeeMemoShell lang={lang} title={title} back={{ href:employeeMemos,label:myMemosTitle(lang) }}>{card}</EmployeeMemoShell>;
  return <MemoShell lang={lang} title={title} back={home}>{card}</MemoShell>;
}
