import { describe, expect, it, rs } from "@rstest/core";
import { SUPPORT_EMAIL } from "@/lib/legal/policies";
import { checkSignInSupport } from "./connection-check.server";

const fixtureKey = "fictional-support-key";
const reply = (text: string, stopReason = "end_turn") => ({
  type: "message",
  role: "assistant",
  model: "claude-haiku-5-5",
  stop_reason: stopReason,
  content: [{ type: "text", text }],
});

describe("NEVORA sign-in support connection check", () => {
  it.each([
    ["en", "I forgot my password. How do I sign in?", "Forgot password?"],
    ["es", "Olvidé mi contraseña. ¿Cómo inicio sesión?", "¿Olvidaste tu contraseña?"],
  ] as const)("uses the existing %s article with a fictional question", async (language, question, label) => {
    const request = rs.fn(async (_url: string, _init: RequestInit) => Response.json(reply("answer")));
    const result = await checkSignInSupport(language, { apiKey: fixtureKey, request });
    expect(result).toMatchObject({ connection: "responded", decision: "answer", contact: `mailto:${SUPPORT_EMAIL}` });
    expect(JSON.stringify(result.article)).toContain(label);
    expect(result.article[0]).toMatchObject({ p: expect.arrayContaining([{ href: "/forgot-access", text: label }]) });
    expect(request).toHaveBeenCalledTimes(1);
    const [url, init] = request.mock.calls[0];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(init).toMatchObject({
      method: "POST",
      redirect: "error",
      headers: { "x-api-key": fixtureKey, "anthropic-version": "2026-10-21" },
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ model: "claude-haiku-5-5", max_tokens: 48, thinking: { type: "disabled" } });
    expect(body.messages).toEqual([{ role: "user", content: JSON.stringify({ question, article: result.article }) }]);
    expect(body).not.toHaveProperty("tools");
    expect(String(init.body)).not.toContain(fixtureKey);
  });

  it("provides the article and mailbox link without a Support credential", async () => {
    const request = rs.fn();
    const result = await checkSignInSupport("es", { request });
    expect(result).toMatchObject({ connection: "skipped", decision: null, contact: `mailto:${SUPPORT_EMAIL}` });
    expect(result.article).toHaveLength(1);
    expect(request).not.toHaveBeenCalled();
  });

  it("returns an escalation decision with the existing mailbox link", async () => {
    const request = async () => Response.json(reply("escalate"));
    await expect(checkSignInSupport("en", { apiKey: fixtureKey, request })).resolves.toMatchObject({
      connection: "responded", decision: "escalate", contact: `mailto:${SUPPORT_EMAIL}`,
    });
  });

  it.each([
    ["rate limit", () => new Response(null, { status: 429 })],
    ["provider outage", () => new Response(null, { status: 503 })],
    ["malformed JSON", () => new Response("{")],
    ["refusal", () => Response.json(reply("answer", "refusal"))],
    ["unrecognized output", () => Response.json(reply("nonapproved copy"))],
    ["unexpected model", () => Response.json({ ...reply("answer"), model: "unexpected" })],
    ["tool block", () => Response.json({ ...reply("answer"), content: [{ type: "tool_use" }] })],
    ["timeout", () => { throw new DOMException("Request timed out", "TimeoutError"); }],
  ] as const)("keeps local help available after %s", async (_name, failure) => {
    const request = rs.fn(async () => failure());
    const local = await checkSignInSupport("en");
    const result = await checkSignInSupport("en", { apiKey: fixtureKey, request });
    expect(result).toEqual({ ...local, connection: "unavailable" });
    expect(request).toHaveBeenCalledTimes(1);
  });
});
