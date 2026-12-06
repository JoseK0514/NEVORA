import { isAuthLang } from "@/lib/auth-copy";
import { consumeAuthLimit } from "@/lib/auth/login-limits";
import { getSession } from "@/lib/auth/session";
import { isManagerRole } from "@/lib/auth/permissions";
import { readClockerJson } from "@/lib/clocker/json-body";
import { neonNotificationExecutor } from "@/lib/data/sql-executor";
import { correctionBoundaryResponse, correctionJson } from "@/lib/time-corrections/http.server";
import { isSupportTopic } from "@/app/support/assistant-content";
import { reviewSupportTopic } from "@/app/support/connection-check.server";
import { supportAiAvailable } from "@/app/support/runtime.server";

export const runtime = "nodejs";

const unavailable = () => correctionJson({ decision: null });

export async function POST(request: Request) {
  const rejected = correctionBoundaryResponse(request, true, "x-nevora-support", 512);
  if (rejected) return rejected;
  if (!supportAiAvailable()) return unavailable();
  try {
    const session = await getSession();
    if (!session) return correctionJson({ decision: null }, 401);
    const value: unknown = await readClockerJson(request, 512, 2_000);
    if (!value || typeof value !== "object" || Object.keys(value).length !== 2 ||
        !("topic" in value) || !("language" in value) ||
        !isSupportTopic(value.topic) || !isAuthLang(value.language)) {
      return correctionJson({ decision: null }, 400);
    }
    if (value.topic === "work" && isManagerRole(session.role)) {
      return correctionJson({ decision: null }, 403);
    }
    const executor = neonNotificationExecutor();
    if (!await consumeAuthLimit("support-assistant-user", session.id, 4, executor) ||
        !await consumeAuthLimit("support-assistant-total", "all", 75, executor)) {
      return unavailable();
    }
    const result = await reviewSupportTopic(value.topic, value.language, {
      apiKey: process.env.NEVORA_SUPPORT_ANTHROPIC_API_KEY,
    });
    return correctionJson({ decision: result.decision });
  } catch {
    return unavailable();
  }
}
