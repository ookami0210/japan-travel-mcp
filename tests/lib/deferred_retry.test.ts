import { describe, expect, it } from "vitest";
import { runWithDeferredRetry } from "../../scrapers/lib/deferred_retry.js";

const noSleep = async (): Promise<void> => {};
const opts = { pauseMs: 0, secondPassDelayMs: 0, sleep: noSleep };

describe("runWithDeferredRetry", () => {
  it("runs every key once when nothing fails", async () => {
    const calls: string[] = [];
    const res = await runWithDeferredRetry(
      ["a", "b", "c"],
      async (k) => {
        calls.push(k);
      },
      opts,
    );
    expect(calls).toEqual(["a", "b", "c"]);
    expect(res).toEqual({ succeeded: ["a", "b", "c"], failed: [] });
  });

  it("keeps going past a failure and retries it after the rest", async () => {
    const calls: string[] = [];
    let bAttempts = 0;
    const res = await runWithDeferredRetry(
      ["a", "b", "c"],
      async (k) => {
        calls.push(k);
        if (k === "b" && ++bAttempts === 1) throw new Error("HTTP 502");
      },
      opts,
    );
    expect(calls).toEqual(["a", "b", "c", "b"]);
    expect(res.succeeded).toEqual(["a", "c", "b"]);
    expect(res.failed).toEqual([]);
  });

  it("reports a key that fails both passes and keeps the others", async () => {
    const res = await runWithDeferredRetry(
      ["a", "b", "c"],
      async (k) => {
        if (k === "b") throw new Error("HTTP 502");
      },
      opts,
    );
    expect(res.succeeded).toEqual(["a", "c"]);
    expect(res.failed).toEqual([{ key: "b", error: "HTTP 502" }]);
  });

  it("waits before the second pass and between tasks", async () => {
    const sleeps: number[] = [];
    await runWithDeferredRetry(
      ["a", "b"],
      async (k) => {
        if (k === "a") throw new Error("x");
      },
      {
        pauseMs: 8,
        secondPassDelayMs: 300,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );
    expect(sleeps).toEqual([8, 300]);
  });
});
