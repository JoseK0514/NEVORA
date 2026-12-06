// Signed-in Spanish (es-rest): Help's frame and reply-time note follow the person's language.
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, rs } from '@rstest/core';

const fixture = rs.hoisted(() => ({ role: "OWNER", lang: "es", payroll: false, native: false }));
rs.mock("next/link", () => ({ default: ({ href, children, prefetch: _prefetch, ...props }: ComponentProps<"a"> & { prefetch?: boolean }) => createElement("a", { href, ...props }, children) }));
rs.mock("next/navigation", () => ({ usePathname: () => "/app/help", useRouter: () => ({ refresh: () => undefined }) }));
rs.mock("@/lib/auth/session", () => ({ requireSession: async () => ({ id: "fictional", role: fixture.role, firstName: "Ana", lastName: "Colón" }),
  requireSessionMutationProof: async () => ({ employee: { id: "fictional", role: fixture.role }, sessionTokenHash: "a".repeat(64) }) }));
rs.mock("@/lib/payroll/service", () => ({ payrollFeatureEnabled: () => fixture.payroll, readPayrollCapabilities: async () => ({enabled:true,canReview:true,internalCalculatorAvailable:fixture.native}) }));
rs.mock("@/lib/workspace-presentation/current.server", () => ({ currentBrand: async () => ({ words: "standard", modules: {timeOff:true, marketplace:true, updates:true, payStatements:true, breaks:true} }) }));
rs.mock("@/lib/i18n/page-lang.server", () => ({ readPageLang: async () => fixture.lang }));

import HelpPage from "./page";
import { HELP_COPY } from "./help-copy";

beforeEach(() => { fixture.role = "OWNER"; fixture.lang = "es"; fixture.payroll=false; fixture.native=false; });
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/[\s ]+/g, " ").trim();
const spanishResponse = "Procuramos responder a las consultas de soporte y privacidad en un plazo de dos días laborables.";

it("has a Spanish entry for every English one", () => {
  expect(Object.keys(HELP_COPY.es).sort()).toEqual(Object.keys(HELP_COPY.en).sort());
});

it("draws Help's frame in Puerto Rico Spanish", async () => {
  const html = renderToStaticMarkup(await HelpPage());
  const out = text(html);
  for (const words of ["Ayuda", "Contacto", "Escribir a soporte", "No envíes datos privados por correo electrónico", "Preguntas comunes", "No puedo iniciar sesión", "Cómo hacerlo", "Aprobar tarjetas de tiempo"])
    expect(out).toContain(words);
  // The support answers (src/lib/legal) stay as published, so only the frame is checked for English.
  for (const english of ["Keep private details", "Common questions", "I can’t sign in", "How to", "Approve timecards"]) expect(out).not.toContain(english);
  expect(html).toContain('lang="es"');
  expect(html).toContain(`<p class="c-note c-help__note"><span>${spanishResponse}</span></p>`);
});

it.each(["EMPLOYEE", "LEAD"])("keeps the support-hours link with the approved Spanish note for %s", async (role) => {
  fixture.role = role;
  const html = renderToStaticMarkup(await HelpPage());
  expect(html).toContain(`<p class="eb-help-note">${spanishResponse} <a`);
  expect(html).toMatch(/<a[^>]*href="\/app\/profile\/support"[^>]*>Horario de soporte<\/a>/);
  expect(html).toContain(`<p class="c-note c-help__note"><span>${spanishResponse}</span></p>`);
});

it("keeps the published English response and support-hours link", async () => {
  fixture.lang = "en";
  fixture.role = "EMPLOYEE";
  const html = renderToStaticMarkup(await HelpPage());
  expect(html).toContain(`<p class="c-note c-help__note"><span>${HELP_COPY.en.supportResponseTime}</span></p>`);
  expect(html).toContain('<p class="eb-help-note">We aim to respond to support and privacy inquiries within two business days. <a');
  expect(html).toMatch(/<a[^>]*href="\/app\/profile\/support"[^>]*>Support hours<\/a>/);
});


it.each(['OWNER', 'MANAGER'])('keeps %s Help policy links in the current language with a fixed Help return', async role => {
  fixture.role = role;
  const html = renderToStaticMarkup(await HelpPage());
  for (const slug of ['privacy', 'terms', 'account-deletion']) expect(html).toContain(`href="/${slug}?returnTo=%2Fapp%2Fhelp&amp;lang=es"`);
  expect(html).not.toContain('href="/app/profile/privacy"');
});


it.each(["en", "es"])("names actual schedule and external pay destinations in %s", async lang => {
  fixture.lang=lang; fixture.payroll=true;
  const html=renderToStaticMarkup(await HelpPage());
  expect(html).toContain(lang==='en'?'Review and publish a week':'Revisar y publicar una semana');
  expect(html).toContain(lang==='en'?'Manage pay statements':'Administrar comprobantes de pago');
  expect(html).toContain('href="/app/schedule/publish"');
  expect(html).toContain('href="/app/payroll"');
  expect(html).not.toContain(lang==='en'?'Prepare payroll':'Preparar la nómina');
  fixture.native=true;
  const native=renderToStaticMarkup(await HelpPage());
  expect(native).toContain(lang==='en'?'Prepare payroll':'Preparar la nómina');
  expect(native).not.toContain(lang==='en'?'Manage pay statements':'Administrar comprobantes de pago');
});

// Wave 3 (finding 20, Jose, Dec 2, 2026): the Owner's three urgent questions, each ending with the page to open.
it.each(["en", "es"])("answers the Owner's tablet, wrong-schedule and missed clock-out questions in %s", async lang => {
  fixture.lang = lang;
  const html = renderToStaticMarkup(await HelpPage()), out = text(html), t = HELP_COPY[lang as "en" | "es"];
  for (const words of [t.tabletQ, t.wrongScheduleQ, t.noClockOutQ, t.tabletGo, t.wrongScheduleGo, t.noClockOutGo]) expect(out).toContain(words);
  for (const href of ["/app/settings/clocker/pins", "/app/schedule", "/app/timecards"])
    expect(html).toMatch(new RegExp(`<details class="c-help__q">(?:(?!</details>).)*href="${href}"`, "s"));
  expect(out).toContain(lang === "en" ? "Close open punch" : "Cerrar ponche abierto");
  // "How to" stays links (Jose, Dec 2, 2026).
  expect(html).toContain('href="/app/settings/clocker"');
});

it.each(["MANAGER", "EMPLOYEE"])("keeps the Owner's questions off Help for %s", async role => {
  fixture.role = role; fixture.lang = "en";
  const out = text(renderToStaticMarkup(await HelpPage()));
  for (const words of [HELP_COPY.en.tabletQ, HELP_COPY.en.wrongScheduleQ, HELP_COPY.en.noClockOutQ]) expect(out).not.toContain(words);
});
