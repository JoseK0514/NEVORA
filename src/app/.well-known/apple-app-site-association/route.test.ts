import { afterEach, describe, expect, it } from "@rstest/core";
import { GET } from "./route";

describe("Apple invitation association", () => {
  const originalId = process.env.NEVORA_IOS_INVITATION_APP_ID;

  function setAppId(value: string | undefined) {
    if (value === undefined) {
      delete process.env.NEVORA_IOS_INVITATION_APP_ID;
    } else {
      process.env.NEVORA_IOS_INVITATION_APP_ID = value;
    }
  }

  afterEach(() => setAppId(originalId));

  it.each([undefined, "TEAMID.com.velani.nevora.employee.development"])(
    "is unavailable when this deployment has no valid app identity (%s)",
    (value) => {
      setAppId(value);
      const response = GET();
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    },
  );

  it("serves cacheable JSON linking only account activation to the configured app", async () => {
    const appId = "ABCDEF1234.com.velani.nevora.employee.development";
    setAppId(appId);

    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/json");
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(await response.json()).toEqual({
      applinks: { details: [{ appIDs: [appId], components: [{ "/": "/activate" }] }] },
    });
  });
});
