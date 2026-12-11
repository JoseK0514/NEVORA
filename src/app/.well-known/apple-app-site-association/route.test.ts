import { afterEach, describe, expect, it, rs } from "@rstest/core";
import { GET } from "./route";

describe("Apple account-link association", () => {
  const developmentId = "ABCDEF1234.com.velani.nevora.employee.development";
  const releaseId = "ABCDEF1234.com.velani.nevora";
  const signup = "https://signup.example.invalid";
  const workplace = "https://cafe.portal.example.invalid";

  function setIdentities(invitation: string | undefined, accountLinks?: string) {
    rs.stubEnv("NEVORA_IOS_INVITATION_APP_ID", invitation);
    rs.stubEnv("NEVORA_IOS_ACCOUNT_LINK_APP_ID", accountLinks);
    rs.stubEnv("NEVORA_SIGNUP_ORIGIN", signup);
  }

  function get(origin: string) {
    return GET(new Request(origin + "/.well-known/apple-app-site-association"));
  }

  afterEach(() => rs.unstubAllEnvs());

  it.each([undefined, "TEAMID.com.velani.nevora.employee.development"])(
    "returns an uncached 404 without a valid configured identity (%s)",
    invitationId => {
      setIdentities(invitationId);
      const response = get(workplace);
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    },
  );

  it("preserves the existing installation's activation association", async () => {
    setIdentities(developmentId);
    const response = get(workplace);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/json");
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
    const activationOnly = {
      applinks: { details: [{ appIDs: [developmentId], components: [{ "/": "/activate" }] }] },
    };
    expect(await response.json()).toEqual(activationOnly);
    expect(await get(signup).json()).toEqual(activationOnly);
  });

  it("offers verification to both builds on the signup origin and keeps workplace links", async () => {
    setIdentities(developmentId, releaseId);
    expect(await get(signup).json()).toEqual({ applinks: { details: [
      { appIDs: [developmentId], components: [{ "/": "/activate" }, { "/": "/onboarding/verify" }] },
      { appIDs: [releaseId], components: [{ "/": "/onboarding/verify" }] },
    ] } });
    expect(await get(workplace).json()).toEqual({ applinks: { details: [
      { appIDs: [developmentId], components: [{ "/": "/activate" }] },
      { appIDs: [releaseId], components: [{ "/": "/activate" }, { "/": "/reset-access" }] },
    ] } });
  });

  it("expresses a shared legacy and upgraded identity in one record", async () => {
    setIdentities(releaseId, releaseId);
    expect(await get(signup).json()).toEqual({ applinks: { details: [
      { appIDs: [releaseId], components: [{ "/": "/onboarding/verify" }, { "/": "/activate" }] },
    ] } });
  });

  it("selects the association by the requested host behind a reverse proxy", async () => {
    setIdentities(undefined, releaseId);
    const response = GET(new Request("http://127.0.0.1:43827/.well-known/apple-app-site-association", {
      headers: { host: new URL(signup).host, "x-forwarded-host": new URL(workplace).host },
    }));
    expect(await response.json()).toEqual({ applinks: { details: [
      { appIDs: [releaseId], components: [{ "/": "/onboarding/verify" }] },
    ] } });
  });

  it("refuses mixed teams", () => {
    setIdentities(developmentId, "ZYXWVU4321.com.velani.nevora");
    expect(get(workplace).status).toBe(404);
  });
});
