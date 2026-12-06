import { SUPPORT, type Block } from "@/lib/legal/policies";
import { SUPPORT_ES } from "./copy";
import type { AuthLang } from "@/lib/auth-copy";

const section = (heading: string) => SUPPORT.sections.find(item => item.heading === heading)?.blocks ?? [];

export const supportTopics = ["sign-in", "work", "report"] as const;
export type SupportTopic = (typeof supportTopics)[number];
export const isSupportTopic = (value: unknown): value is SupportTopic =>
  supportTopics.some(topic => topic === value);

const articles: Record<SupportTopic, Record<AuthLang, Block[]>> = {
  "sign-in": { en: section("Signing in"), es: SUPPORT_ES.signIn },
  work: { en: section("Questions about your work"), es: SUPPORT_ES.work },
  report: { en: [...section("Contact support").slice(1), ...section("Reporting content")], es: SUPPORT_ES.report },
};

export function supportArticle(topic: SupportTopic, language: AuthLang) {
  return articles[topic][language];
}

const terms: Record<SupportTopic, RegExp> = {
  "sign-in": /\b(sign[ -]?in|log[ -]?in|password|contrasena|iniciar sesion|inicio de sesion|iniciar mi sesion|recovery code|codigo de recuperacion)\b/,
  work: /\b(shift|shifts|time off|pay|payroll|schedule|turno|turnos|dia libre|dias libres|pago|pagos|nomina|horario|horarios|ponche|ponches|punch|punches)\b/,
  report: /\b(report|bug|error|crash|crashes|reportar|falla|fallo|no carga|doesn.t load|won.t load)\b/,
};

/** Work from general intent only. The question itself stays in the browser. */
export function identifySupportTopic(question: string, topics: readonly SupportTopic[]): SupportTopic | null {
  const text = question.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const matches = topics.filter(topic => terms[topic].test(text));
  if (matches.includes("sign-in")) return "sign-in";
  return matches.length === 1 ? matches[0] : null;
}

export const supportAssistantCopy = {
  en: {
    title: "Ask NEVORA Support",
    label: "What do you need help with?",
    hint: "Leave out passwords, codes and personal details.",
    submit: "Get help",
    pending: "Finding help…",
    source: "From NEVORA Help",
    handoff: "Email NEVORA Support for help with this question.",
    contact: "Email support",
    copyEmail: "Copy email address",
    copied: "Email address copied",
    topics: { "sign-in": "I can’t sign in", work: "Shifts, time or pay", report: "Report a problem" },
  },
  es: {
    title: "Pregúntale a NEVORA",
    label: "¿Con qué necesitas ayuda?",
    hint: "Evita incluir contraseñas, códigos o datos personales.",
    submit: "Buscar ayuda",
    pending: "Buscando ayuda…",
    source: "De la ayuda de NEVORA",
    handoff: "Escríbele al equipo de ayuda de NEVORA para esta consulta.",
    contact: "Escríbenos por correo",
    copyEmail: "Copiar correo electrónico",
    copied: "Correo electrónico copiado",
    topics: { "sign-in": "No puedo iniciar sesión", work: "Turnos, ponches o pago", report: "Reportar un problema" },
  },
} satisfies Record<AuthLang, {
  title: string; label: string; hint: string; submit: string; pending: string; source: string;
  handoff: string; contact: string; copyEmail: string; copied: string; topics: Record<SupportTopic, string>;
}>;
