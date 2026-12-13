/**
 * Client address for rate limiting and access logs.
 *
 * `X-Forwarded-For` is a list each proxy appends to. Whatever the caller sent
 * stays at the front, so only the entries added by proxies we run behind can
 * be believed, and those are counted from the right. With N trusted proxy
 * hops the client address is the Nth entry from the end.
 *
 *   0  no proxy in front: ignore the header, use the socket peer
 *   1  one proxy that appends the peer it saw (Cloud Run's front end)
 *   2  two such proxies (for example a load balancer in front of Cloud Run)
 */

export interface ClientIpInput {
  /** Raw `X-Forwarded-For` header value(s). */
  forwardedFor: string | string[] | undefined;
  /** Address of the TCP peer. */
  remoteAddress: string | undefined;
  /** Number of proxies in front of the server whose entries are trusted. */
  trustedProxyHops: number;
}

export function resolveClientIp(input: ClientIpInput): string {
  const fallback = input.remoteAddress ?? "unknown";
  const hops = input.trustedProxyHops;
  if (!Number.isInteger(hops) || hops <= 0) return fallback;

  // Repeated header lines are one list, in order.
  const raw = Array.isArray(input.forwardedFor)
    ? input.forwardedFor.join(",")
    : (input.forwardedFor ?? "");
  const entries = raw
    .split(",")
    .map((e) => e.trim())
    .filter((e) => e.length > 0);
  // Fewer entries than proxies means the request did not come through the
  // chain we expect, so nothing in the header can be believed.
  if (entries.length < hops) return fallback;
  return entries[entries.length - hops];
}

/**
 * Trusted hop count from the environment.
 *
 * `JAPAN_TRAVEL_MCP_TRUSTED_PROXY_HOPS` wins when it is a whole number >= 0.
 * Unset, the default is 1 on Cloud Run (detected through `K_SERVICE`, which
 * the platform always sets) and 0 everywhere else.
 */
export function trustedProxyHopsFromEnv(
  env: Record<string, string | undefined> = process.env,
): number {
  const raw = env.JAPAN_TRAVEL_MCP_TRUSTED_PROXY_HOPS;
  if (raw !== undefined && raw.trim() !== "") {
    const n = Number(raw);
    if (Number.isInteger(n) && n >= 0) return n;
  }
  return env.K_SERVICE ? 1 : 0;
}
