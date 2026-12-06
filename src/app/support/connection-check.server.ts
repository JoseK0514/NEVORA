import "server-only";
import type { AuthLang } from "@/lib/auth-copy";
import { SUPPORT_EMAIL } from "@/lib/legal/policies";
import { supportArticle, type SupportTopic } from "./assistant-content";

const MODEL = "claude-haiku-5-5";
const QUESTIONS: Record<SupportTopic, Record<AuthLang, string>> = {
  "sign-in": { en: "I forgot my password. How do I sign in?", es: "Olvidé mi contraseña. ¿Cómo inicio sesión?" },
  work: { en: "Who can help with my shift, time or pay?", es: "¿Quién me puede ayudar con mi turno, ponche o pago?" },
  report: { en: "How do I report an issue in NEVORA?", es: "¿Cómo reporto un problema en NEVORA?" },
};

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

/** Only fixed general intents and the corresponding public article reach Claude. */
export async function reviewSupportTopic(
  topic: SupportTopic,
  language: AuthLang,
  { apiKey, request = fetch }: {
    apiKey?: string;
    request?: (url: string, init: RequestInit) => Promise<Response>;
  } = {},
) {
  const blocks = supportArticle(topic, language);
  const support = { article: blocks, contact: `mailto:${SUPPORT_EMAIL}` };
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
        system: "Route this general NEVORA support question using the supplied public article. Reply with exactly answer if the article covers the question. Reply with exactly escalate if human support is needed.",
        messages: [{ role: "user", content: JSON.stringify({ question: QUESTIONS[topic][language], article: blocks }) }],
      }),
    });
    if (!res.ok) return fallback;
    const decision = readDecision(await res.json());
    return decision ? { ...support, connection: "responded", decision } as const : fallback;
  } catch {
    return fallback;
  }
}

export const checkSignInSupport = (language: AuthLang, options?: Parameters<typeof reviewSupportTopic>[2]) =>
  reviewSupportTopic("sign-in", language, options);
