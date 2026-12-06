import "server-only";
import type { AuthLang } from "@/lib/auth-copy";
import { SUPPORT, SUPPORT_EMAIL } from "@/lib/legal/policies";
import { SUPPORT_ES } from "./copy";

const MODEL = "claude-haiku-5-5";
const SIGN_IN_QUESTIONS = {
  en: "I forgot my password. How do I sign in?",
  es: "Olvidé mi contraseña. ¿Cómo inicio sesión?",
} satisfies Record<AuthLang, string>;

function readDecision(value: unknown) {
  if (typeof value !== "object" || !value) return null;
  const message = value as Record<string, unknown>;
  if (message.type !== "message" || message.role !== "assistant" ||
      message.model !== MODEL || message.stop_reason !== "end_turn" ||
      !Array.isArray(message.content) || message.content.length !== 1) return null;

  const [block] = message.content;
  if (block?.type !== "text" || typeof block.text !== "string") return null;
  const decision = block.text.trim();
  return decision === "answer" || decision === "escalate" ? decision : null;
}

/** Internal connectivity check with fixed fictional input and public support text. */
export async function checkSignInSupport(
  language: AuthLang,
  { apiKey, request = fetch }: {
    apiKey?: string;
    request?: (url: string, init: RequestInit) => Promise<Response>;
  } = {},
) {
  const blocks = language === "es" ? SUPPORT_ES.signIn :
    SUPPORT.sections.find(section => section.heading === "Signing in")?.blocks;
  const support = { article: blocks ?? [], contact: `mailto:${SUPPORT_EMAIL}` };
  const key = apiKey?.trim();
  if (!key || !blocks?.length) return { ...support, connection: "skipped", decision: null } as const;

  const fallback = { ...support, connection: "unavailable", decision: null } as const;
  try {
    const res = await request("https://api.anthropic.com/v1/messages", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2026-10-21",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 48,
        thinking: { type: "disabled" },
        system: "This is a NEVORA support connectivity check. Use the supplied public article. Reply with exactly answer if the article covers the question. Reply with exactly escalate if human support is needed.",
        messages: [{ role: "user", content: JSON.stringify({ question: SIGN_IN_QUESTIONS[language], article: blocks }) }],
      }),
    });
    if (!res.ok) return fallback;
    const decision = readDecision(await res.json());
    return decision ? { ...support, connection: "responded", decision } as const : fallback;
  } catch {
    return fallback;
  }
}
