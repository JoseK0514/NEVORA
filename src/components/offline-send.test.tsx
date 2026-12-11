// Web catch-up, gap 5 (Dec 9, 2026): a request started offline waits, and goes on one tap when the connection is back.
import {renderToStaticMarkup} from "react-dom/server";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {describe, expect, it, rs} from "@rstest/core";

rs.mock("@/lib/i18n/portal-lang", () => ({usePortalLang: () => "en"}));
const {OFFLINE_SEND_COPY, OfflineSendNote, offlineSendCopy} = await import("./offline-send");

const source = (path: string) => readFileSync(join(__dirname, "../..", path), "utf8");

describe("the words", () => {
  it("are the plan's, in English and Spanish, with no exclamation marks or em dashes", () => {
    expect(Object.keys(OFFLINE_SEND_COPY.es).sort()).toEqual(Object.keys(OFFLINE_SEND_COPY.en).sort());
    expect(OFFLINE_SEND_COPY.es.sendWhenBack).toBe("Enviar cuando vuelvas a tener conexión");
    expect(OFFLINE_SEND_COPY.en.backOnline).toBe("You’re back online. Your request is ready to send.");
    expect(JSON.stringify(OFFLINE_SEND_COPY)).not.toMatch(/[!¡—]/);
    expect(offlineSendCopy("fr")).toBe(OFFLINE_SEND_COPY.en);
  });
});

describe("the note over the send button", () => {
  it("says nothing online, and the offline line when offline, in the form's language", () => {
    const online = renderToStaticMarkup(<OfflineSendNote online className="c-note" />);
    expect(online).toBe('<p class="sr-only" role="status"></p>');
    const offline = renderToStaticMarkup(<OfflineSendNote online={false} className="c-note" lang="es" />);
    expect(offline).toContain('<p class="c-note" data-offline="">No tienes conexión. Lo guardamos aquí hasta que vuelvas.</p>');
  });
});

describe("the forms", () => {
  it.each([
    ["src/app/app/requests/time-off-signature.tsx", "disabled={(partialDay && timesInvalid) || !online}>{online ? t.sendRequest : o.sendWhenBack}"],
    ["src/components/employee-mobile/timeoff.tsx", "disabled={locked||!read.enabled||(!online&&!pending)}>{pending?t.sending:online?t.send:offlineSendCopy(lang).sendWhenBack}"],
    ["src/components/reviewed-callout-form.tsx", "disabled={!fields || !online}"],
    ["src/components/employee-time-corrections.tsx", "||!effective||!online)}>"],
  ])("%s waits for the connection", (path, guard) => {
    const file = source(path);
    expect(file).toContain(guard);
    expect(file).toContain("<OfflineSendNote online={online}");
  });
  it("keeps nothing typed in tab storage (the forms' own rule)", () => {
    expect(source("src/components/offline-send.tsx")).not.toMatch(/sessionStorage|localStorage/);
    expect(source("src/components/employee-mobile/timeoff.tsx")).toContain("Keep notes and dates out of tab storage.");
  });
  it("says an offline failure as offline, not as a sign-in problem", () => {
    expect(source("src/app/app/requests/time-off-signature.tsx")).toContain("{offlineFailure ? o.notSentOffline : <>{t.notSentBefore}");
  });
});
