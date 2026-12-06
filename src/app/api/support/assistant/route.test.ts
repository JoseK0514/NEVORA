import { beforeEach, describe, expect, it, rs } from "@rstest/core";
import { getSession } from "@/lib/auth/session";
import { consumeAuthLimit } from "@/lib/auth/login-limits";
import { reviewSupportTopic } from "@/app/support/connection-check.server";
import { supportAiAvailable } from "@/app/support/runtime.server";
import { identifySupportTopic, supportTopics } from "@/app/support/assistant-content";
import { POST } from "./route";

rs.mock("@/lib/auth/session", () => ({ getSession: rs.fn() }));
rs.mock("@/lib/auth/login-limits", () => ({ consumeAuthLimit: rs.fn() }));
rs.mock("@/lib/data/sql-executor", () => ({ neonNotificationExecutor: rs.fn() }));
rs.mock("@/app/support/connection-check.server", () => ({ reviewSupportTopic: rs.fn() }));
rs.mock("@/app/support/runtime.server", () => ({ supportAiAvailable: rs.fn() }));

const fakeSession = { id: "fixture employee", role: "EMPLOYEE" } as NonNullable<Awaited<ReturnType<typeof getSession>>>;
const valid = { topic: "sign-in", language: "es" };
const request = (body: object, origin = "http://localhost:3047") => new Request("http://localhost:3047/api/support/assistant", {
  method: "POST",
  headers: { origin, "content-type": "application/json", "x-nevora-support": "1" },
  body: JSON.stringify(body),
});

beforeEach(() => {
  rs.resetAllMocks();
  rs.mocked(supportAiAvailable).mockReturnValue(true);
  rs.mocked(getSession).mockResolvedValue(fakeSession);
  rs.mocked(consumeAuthLimit).mockResolvedValue(true);
  rs.mocked(reviewSupportTopic).mockResolvedValue({
    article: [], contact: "mailto:support@thevelani.com", connection: "responded", decision: "answer",
  });
});

describe("bounded support routing", () => {
  it.each([
    ["I forgot my password", "sign-in"],
    ["Olvidé mi contraseña", "sign-in"],
    ["¿Quién me puede ayudar con el ponche?", "work"],
    ["The page won't load", "report"],
    ["La pantalla no carga", "report"],
    ["There is a shift error", null],
    ["I need someone to look into this", null],
  ])("routes a general intent locally for %s", (question, topic) => {
    expect(identifySupportTopic(question, supportTopics)).toBe(topic);
  });

  it("rejects cross-site requests and untrusted extra fields before the model", async () => {
    expect((await POST(request(valid, "https://example.invalid"))).status).toBe(403);
    expect((await POST(request({ ...valid, question: "private fixture" }))).status).toBe(400);
    expect(reviewSupportTopic).not.toHaveBeenCalled();
  });

  it("rejects unsigned and ineligible sessions", async () => {
    rs.mocked(getSession).mockResolvedValueOnce(null).mockResolvedValueOnce({ ...fakeSession, role: "OWNER" });
    expect((await POST(request(valid))).status).toBe(401);
    expect((await POST(request({ topic: "work", language: "es" }))).status).toBe(403);
    expect(reviewSupportTopic).not.toHaveBeenCalled();
  });

  it("returns the decision and enforces individual and global limits before Claude", async () => {
    const response = await POST(request(valid));
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ decision: "answer" });
    expect(consumeAuthLimit).toHaveBeenNthCalledWith(1, "support-assistant-user", fakeSession.id, 4, undefined);
    expect(consumeAuthLimit).toHaveBeenNthCalledWith(2, "support-assistant-total", "all", 75, undefined);
    expect(reviewSupportTopic).toHaveBeenCalledWith("sign-in", "es", { apiKey: undefined });
  });

  it("keeps local help available when the feature is off, throttled or unavailable", async () => {
    rs.mocked(supportAiAvailable).mockReturnValueOnce(false);
    expect(await (await POST(request(valid))).json()).toEqual({ decision: null });
    rs.mocked(consumeAuthLimit).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await (await POST(request(valid))).json()).toEqual({ decision: null });
    rs.mocked(consumeAuthLimit).mockRejectedValueOnce(new Error("fictional storage outage"));
    expect(await (await POST(request(valid))).json()).toEqual({ decision: null });
    expect(reviewSupportTopic).not.toHaveBeenCalled();
  });
});
