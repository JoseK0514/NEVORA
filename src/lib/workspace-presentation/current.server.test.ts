import * as rstestOriginal0 from "react" with { rstest: 'importActual' };
import * as rstestOriginal1 from "./modules";
import { beforeEach, expect, it, rs } from '@rstest/core';
const state = rs.hoisted(() => ({ fail: false, missingTable: false, noWorkspace: false, disabled: [] as string[] }));
rs.mock("react",  () => ({ ...(rstestOriginal0), cache: <T,>(fn: T) => fn }));
rs.mock("@/components/module-off", () => ({ ModuleOff: () => null }));
rs.mock("../auth/session", () => ({ getSession: async () => null }));
rs.mock("../data/workspaces", () => ({ getWorkspace: async () => { if (state.noWorkspace) throw Error("fictional: no database"); return { id: "workspace-fictional" }; } }));
rs.mock("./service",  () => {
  const { DEFAULT_MODULES, ALL_MODULES_ON } = rstestOriginal1;
  return { readActivePresentation: async (_id: string, _ex: unknown, options?: { strict?: boolean }) => {
    if (state.fail && options?.strict) throw Error("fictional database blip");
    if (state.missingTable) return { style: undefined, tokens: null, logoAssetId: null, revision: 0, words: "standard", modules: DEFAULT_MODULES };
    return { style: undefined, tokens: null, logoAssetId: null, revision: 1, words: "standard", modules: { ...ALL_MODULES_ON, ...Object.fromEntries(state.disabled.map(id => [id, false])) } };
  } };
});
import { currentPresentation, moduleEnabled } from "./current.server";
beforeEach(() => { state.fail = false; state.missingTable = false; state.noWorkspace = false; state.disabled = []; });

it("P4 module gates read the saved setting", async () => {
  state.disabled = ["payStatements"];
  expect(await moduleEnabled("payStatements")).toBe(false);
  expect(await moduleEnabled("timeOff")).toBe(true);
});
it("P4 when the setting can't be read, pay stays hidden and module gates fail closed", async () => {
  state.fail = true;
  expect((await currentPresentation()).modules.payStatements).toBe(false);
  expect(await moduleEnabled("payStatements")).toBe(false);
  expect(await moduleEnabled("timeOff")).toBe(false);
});
it("P4 a database that never set up presentation, or has no company record yet, keeps pay off", async () => {
  state.missingTable = true;
  expect(await moduleEnabled("payStatements")).toBe(false);
  state.missingTable = false; state.noWorkspace = true;
  expect(await moduleEnabled("payStatements")).toBe(false);
  expect(await moduleEnabled("timeOff")).toBe(true);
});
