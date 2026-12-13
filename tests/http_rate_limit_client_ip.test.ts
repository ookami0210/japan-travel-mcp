import { afterEach, describe, expect, it } from "vitest";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";

import { createHttpHandler } from "../src/index_http.js";

// The limiter must key on an address the caller cannot choose. These tests
// send a different made-up first X-Forwarded-For entry on every request and
// expect the second request to be refused all the same.

let server: HttpServer | undefined;

async function start(trustedProxyHops: number): Promise<string> {
  const handler = createHttpHandler(
    () => new Server({ name: "t", version: "0.0.0" }, { capabilities: {} }),
    { rate: { limit: 1, windowMs: 60_000 }, trustedProxyHops, log: null },
  );
  server = createServer(handler);
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}/mcp`;
}

async function post(url: string, forwardedFor: string): Promise<number> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "X-Forwarded-For": forwardedFor,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
  });
  await res.arrayBuffer();
  return res.status;
}

afterEach(async () => {
  if (server) await new Promise((r) => server!.close(() => r(undefined)));
  server = undefined;
});

describe("rate limit key vs. a caller-supplied X-Forwarded-For", () => {
  it("behind one proxy: a new made-up first entry does not open a new bucket", async () => {
    const url = await start(1);
    // The proxy appends the real client (198.51.100.7) after whatever came in.
    expect(await post(url, "192.0.2.1, 198.51.100.7")).not.toBe(429);
    expect(await post(url, "192.0.2.2, 198.51.100.7")).toBe(429);
  });

  it("behind one proxy: a different real client gets its own bucket", async () => {
    const url = await start(1);
    expect(await post(url, "192.0.2.1, 198.51.100.7")).not.toBe(429);
    expect(await post(url, "192.0.2.1, 198.51.100.8")).not.toBe(429);
  });

  it("with no proxy: the header is ignored altogether", async () => {
    const url = await start(0);
    expect(await post(url, "192.0.2.1")).not.toBe(429);
    expect(await post(url, "192.0.2.2")).toBe(429);
  });
});
