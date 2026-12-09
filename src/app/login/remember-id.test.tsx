// Web catch-up, gap 4 (Dec 9, 2026): Remember me keeps the ID in this browser and nothing else.
import {renderToStaticMarkup} from "react-dom/server";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {describe, expect, it} from "@rstest/core";
import {AUTH_COPY} from "@/lib/auth-copy";
import {REMEMBER_KEY, RememberId, readKept, writeKept} from "./remember-id";

const memory = () => { const map = new Map<string, string>(); return {map, getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value); }}; };

describe("what Remember me keeps", () => {
  it("is on by default and keeps nothing until a sign-in is sent", () => {
    expect(readKept(null)).toEqual({on: true, id: null});
    expect(readKept(memory())).toEqual({on: true, id: null});
  });
  it("keeps the ID typed while on, and only the choice while off", () => {
    const store = memory();
    writeKept(store, true, "  EMP-1042 ");
    expect(JSON.parse(store.map.get(REMEMBER_KEY)!)).toEqual({on: true, id: "EMP-1042"});
    expect(readKept(store)).toEqual({on: true, id: "EMP-1042"});
    writeKept(store, false, "EMP-1042");
    expect(JSON.parse(store.map.get(REMEMBER_KEY)!)).toEqual({on: false});
    expect(readKept(store)).toEqual({on: false, id: null});
  });
  it("never keeps a password field, and ignores what it didn't write", () => {
    const store = memory();
    store.map.set(REMEMBER_KEY, JSON.stringify({on: true, id: "x".repeat(201)}));
    expect(readKept(store).id).toBeNull();
    store.map.set(REMEMBER_KEY, "not json");
    expect(readKept(store)).toEqual({on: true, id: null});
    store.map.set(REMEMBER_KEY, JSON.stringify({on: true, id: 42, password: "secret"}));
    expect(readKept(store)).toEqual({on: true, id: null});
  });
  it("says nothing when storage is blocked", () => {
    const blocked = {getItem: () => { throw Error("SecurityError"); }, setItem: () => { throw Error("QuotaExceededError"); }};
    expect(readKept(blocked)).toEqual({on: true, id: null});
    expect(() => writeKept(blocked, true, "EMP-1")).not.toThrow();
  });
});

describe("the switch", () => {
  it("is a labelled switch, on at first paint, in English and Spanish", () => {
    for (const lang of ["en", "es"] as const) {
      const t = AUTH_COPY[lang];
      const out = renderToStaticMarkup(<RememberId label={t.rememberMe} line={t.rememberMeLine} idInput="login-employee-id" passwordInput="login-password" />);
      expect(out).toContain(`<b id="login-remember-label">${t.rememberMe}</b><i id="login-remember-line">${t.rememberMeLine}</i>`);
      expect(out).toContain('<input id="login-remember" type="checkbox" role="switch" class="q-tog" aria-labelledby="login-remember-label" aria-describedby="login-remember-line" checked=""/>');
      expect(out).not.toContain('name="');
    }
    expect(AUTH_COPY.es.rememberMe).toBe("Recordarme");
    expect(AUTH_COPY.es.rememberMeLine).toBe("Guarda tu ID en este dispositivo");
  });
  it("sits under the password on the sign-in page, and the server action is unchanged", () => {
    const page = readFileSync(join(__dirname, "page.tsx"), "utf8");
    expect(page.indexOf('id="login-password"')).toBeLessThan(page.indexOf("<RememberId"));
    expect(page.indexOf("<RememberId")).toBeLessThan(page.indexOf("<LoginSubmit"));
    expect(readFileSync(join(__dirname, "actions.ts"), "utf8")).not.toMatch(/remember/i);
  });
});

describe("filling the kept ID", () => {
  it("tells the field's own listeners, as typing would (the access journey's draft ID)", () => {
    const source = readFileSync(join(__dirname, "remember-id.tsx"), "utf8");
    expect(source).toMatch(/id\.value = kept\.id;[\s\S]{0,200}id\.dispatchEvent\(new Event\("input", \{ bubbles: true \}\)\)/);
  });
});
