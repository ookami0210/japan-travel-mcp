import { describe, expect, it } from "vitest";
import {
  resolveClientIp,
  trustedProxyHopsFromEnv,
} from "../../src/lib/client_ip.js";

describe("resolveClientIp", () => {
  it("ignores the header when no proxy is trusted", () => {
    expect(
      resolveClientIp({
        forwardedFor: "192.0.2.1",
        remoteAddress: "203.0.113.9",
        trustedProxyHops: 0,
      }),
    ).toBe("203.0.113.9");
  });

  it("takes the last entry behind one proxy, not the caller-supplied first", () => {
    expect(
      resolveClientIp({
        forwardedFor: "192.0.2.1, 198.51.100.7",
        remoteAddress: "169.254.1.1",
        trustedProxyHops: 1,
      }),
    ).toBe("198.51.100.7");
  });

  it("gives the same address whatever the caller puts in front", () => {
    const ips = ["10.0.0.1", "10.0.0.2, 10.0.0.3", ""].map((spoof) =>
      resolveClientIp({
        forwardedFor: spoof ? `${spoof}, 198.51.100.7` : "198.51.100.7",
        remoteAddress: "169.254.1.1",
        trustedProxyHops: 1,
      }),
    );
    expect(new Set(ips)).toEqual(new Set(["198.51.100.7"]));
  });

  it("counts two hops from the right", () => {
    expect(
      resolveClientIp({
        forwardedFor: "192.0.2.1, 198.51.100.7, 35.191.0.1",
        remoteAddress: "169.254.1.1",
        trustedProxyHops: 2,
      }),
    ).toBe("198.51.100.7");
  });

  it("falls back to the socket peer when the header is shorter than the chain", () => {
    expect(
      resolveClientIp({
        forwardedFor: "198.51.100.7",
        remoteAddress: "203.0.113.9",
        trustedProxyHops: 2,
      }),
    ).toBe("203.0.113.9");
    expect(
      resolveClientIp({
        forwardedFor: undefined,
        remoteAddress: "203.0.113.9",
        trustedProxyHops: 1,
      }),
    ).toBe("203.0.113.9");
  });

  it("joins repeated header lines in order", () => {
    expect(
      resolveClientIp({
        forwardedFor: ["192.0.2.1", "198.51.100.7"],
        remoteAddress: "169.254.1.1",
        trustedProxyHops: 1,
      }),
    ).toBe("198.51.100.7");
  });

  it("returns unknown when there is no address at all", () => {
    expect(
      resolveClientIp({
        forwardedFor: undefined,
        remoteAddress: undefined,
        trustedProxyHops: 0,
      }),
    ).toBe("unknown");
  });
});

describe("trustedProxyHopsFromEnv", () => {
  it("defaults to 0 off Cloud Run and 1 on it", () => {
    expect(trustedProxyHopsFromEnv({})).toBe(0);
    expect(trustedProxyHopsFromEnv({ K_SERVICE: "japan-travel-mcp" })).toBe(1);
  });

  it("lets the explicit setting win", () => {
    expect(
      trustedProxyHopsFromEnv({
        K_SERVICE: "x",
        JAPAN_TRAVEL_MCP_TRUSTED_PROXY_HOPS: "2",
      }),
    ).toBe(2);
    expect(
      trustedProxyHopsFromEnv({
        K_SERVICE: "x",
        JAPAN_TRAVEL_MCP_TRUSTED_PROXY_HOPS: "0",
      }),
    ).toBe(0);
  });

  it("ignores a value that is not a whole number >= 0", () => {
    for (const bad of ["-1", "1.5", "abc", " "]) {
      expect(
        trustedProxyHopsFromEnv({ JAPAN_TRAVEL_MCP_TRUSTED_PROXY_HOPS: bad }),
      ).toBe(0);
    }
  });
});
