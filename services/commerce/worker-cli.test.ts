import { expect, it, rs } from "@rstest/core";

const fixture = rs.hoisted(() => ({
  createRuntime: rs.fn(),
  workerOnce: rs.fn(async () => ({ processed: 0 })),
  closePool: rs.fn(async () => undefined),
}));

rs.mock("./runtime", () => ({ createRuntime: fixture.createRuntime }));
rs.mock("./worker", () => ({ workerOnce: fixture.workerOnce }));

it("uses worker configuration when starting the standalone commerce job", async () => {
  const originalArgv = process.argv;
  const log = rs.spyOn(console, "log").mockImplementation(() => {});
  try {
    process.argv = [process.execPath, "worker-cli", "once"];
    const runtime = {
      store: {},
      billing: undefined,
      sendMail: rs.fn(),
      pool: { end: fixture.closePool },
    };
    fixture.createRuntime.mockReturnValue(runtime);

    await import("./worker-cli");

    expect(fixture.createRuntime).toHaveBeenCalledWith(process.env, "worker");
    expect(fixture.workerOnce).toHaveBeenCalledWith(runtime.store, runtime.billing, runtime.sendMail);
    expect(fixture.closePool).toHaveBeenCalledOnce();
  } finally {
    process.argv = originalArgv;
    log.mockRestore();
  }
});
