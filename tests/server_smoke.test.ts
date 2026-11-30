import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
} from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import {
  EXPECTED_TOOLS,
  materialiseFixtures,
} from "./_helpers/server_fixtures.js";

// ──────────────────────────────────────────────────────────────────────
// Suite

const ENV_KEYS = [
  "JAPAN_TRAVEL_MCP_CACHE",
  "JAPAN_TRAVEL_MCP_SKIP_LOCAL",
  "JAPAN_TRAVEL_MCP_NO_REFRESH",
  "HF_TOKEN",
] as const;

let cacheDir: string;
let client: Client;
const envSnapshot: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

type ToolResponse = { json: unknown; isError: boolean };

function parseToolPayload(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function callTool(
  name: string,
  args: Record<string, unknown> = {},
): Promise<ToolResponse> {
  const res = (await client.callTool({ name, arguments: args })) as {
    content?: Array<{ type: string; text?: string }>;
    isError?: boolean;
  };
  const text = res.content?.[0]?.text ?? "null";
  return { json: parseToolPayload(text), isError: Boolean(res.isError) };
}

/**
 * Call a tool and assert the protocol-level happy path:
 *   - the server didn't throw (isError === false)
 *   - the payload parsed into a non-null object
 *
 * "Business" errors like { error: "qid required" } are still happy paths
 * here — the switch case was reached and returned a structured result.
 * isError is true only when the handler caught a thrown exception, which
 * is the regression class we actually want to catch.
 */
async function callToolOk(
  name: string,
  args: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const { json, isError } = await callTool(name, args);
  expect(isError, `${name} returned a protocol-level error`).toBe(false);
  expect(json, `${name} returned a non-object payload`).toBeTypeOf("object");
  expect(json).not.toBeNull();
  return json as Record<string, unknown>;
}

beforeAll(async () => {
  for (const key of ENV_KEYS) envSnapshot[key] = process.env[key];

  cacheDir = await mkdtemp(join(tmpdir(), "japan-travel-mcp-smoke-"));
  await materialiseFixtures(cacheDir);

  // Must be set BEFORE we dynamically import the server module, because
  // getCacheDir() reads it at call time and the server caches DATA_ROOT
  // once initDataRoot() resolves.
  process.env.JAPAN_TRAVEL_MCP_CACHE = cacheDir;
  process.env.JAPAN_TRAVEL_MCP_SKIP_LOCAL = "1";
  // The fixtures are complete, so keep the staleness check offline.
  process.env.JAPAN_TRAVEL_MCP_NO_REFRESH = "1";
  delete process.env.HF_TOKEN;

  const serverModule = await import("../src/index.js");
  await serverModule.initDataRoot();

  const server = serverModule.buildServer();
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();

  client = new Client(
    { name: "smoke-client", version: "0.0.1" },
    { capabilities: {} },
  );

  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
});

afterAll(async () => {
  if (client) {
    await client.close().catch(() => {
      /* best effort */
    });
  }
  if (cacheDir) {
    await rm(cacheDir, { recursive: true, force: true });
  }
  for (const key of ENV_KEYS) {
    const prev = envSnapshot[key];
    if (prev === undefined) delete process.env[key];
    else process.env[key] = prev;
  }
});

describe("buildServer() — MCP integration smoke", () => {
  it("ListTools exposes the documented tool registry", async () => {
    const res = (await client.listTools()) as {
      tools: Array<{ name: string; description?: string; inputSchema?: unknown }>;
    };
    const names = res.tools.map((t) => t.name).sort();
    expect(names).toEqual([...EXPECTED_TOOLS].sort());
    for (const t of res.tools) {
      expect(typeof t.description).toBe("string");
      expect(t.inputSchema).toBeTruthy();
    }
  });

  it("unknown tool name surfaces as an isError result", async () => {
    const { json, isError } = await callTool("does_not_exist");
    expect(isError).toBe(true);
    expect((json as { error: string }).error).toMatch(/Unknown tool/i);
  });

  // ────────────────────────────────────────────────────────────────────
  // Per-tool happy paths. We don't assert deep result shapes — many tools
  // legitimately return empty arrays against the minimal fixture data.
  // The goal here is to walk the registerHandlers switch end-to-end and
  // catch wiring regressions (arg coercion, missing imports, throw paths).
  // callToolOk() asserts isError === false so a regressing tool surfaces.

  it("search_area returns a validation error for an empty query", async () => {
    const json = await callToolOk("search_area", { q: "" });
    expect(json.error).toBe("empty_query");
  });

  it("search_area finds the seeded Tottori prefecture", async () => {
    const json = await callToolOk("search_area", { q: "Tottori" });
    expect(json.results).toEqual(expect.any(Array));
    expect((json.results as unknown[]).length).toBeGreaterThan(0);
  });

  it("get_spots accepts the prefecture filter", async () => {
    const json = await callToolOk("get_spots", { prefecture: "tottori" });
    expect(
      Array.isArray(json.spots) || typeof json.error === "string",
    ).toBe(true);
  });

  it("get_spots exposes a last_verified freshness field with honest nulls", async () => {
    const json = await callToolOk("get_spots", { prefecture: "tottori" });
    const spots = json.spots as Array<Record<string, unknown>>;
    expect(Array.isArray(spots)).toBe(true);
    expect(spots.length).toBeGreaterThan(0);

    // Uniform contract: every spot carries last_verified (string ISO date or
    // an honest null), never omitted and never a guessed value.
    for (const s of spots) {
      expect(s).toHaveProperty("last_verified");
      const lv = s.last_verified;
      expect(lv === null || typeof lv === "string").toBe(true);
    }

    // Municipal-scrape records carry the scrape/verification date; the Wikidata
    // layer has no per-record date and reports an honest null.
    const municipal = spots.filter((s) => s.source === "municipal_scrape");
    const wikidata = spots.filter((s) => s.source === "wikidata");
    expect(municipal.length).toBeGreaterThan(0);
    for (const s of municipal) {
      expect(typeof s.last_verified).toBe("string");
      expect((s.last_verified as string).length).toBeGreaterThan(0);
    }
    for (const s of wikidata) {
      expect(s.last_verified).toBeNull();
    }
  });

  it("get_spots gives a Wikidata spot its primary image with the credit to show", async () => {
    const json = await callToolOk("get_spots", { prefecture: "tottori" });
    const spots = json.spots as Array<Record<string, unknown>>;
    const dunes = spots.find((s) => s.id === "Q-TEST-TOTTORI-1");
    expect(dunes).toBeDefined();
    const image = dunes!.image as Record<string, unknown>;
    expect(image.source).toBe("wikidata_p18");
    expect(image.license).toBe("CC BY-SA 4.0");
    expect(image.page_url).toBe("https://commons.wikimedia.org/wiki/File:Fixture_dunes.jpg");
    expect(image.credit).toBe("Photo: Fixture Author / CC BY-SA 4.0 (Wikimedia Commons)");
  });

  it("get_spots gives a municipal spot its page image, credited to the site", async () => {
    const json = await callToolOk("get_spots", { prefecture: "tottori" });
    const spots = json.spots as Array<Record<string, unknown>>;
    const castle = spots.find((s) => s.id === "31201-tottori-castle");
    const image = castle!.image as Record<string, unknown>;
    expect(image.source).toBe("municipal_page");
    expect(image.license).toBeNull();
    expect(image.credit).toBe("Source: www.city.tottori.example.jp");
  });

  it("get_entity_full lists every image of a spot, primary first", async () => {
    const json = await callToolOk("get_entity_full", { qid: "Q900000001" });
    const card = ((json.entity ?? json) as Record<string, unknown>);
    const images = card.images as Array<Record<string, unknown>>;
    expect(images.map((i) => i.source)).toEqual(["wikidata_p18", "wikipedia_lead"]);
  });

  it("get_entity_full carries the official explanatory text verbatim with its credit", async () => {
    const json = await callToolOk("get_entity_full", { qid: "Q900000001" });
    const card = ((json.entity ?? json) as Record<string, unknown>);
    const texts = card.official_texts as Array<Record<string, any>>;
    expect(texts).toHaveLength(1);
    expect(texts[0].entry_id).toBe("R6-90001");
    expect(texts[0].texts.en.body).toBe("The lighthouse first lit in 1900.\n\nIt still guides ships.");
    expect(Object.keys(texts[0].texts).sort()).toEqual(["en", "ja", "ko"]);
    expect(texts[0].credit).toContain("出典：地域観光資源の多言語解説文データベース https://www.mlit.go.jp/tagengo-db/R6-90001.html");
    expect(texts[0].credit).toContain("This English-language text was created by the Japan Tourism Agency.");
  });

  it("get_spots points a municipal spot to its official text", async () => {
    const json = await callToolOk("get_spots", { prefecture: "tottori" });
    const spots = json.spots as Array<Record<string, unknown>>;
    const castle = spots.find((s) => s.id === "31201-tottori-castle");
    expect(castle!.official_text).toEqual({
      title_en: "Tottori Castle Ruins",
      title_ja: "鳥取城跡 - 概要",
      source_url: "https://www.mlit.go.jp/tagengo-db/R6-90002.html",
    });
  });

  it("get_spots lists a place an official text named that the master lacked, with its text", async () => {
    const json = await callToolOk("get_spots", { prefecture: "tottori" });
    const spots = json.spots as Array<Record<string, unknown>>;
    const lake = spots.find((s) => s.id === "Q900000777");
    expect(lake, "the official-text place should be a spot").toBeDefined();
    expect(lake!.official_text).toEqual({
      title_en: "Test Dune Lake",
      title_ja: "テスト砂丘湖",
      source_url: "https://www.mlit.go.jp/tagengo-db/R6-90004.html",
    });
    // A place already held is not added twice.
    expect(spots.filter((s) => s.id === "Q900000001")).toHaveLength(1);
  });

  it("search_area finds an official text about a theme that names no spot", async () => {
    const json = await callToolOk("search_area", { q: "因幡の白うさぎ" });
    const all = JSON.stringify(json);
    expect(all).toContain("mlit_tagengo:R6-90003");
    const rec = findRecordByKey(json, "mlit_tagengo:R6-90003");
    expect(rec?.type).toBe("official_text");
    expect(rec?.entity_key).toBeNull();
    expect(rec?.summary_en).toBe("A myth told along this coast.");
  });

  it("get_hotels accepts the prefecture filter against an empty master", async () => {
    const json = await callToolOk("get_hotels", { prefecture: "tottori" });
    expect(
      Array.isArray(json.hotels) || typeof json.error === "string",
    ).toBe(true);
  });

  it("get_hotels carries the official-page list without the text", async () => {
    const json = await callToolOk("get_hotels", { prefecture: "tottori", hotel_type: "campground" });
    const hotels = (json.hotels ?? []) as Record<string, any>[];
    const withPages = hotels.find((h) => h.official_page);
    expect(withPages, "the fixture campground should carry official_page").toBeTruthy();
    const block = withPages!.official_page;
    expect(block.page_count).toBe(1);
    expect(block.pages[0].content_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(block.pages_fetched_at).toBe("2026-10-08T00:00:00Z");
    expect(block.source_note).toMatch(/Rights remain with the operator/);
    // The point of the default: an agent learns an answer exists without the
    // response carrying every page of it.
    expect(block.pages[0].text).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain("営業期間 4月〜11月");
  });

  it("get_hotels attaches the official-page text when asked", async () => {
    const json = await callToolOk("get_hotels", {
      prefecture: "tottori",
      hotel_type: "campground",
      include_official_page_text: true,
    });
    const hotels = (json.hotels ?? []) as Record<string, any>[];
    const block = hotels.find((h) => h.official_page)?.official_page;
    expect(block.pages[0].text).toContain("ご利用料金");
    expect(block.pages[0].text).toContain("営業期間 4月〜11月");
    expect(block.pages[0].text_truncated).toBeUndefined();
  });

  it("sends a campground with no page of its own nowhere else", async () => {
    const json = await callToolOk("get_hotels", { prefecture: "tottori", hotel_type: "campground" });
    const hotels = (json.hotels ?? []) as Record<string, any>[];
    const noSite = hotels.find((h) => h.id === "fixture-campground-2");
    expect(noSite, "the website-less fixture campground should come back").toBeTruthy();
    // What such a campground carries is what its own coordinate says, and
    // nothing pointing at a third-party listing.
    expect(noSite!.listed_elsewhere).toBeUndefined();
    expect(noSite!.place).toBeTruthy();
    expect(JSON.stringify(json)).not.toContain("nap-camp");
  });

  it("gives a campground with no page of its own what its coordinate can say", async () => {
    const json = await callToolOk("get_hotels", { prefecture: "tottori", hotel_type: "campground" });
    const hotels = (json.hotels ?? []) as Record<string, any>[];
    const place = hotels.find((h) => h.id === "fixture-campground-2")?.place;
    expect(place, "the website-less fixture campground should carry a place block").toBeTruthy();
    expect(place.municipality.name).toBe("鳥取市");
    expect(place.municipality.locality).toBe("国府町");
    // Who the geocoder is does not vary per row, so it is not repeated per row.
    expect(place.municipality.source).toBeUndefined();
    expect(place.municipality.retrieved_at).toBe("2026-10-08T00:00:00Z");
    expect(place.nearest_station.straight_line_m).toBe(3200);
    expect(place.nearest_park.park_area_km2).toBe(123.4);
    expect(place.nearby_attractions).toHaveLength(1);
    expect(place.osm_facts.fee).toBe("no");
    // Said once per response, not repeated on every row.
    expect(place.note).toBeUndefined();
    const noteBlock = json.place_context_note as Record<string, string>;
    expect(noteBlock.distances).toMatch(/Straight lines, not travel time/);
    expect(noteBlock.municipality_source).toMatch(/国土地理院/);
  });

  it("never serves a row the lodging audit deleted", async () => {
    const json = await callToolOk("get_hotels", { prefecture: "tottori", limit: 500 });
    const hotels = (json.hotels ?? []) as Record<string, any>[];
    // A 2011 emergency shelter imported as a campground: gone from every view,
    // not merely filtered out of the campground one.
    expect(hotels.find((h) => h.id === "b39095fa1910")).toBeUndefined();
    const camps = await callToolOk("get_hotels", { prefecture: "tottori", hotel_type: "campground" });
    expect(((camps.hotels ?? []) as Record<string, any>[]).find((h) => h.id === "b39095fa1910")).toBeUndefined();
  });

  it("keeps a real accommodation the audit only reclassified", async () => {
    const json = await callToolOk("get_hotels", { prefecture: "tottori", limit: 500 });
    const row = ((json.hotels ?? []) as Record<string, any>[]).find((h) => h.id === "179ec251dd73");
    expect(row, "the reclassified row must still be served").toBeTruthy();
    expect(row!.lodging_type).not.toBe("campground");
    expect(row!.lodging_type).toBe("hotel");
  });

  it("get_transport surfaces a structured response without a spot_id", async () => {
    await callToolOk("get_transport");
  });

  it("get_events early-returns when prefecture is omitted (no live SPARQL)", async () => {
    const json = await callToolOk("get_events");
    expect(json.error as string).toMatch(/prefecture required/i);
  });

  it("get_multilingual handles an unknown spot_id gracefully", async () => {
    await callToolOk("get_multilingual", { spot_id: "Q-NOT-A-REAL-QID" });
  });

  it("an old 文化庁 id that named two properties points to its replacement", async () => {
    const json = await callToolOk("get_multilingual", { spot_id: "BUNKA-90721" });
    expect(json.error).toBe("not_found");
    expect(json.replaced_by).toEqual(["BUNKA-401-90721"]);
    const transport = await callToolOk("get_transport", { spot_id: "BUNKA-90721" });
    expect(transport.replaced_by).toEqual(["BUNKA-401-90721"]);
    const found = await callToolOk("get_multilingual", { spot_id: "BUNKA-401-90721" });
    expect(found.spot_id).toBe("BUNKA-401-90721");
  });

  it("get_description with a missing qid returns the validation error", async () => {
    const json = await callToolOk("get_description", { qid: "" });
    expect(json.error as string).toMatch(/qid required/i);
  });

  it("get_local_specialty runs against empty MAFF/METI fixtures", async () => {
    await callToolOk("get_local_specialty", { prefecture: "tottori" });
  });

  it("get_traditional_arts runs against empty bunka/UNESCO fixtures", async () => {
    await callToolOk("get_traditional_arts");
  });

  it("get_local_food runs against empty fixtures", async () => {
    await callToolOk("get_local_food", { prefecture: "tottori" });
  });

  it("get_festivals runs against empty fixtures", async () => {
    await callToolOk("get_festivals", { prefecture: "tottori" });
  });

  it("get_japan_heritage runs against empty fixtures", async () => {
    await callToolOk("get_japan_heritage");
  });

  it("get_dmo runs against empty fixtures", async () => {
    await callToolOk("get_dmo");
  });

  it("get_entity_full handles an unknown qid", async () => {
    await callToolOk("get_entity_full", { qid: "Q-NOT-A-REAL-QID" });
  });

  it("get_entities_bulk handles an empty qid list", async () => {
    await callToolOk("get_entities_bulk", { qids: [] });
  });

  it("plan_feasibility_check handles an empty itinerary", async () => {
    await callToolOk("plan_feasibility_check", { itinerary: [] });
  });

  it("search_semantic handles an arbitrary query (may fall back without an index)", async () => {
    await callToolOk("search_semantic", { q: "sand dunes" });
  });

  it("search_hybrid handles an arbitrary query", async () => {
    await callToolOk("search_hybrid", { q: "sand dunes" });
  });
});

function findRecordByKey(node: unknown, key: string): Record<string, any> | null {
  if (!node || typeof node !== "object") return null;
  if (!Array.isArray(node) && (node as Record<string, unknown>).key === key) return node as Record<string, any>;
  for (const v of Object.values(node as Record<string, unknown>)) {
    const hit = findRecordByKey(v, key);
    if (hit) return hit;
  }
  return null;
}
