import { PortalLangProvider } from '@/lib/i18n/portal-lang';
import { describe, expect, it } from '@rstest/core';
import { renderToStaticMarkup } from "react-dom/server";
import { AvailabilityTeamList, matchesAvailabilityFilter, type AvailabilityReviewEmployee } from "./availability-team-list";

const base: AvailabilityReviewEmployee = { employeeId: "fictional-employee", employeeName: "Avery Rivera", state: "NOT_SUBMITTED", submitted: false, windowCount: 0, locationName: "Main Office", windows: [] };

describe("availability review filters", () => {
  it("keeps a missing submission distinct from an intentional unavailable submission", () => {
    const missing = base;
    const unavailable = { ...base, state: "SUBMITTED_UNAVAILABLE" as const, submitted: true };
    expect(matchesAvailabilityFilter(missing, "missing")).toBe(true);
    expect(matchesAvailabilityFilter(missing, "unavailable")).toBe(false);
    expect(matchesAvailabilityFilter(missing, "submitted")).toBe(false);
    expect(matchesAvailabilityFilter(unavailable, "missing")).toBe(false);
    expect(matchesAvailabilityFilter(unavailable, "unavailable")).toBe(true);
    expect(matchesAvailabilityFilter(unavailable, "submitted")).toBe(true);
  });
  it("retains submission status after the deadline locks the week", () => {
    const missing = { ...base, state: "LOCKED" as const };
    const submitted = { ...base, state: "LOCKED" as const, submitted: true, windowCount: 3 };
    const unavailable = { ...submitted, windowCount: 0 };
    expect(matchesAvailabilityFilter(missing, "missing")).toBe(true);
    expect(matchesAvailabilityFilter(submitted, "submitted")).toBe(true);
    expect(matchesAvailabilityFilter(submitted, "unavailable")).toBe(false);
    expect(matchesAvailabilityFilter(unavailable, "unavailable")).toBe(true);
    expect([missing, submitted, unavailable].every(item => matchesAvailabilityFilter(item, "all"))).toBe(true);
  });
  it.each([
    { submitted: false, message: "Ask the employee to confirm when they can work this week." },
    { submitted: true, message: "The employee submitted this week with no available hours." },
  ])("opens the availability status in place when submitted is $submitted", ({submitted, message}) => {
    const html = renderToStaticMarkup(<AvailabilityTeamList planning employees={[{...base, submitted}]} />);
    expect(html).toContain("<summary");
    expect(html).toContain(message);
    expect(html).not.toContain("/app/employees/");
  });
  it("renders every submitted window, including two windows on the same day", () => {
    const html = renderToStaticMarkup(<AvailabilityTeamList employees={[{ ...base, state: "SUBMITTED", submitted: true, windowCount: 2, windows: [{ id: "am", dayOfWeek: 1, startTime: "06:00", endTime: "10:00" }, { id: "pm", dayOfWeek: 1, startTime: "18:00", endTime: "24:00" }] }]} employeeId={base.employeeId} />).replace(/\u00a0/g, " ");
    expect(html).toContain('id="employee-fictional-employee"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain("6:00 AM");
    expect(html).toContain("10:00 AM");
    expect(html).toContain("6:00 PM");
    expect(html).toContain("12:00 AM");
    // Phase 2 (C10): the hours are one quiet block of day and time, a pair per window.
    expect(html.match(/<dt>/g)).toHaveLength(2);
  });
  it("preserves the server-formatted update label across browser locales", () => {
    const html = renderToStaticMarkup(<AvailabilityTeamList employees={[{ ...base, updatedAt: "2026-10-12T12:15:00Z", updatedLabel: "Oct 12, 8:15 AM" }]} />);
    expect(html).toContain("Updated Oct 12, 8:15 AM");
    expect(html).not.toContain("Oct 12 at 8:15 AM");
  });
  // Reminders (U10): a reminder is offered only for people who have not sent, and only when the page was handed the
  // session's authority, the week and its open deadline.
  const remind = { authority: "a".repeat(64), timeZone: "America/Puerto_Rico", actor: "OWNER" as const, weekStart: "2026-11-23", expectedDeadline: "2026-11-20T21:00:00.000Z", week: "Nov 23" };
  it("marks the not-sent rows for a reminder only when reminders are offered", () => {
    const sent = { ...base, employeeId: "fictional-sent", state: "SUBMITTED" as const, submitted: true, windowCount: 1, windows: [{ id: "am", dayOfWeek: 1, startTime: "06:00", endTime: "10:00" }] };
    const offered = renderToStaticMarkup(<AvailabilityTeamList employees={[base, sent]} remind={remind} />);
    expect(offered).toMatch(/<li[^>]*id="employee-fictional-employee"[^>]*data-remind=""/);
    expect(renderToStaticMarkup(<AvailabilityTeamList employees={[base, sent]} employeeId="fictional-sent" remind={remind} />)).not.toContain("data-remind");
    const without = renderToStaticMarkup(<AvailabilityTeamList employees={[base, sent]} />);
    expect(without).not.toContain("data-remind");
    expect(without).not.toContain("b-rem");
    // Nothing is offered or sent by drawing the page: the control appears only after the browser reads eligibility.
    expect(offered).not.toMatch(/<button[^>]*b-rem__/);
  });
  it("says why nobody can be reminded when the week has no deadline", () => {
    expect(renderToStaticMarkup(<AvailabilityTeamList employees={[base]} missingDeadlineHref="/app/availability?week=2026-12-14&edit=deadline" />)).toContain('<a href="/app/availability?week=2026-12-14&amp;edit=deadline&amp;filter=missing">Set a deadline</a> to send reminders.');
    expect(renderToStaticMarkup(<AvailabilityTeamList employees={[base]} />)).not.toContain("Set a deadline");
  });
});

it.each([['en', 'Usual hours', 'Week not submitted'], ['es', 'Horario habitual', 'Semana sin enviar']] as const)('labels unsubmitted usual hours in the missing list in %s', (lang, source, status) => {
  const html = renderToStaticMarkup(<PortalLangProvider lang={lang}><AvailabilityTeamList initialFilter="missing" employees={[{...base, windows:[{id:'usual', dayOfWeek:1, startTime:'07:00', endTime:'15:00', source:'NORMAL'}]}]} /></PortalLangProvider>);
  const summary = html.match(/<summary[^>]*>([\s\S]*?)<\/summary>/)?.[1] ?? '';
  expect(summary).toContain('Avery Rivera');
  expect(summary).toContain(source);
  expect(summary).toContain(status);
  expect(html).toContain('7:00');
  expect(matchesAvailabilityFilter({...base, windows:[]}, 'submitted')).toBe(false);
});
