import { expect, it, rs } from '@rstest/core';
import { bindAdvisorLifecycle } from "./lifecycle";
it("keeps a visible second window active, rechecks storage and permanently retires on signout", () => {
  const win = new EventTarget();
  let focused = true;
  const doc = Object.assign(new EventTarget(), {
    visibilityState: "visible" as const,
    hasFocus: () => focused,
  });
  const controller = { start: rs.fn(), pause: rs.fn(), stop: rs.fn() };
  const cleanup = bindAdvisorLifecycle(controller, win, doc, () => true);
  expect(controller.start).toHaveBeenCalledTimes(1);
  focused = false;
  win.dispatchEvent(new Event("blur"));
  expect(controller.pause).not.toHaveBeenCalled();
  win.dispatchEvent(new Event("storage"));
  expect(controller.start).toHaveBeenCalledTimes(2);
  focused = true;
  win.dispatchEvent(new Event("focus"));
  expect(controller.start).toHaveBeenCalledTimes(2);
  win.dispatchEvent(new Event("nevora:signout"));
  expect(controller.pause).toHaveBeenCalled();
  expect(controller.stop).toHaveBeenCalledTimes(1);
  win.dispatchEvent(new Event("focus"));
  win.dispatchEvent(new Event("pageshow"));
  expect(controller.start).toHaveBeenCalledTimes(2);
  cleanup();
});
