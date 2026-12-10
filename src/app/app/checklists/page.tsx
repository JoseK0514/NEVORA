import { requireSession, requireSessionMutationProof } from "@/lib/auth/session";
import { readPageLang } from "@/lib/i18n/page-lang.server";
import { getWorkspace } from "@/lib/data/workspaces";
import { listStaffTasks, listTodayStaffTasks, readStaffTaskContext, staffTaskAuthority } from "@/lib/staff-tasks/service.server";
import type { StaffTask, TaskCursor, TaskTemplate } from "@/lib/staff-tasks/types";
import type { SessionMutationProof } from "@/lib/shift-changes/types";
import { CorpNav, CorpPage, CorpTitle } from "@/components/corp/corp";
import { OwnerChecklists } from "./owner-checklists";
import { MyChecklists } from "./my-checklists";
import { CHECKLISTS_COPY } from "./checklists-copy";
import { addDays, today, type Person, type Place } from "./checklists-model";
import "./checklists.css";

export async function generateMetadata() { return { title: CHECKLISTS_COPY[await readPageLang()].title }; }

/** Every page of the Owner's places and people (five people a page; the server's limits keep it short). */
async function context(proof: SessionMutationProof) {
  const first = await readStaffTaskContext(proof);
  if (first.state !== "ready") return null;
  const places: Place[] = [...first.locations], people: Person[] = [...first.employees];
  let employeeCursor = first.nextEmployeeCursor, locationCursor = first.nextLocationCursor;
  for (let pages = 0; (employeeCursor || locationCursor) && pages < 60; pages++) {
    const page = await readStaffTaskContext(proof, undefined, { employeeCursor, locationCursor });
    if (page.state !== "ready") return null;
    if (employeeCursor) people.push(...page.employees.filter(p => !people.some(x => x.id === p.id)));
    if (locationCursor) places.push(...page.locations.filter(p => !places.some(x => x.id === p.id)));
    employeeCursor = employeeCursor ? page.nextEmployeeCursor : null;
    locationCursor = locationCursor ? page.nextLocationCursor : null;
  }
  return { places, people, management: first.management };
}

/** One day's team checklists and every checklist; each stream pages on its own (a finished one isn't asked for again). */
async function day(proof: SessionMutationProof, date: string) {
  const tasks: StaffTask[] = [], templates: TaskTemplate[] = [];
  let taskCursor: TaskCursor | null | undefined = undefined, templateCursor: string | null | undefined = undefined;
  for (let pages = 0; pages < 20; pages++) {
    const page = await listStaffTasks(proof, { fromDate: date, toDate: date, view: "TEAM", locationId: null,
      ...(taskCursor ? { taskCursor } : {}), ...(templateCursor ? { templateCursor } : {}) });
    if (page.state !== "ready") return null;
    if (taskCursor !== null) tasks.push(...page.tasks.filter(t => !tasks.some(x => x.id === t.id)));
    if (templateCursor !== null) templates.push(...page.templates.filter(t => !templates.some(x => x.id === t.id)));
    taskCursor = taskCursor === null ? null : page.nextTaskCursor;
    templateCursor = templateCursor === null ? null : page.nextTemplateCursor;
    if (!taskCursor && !templateCursor) break;
  }
  return { tasks, templates };
}

async function mine(proof: SessionMutationProof) {
  const tasks: StaffTask[] = [];
  let after: string | null = null;
  for (let pages = 0; pages < 20; pages++) {
    const page = await listTodayStaffTasks(proof, after);
    if (page.state !== "ready") return null;
    tasks.push(...page.tasks.filter(t => !tasks.some(x => x.id === t.id)));
    after = page.nextTaskCursor?.id ?? null;
    if (!after) break;
  }
  return tasks;
}

/** Checklists (Dec 8, 2026; the iPhone's More → Checklists and Home card). Owners and Managers see a day's results for the
 * team and the checklists themselves, and make new ones; Employees and Leads check today's items. A failed read says so;
 * it never shows as "none". */
export default async function ChecklistsPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const session = await requireSession();
  const [proof, workspace, lang, params] = await Promise.all([requireSessionMutationProof(), getWorkspace(), readPageLang(), searchParams]);
  const t = CHECKLISTS_COPY[lang], timeZone = workspace.timeZone, now = today(timeZone);
  const management = session.role === "OWNER" || session.role === "MANAGER";
  const authority = staffTaskAuthority(proof), readAt = new Date().toISOString();
  if (!management) {
    const tasks = await mine(proof).catch(() => null);
    return <CorpPage className="c-page--narrow c-checklists" labelledBy="checklists-title" lang={lang}>
      <CorpNav back={{ href: "/app", label: t.home }} title={t.title} phoneOnly />
      <CorpTitle id="checklists-title" title={t.title} sub={t.myLead} wide />
      <MyChecklists tasks={tasks} authority={authority} timeZone={timeZone} lang={lang} readAt={readAt} />
    </CorpPage>;
  }
  // A day within 30 days either side of today, as the iPhone's pager allows.
  const asked = /^\d{4}-\d{2}-\d{2}$/.test(params.day ?? "") ? params.day! : now;
  const date = asked < addDays(now, -30) || asked > addDays(now, 30) ? now : asked;
  const [ctx, read] = await Promise.all([context(proof).catch(() => null), day(proof, date).catch(() => null)]);
  return <CorpPage className="c-page--narrow c-checklists" labelledBy="checklists-title" lang={lang}>
    <CorpNav back={{ href: "/app/more", label: t.more }} title={t.title} phoneOnly />
    <CorpTitle id="checklists-title" title={t.title} sub={t.lead} wide />
    <OwnerChecklists data={ctx && read ? { places: ctx.places, people: ctx.people, tasks: read.tasks, templates: read.templates } : null}
      authority={authority} timeZone={timeZone} date={date} today={now} lang={lang} readAt={readAt} />
  </CorpPage>;
}
