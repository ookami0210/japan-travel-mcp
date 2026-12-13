/**
 * Run one task per key, and give the keys that failed a second pass at the
 * end instead of stopping at the first failure.
 *
 * WHY: a shared public API (Overpass) has bad stretches of a few minutes.
 * Retrying a key three times in a row inside such a stretch fails all three;
 * coming back to it after the remaining keys are done usually works. A key
 * that fails both passes is reported and the rest of the run is kept.
 */

export interface DeferredRetryResult {
  /** Keys whose task succeeded, in completion order. */
  succeeded: string[];
  /** Keys whose task failed in both passes, with the last error message. */
  failed: { key: string; error: string }[];
}

export interface DeferredRetryOptions {
  /** Pause between two tasks (fair-use spacing). */
  pauseMs: number;
  /** Pause before the second pass starts. */
  secondPassDelayMs: number;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((r) => setTimeout(r, ms));

export async function runWithDeferredRetry(
  keys: string[],
  task: (key: string) => Promise<void>,
  opts: DeferredRetryOptions,
): Promise<DeferredRetryResult> {
  const sleep = opts.sleep ?? defaultSleep;
  const log = opts.log ?? (() => {});
  const succeeded: string[] = [];

  const pass = async (
    batch: string[],
  ): Promise<{ key: string; error: string }[]> => {
    const failures: { key: string; error: string }[] = [];
    for (let i = 0; i < batch.length; i++) {
      const key = batch[i];
      try {
        await task(key);
        succeeded.push(key);
      } catch (err) {
        failures.push({
          key,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      if (i < batch.length - 1) await sleep(opts.pauseMs);
    }
    return failures;
  };

  const first = await pass(keys);
  if (first.length === 0) return { succeeded, failed: [] };

  log(
    `${first.length} failed in the first pass (${first.map((f) => f.key).join(", ")}); second pass in ${Math.round(opts.secondPassDelayMs / 1000)}s`,
  );
  await sleep(opts.secondPassDelayMs);
  const failed = await pass(first.map((f) => f.key));
  return { succeeded, failed };
}
