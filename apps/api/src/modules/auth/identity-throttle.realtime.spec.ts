import { ThrottlerStorageService } from "@nestjs/throttler";
import { IdentityThrottleStorage } from "./identity-throttle.storage";
import { performance } from "node:perf_hooks";
import { spawnSync } from "node:child_process";
import path from "node:path";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
describe.each([IdentityThrottleStorage, ThrottlerStorageService])(
  "real-time storage %p",
  (Store) => {
    it("does not count expired hits when timer callbacks have not run", async () => {
      const store = new Store();
      try {
        for (let i = 0; i < 20; i++)
          await store.increment("fixture", 100, 20, 100, "identity");
        const end = performance.now() + 160;
        while (performance.now() < end) {
          /* Deliberate real event-loop delay. */
        }
        expect(
          await store.increment("fixture", 100, 20, 100, "identity"),
        ).toMatchObject({ totalHits: 1, isBlocked: false });
      } finally {
        store.onApplicationShutdown();
      }
    });
    it("recovers twice with real clocks and one persistent storage instance", async () => {
      const store = new Store();
      const consume = () =>
        store.increment("fixture", 150, 20, 150, "identity");
      try {
        let hits = 0;
        for (let cycle = 0; cycle < 2; cycle++) {
          for (; hits < 20; hits++)
            expect((await consume()).isBlocked).toBe(false);
          expect((await consume()).isBlocked).toBe(true);
          const deadline = store.storage.get("fixture")!.blockExpiresAt;
          await sleep(60);
          expect((await consume()).isBlocked).toBe(true);
          expect(store.storage.get("fixture")!.blockExpiresAt).toBe(deadline);
          await sleep(130);
          expect(await consume()).toMatchObject({
            totalHits: 1,
            isBlocked: false,
          });
          hits = 1;
        }
      } finally {
        store.onApplicationShutdown();
      }
    });
  },
);

it("independent API processes reset in-memory budgets (single-instance limitation)", () => {
  const fixture = `
    require('ts-node').register({project: 'tsconfig.json', transpileOnly: true});
    const {IdentityThrottleStorage}=require('./src/modules/auth/identity-throttle.storage');
    const {processBootId}=require('./src/modules/auth/auth-limiter-diagnostics');
    (async()=>{const store=new IdentityThrottleStorage();let result;
    for(let i=0;i<Number(process.argv[1]);i++) result=await store.increment('fixture',60000,20,60000,'identity');
    console.log(JSON.stringify({result,processBootId}));store.onApplicationShutdown();})();`;
  const run = (hits: number) => {
    const result = spawnSync(process.execPath, ["-e", fixture, String(hits)], {
      cwd: path.resolve(__dirname, "../../.."),
      encoding: "utf8",
    });
    expect({
      status: result.status,
      error: result.error,
      stderr: result.stderr,
      stdout: result.stdout,
    }).toMatchObject({
      status: 0,
      error: undefined,
      stdout: expect.stringContaining("processBootId"),
    });
    return JSON.parse(result.stdout);
  };
  const blocked = run(21);
  const restarted = run(1);
  expect(blocked.result.isBlocked).toBe(true);
  expect(restarted.result.isBlocked).toBe(false);
  expect(restarted.processBootId).not.toBe(blocked.processBootId);
});
