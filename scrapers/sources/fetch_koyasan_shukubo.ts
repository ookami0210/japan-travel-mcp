/**
 * Fetch the member temples of 高野山宿坊協会 (Koyasan Shukubo Association).
 *
 * Source: https://koyasan-shukubo.net/provider/detail?providerId=<n>
 * Authority: 高野山宿坊協会. The association runs this booking site itself and
 * lists every member temple on it. Its older site (www.shukubo.net) has
 * redirected every page to a maintenance notice since late 2026, and that
 * notice points to this site for the temple list.
 *
 * We read only facts about each temple: name, reading, address, phone,
 * coordinate and the temple's own introduction. Plans, prices and guest
 * reviews on the same pages are not read. Most temples have written no
 * introduction on this site yet; for those we keep the one read from the
 * older site, with `description_source_url` naming where it came from.
 *
 * The site has no list page that renders without JavaScript, so we walk the
 * provider ids in order and stop after a run of ids the site reports as
 * invalid. Record ids (`shukubo_id`) carry over from the previous output so
 * `koyasan_shukubo:<id>` keys stay stable across runs and across the change
 * of source site.
 *
 * Output: data/r3/koyasan_shukubo.json
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertNotCollapsed, previousRecordCount } from "../lib/r3_write_guard.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "../..");
const OUT_FILE = resolve(REPO_ROOT, "data/r3/koyasan_shukubo.json");

const USER_AGENT =
  "JapanTravelMCP/0.0.1 (+https://github.com/ookami0210/japan-travel-mcp)";
const BASE = "https://koyasan-shukubo.net";
const AUTHORITY = "高野山宿坊協会";
/** Per-domain interval at steady state (see AGENTS.md, Crawling behaviour). */
const INTERVAL_MS = 5_000;
/** Stop after this many invalid ids in a row once at least one temple was found. */
const STOP_AFTER_MISSES = 20;
/** Hard ceiling on ids probed in one run. */
const MAX_PROVIDER_ID = 400;
/** Name prefix every temple page carries on this site. */
const NAME_PREFIX = "高野山宿坊";

export interface ShukuboRecord {
  source: "koyasan_shukubo";
  authority: string;
  shukubo_id: string;
  provider_id: number;
  name_ja: string;
  name_kana: string | null;
  name_en: string | null;
  prefecture_jp: string;
  prefecture_codes: string[];
  municipality_jp: string;
  postal_code: string | null;
  address_jp: string | null;
  phone: string | null;
  latitude: number | null;
  longitude: number | null;
  description_ja: string | null;
  /** Where description_ja was read: this record's page, or the older site. */
  description_source_url: string | null;
  source_url: string;
  fetched_at: string;
}

export type ProviderPage =
  | { kind: "invalid" }
  | { kind: "not_temple"; name: string }
  | {
      kind: "temple";
      name_ja: string;
      name_kana: string | null;
      postal_code: string | null;
      address_jp: string | null;
      phone: string | null;
      latitude: number | null;
      longitude: number | null;
      description_ja: string | null;
    };

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function cleanText(s: string): string {
  return decodeEntities(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
}

interface LodgingLd {
  name?: string;
  telephone?: string;
  address?: { postalCode?: string; streetAddress?: string };
  geo?: { latitude?: number | string; longitude?: number | string };
}

function findLodgingLd(html: string): LodgingLd | null {
  const re = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    try {
      const j = JSON.parse(m[1]) as { "@type"?: string | string[] };
      const types = Array.isArray(j["@type"]) ? j["@type"] : [j["@type"]];
      if (types.some((t) => t === "Hotel" || t === "LodgingBusiness")) return j as LodgingLd;
    } catch {
      // A malformed block is skipped; the page may still carry a valid one.
    }
  }
  return null;
}

function toCoord(v: number | string | undefined): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n !== 0 ? n : null;
}

/**
 * The temple's introduction from the two text blocks under the photos.
 * Temples that wrote none show the template's own labels ("概要" over
 * "基本情報詳細"); the body block wraps a written text in those labels and
 * may repeat the lead line.
 */
export function introduction(lead: string, body: string): string {
  const l = lead === "概要" ? "" : lead;
  const b = body.replace(/^基本情報/, "").replace(/詳細$/, "").trim();
  if (!b) return l;
  if (!l || b.startsWith(l)) return b;
  return `${l}\n${b}`;
}

/** Parse one provider page. Pure, so it can be tested on fixtures. */
export function parseProviderPage(html: string): ProviderPage {
  if (/invalid provider id/i.test(html)) return { kind: "invalid" };
  const ld = findLodgingLd(html);
  const h1 = /<h1[^>]*id="providerName"[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const fullName = cleanText(h1?.[1] ?? ld?.name ?? "");
  if (!ld || !fullName) return { kind: "invalid" };
  // The association's own page uses the same template; temples carry the
  // "高野山宿坊 <temple>" form.
  const nameM = new RegExp(`^${NAME_PREFIX}\\s+(\\S.*)$`).exec(fullName);
  if (!nameM) return { kind: "not_temple", name: fullName };
  const name_ja = nameM[1].trim();

  const rubyM = /<p[^>]*class="title02__ruby"[^>]*>([\s\S]*?)<\/p>/i.exec(html);
  let name_kana: string | null = null;
  if (rubyM) {
    const parts = cleanText(rubyM[1]).split(" ");
    name_kana = (parts.length > 1 ? parts.slice(1).join(" ") : parts[0]) || null;
  }

  const ttl = /<p[^>]*class="text02__ttl"[^>]*>([\s\S]*?)<\/p>/i.exec(html);
  const desc = /<p[^>]*class="text02__desc"[^>]*>([\s\S]*?)<\/p>/i.exec(html);
  const description = introduction(cleanText(ttl?.[1] ?? ""), cleanText(desc?.[1] ?? ""));

  const postal = ld.address?.postalCode?.trim() || null;
  const street = ld.address?.streetAddress?.trim() || null;
  return {
    kind: "temple",
    name_ja,
    name_kana,
    postal_code: postal,
    address_jp: street ? (postal ? `〒${postal} ${street}` : street) : null,
    phone: ld.telephone?.trim() || null,
    latitude: toCoord(ld.geo?.latitude),
    longitude: toCoord(ld.geo?.longitude),
    description_ja: description || null,
  };
}

/** Old-form and new-form kanji seen across the two association sites. */
const VARIANTS: Record<string, string> = {
  惠: "恵",
  覺: "覚",
  圓: "円",
  臺: "台",
  藏: "蔵",
  龍: "竜",
  佛: "仏",
  寶: "宝",
  德: "徳",
};

/** Name key for matching a temple across runs and source sites. */
export function nameKey(name: string): string {
  const base = name.split(/[/／]/)[0].replace(/\s+/g, "");
  return [...base].map((c) => VARIANTS[c] ?? c).join("");
}

interface PreviousRecord {
  shukubo_id: string;
  provider_id?: number;
  name_ja: string;
  description_ja?: string | null;
  description_source_url?: string | null;
  source_url?: string;
}

/** The older site printed the association's footer where a temple had no text. */
const FOOTER_RE = /^一般社団法人高野山宿坊協会/;

/**
 * Keep the introduction a temple had in the previous output when its page
 * now has none, with the URL it was read from.
 */
export function carriedDescription(
  prev: PreviousRecord | undefined,
): { description_ja: string; description_source_url: string | null } | null {
  const text = prev?.description_ja?.trim();
  if (!prev || !text || FOOTER_RE.test(text)) return null;
  return {
    description_ja: text,
    description_source_url: prev.description_source_url ?? prev.source_url ?? null,
  };
}

/**
 * Pick the record id for a temple: the id it had in the previous output
 * (matched by provider id, then by name), else `p<provider id>`.
 */
export function assignShukuboId(
  providerId: number,
  nameJa: string,
  previous: PreviousRecord[],
  taken: Set<string>,
): string {
  const byProvider = previous.find((p) => p.provider_id === providerId);
  if (byProvider && !taken.has(byProvider.shukubo_id)) return byProvider.shukubo_id;
  const key = nameKey(nameJa);
  const byName = previous.find((p) => nameKey(p.name_ja) === key);
  if (byName && !taken.has(byName.shukubo_id)) return byName.shukubo_id;
  return `p${providerId}`;
}

async function readPrevious(): Promise<PreviousRecord[]> {
  if (!existsSync(OUT_FILE)) return [];
  try {
    const j = JSON.parse(await readFile(OUT_FILE, "utf8")) as { records?: PreviousRecord[] };
    return Array.isArray(j.records) ? j.records : [];
  } catch {
    return [];
  }
}

async function fetchProvider(id: number): Promise<string> {
  const url = `${BASE}/provider/detail?providerId=${id}`;
  const r = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  if (/maintenance/i.test(new URL(r.url).pathname)) {
    throw new Error(`${url}: site under maintenance (redirected to ${r.url})`);
  }
  return await r.text();
}

async function main(): Promise<void> {
  const fetchedAt = new Date().toISOString();
  const previousRecords = await readPrevious();
  const previous = await previousRecordCount("koyasan_shukubo", OUT_FILE);

  const records: ShukuboRecord[] = [];
  const taken = new Set<string>();
  let misses = 0;
  for (let id = 1; id <= MAX_PROVIDER_ID; id++) {
    if (id > 1) await new Promise((s) => setTimeout(s, INTERVAL_MS));
    const page = parseProviderPage(await fetchProvider(id));
    if (page.kind === "invalid") {
      misses++;
      if (records.length > 0 && misses >= STOP_AFTER_MISSES) break;
      continue;
    }
    misses = 0;
    if (page.kind === "not_temple") {
      process.stderr.write(`[${id}] skip (not a temple page: ${page.name})\n`);
      continue;
    }
    const shukubo_id = assignShukuboId(id, page.name_ja, previousRecords, taken);
    taken.add(shukubo_id);
    process.stderr.write(`[${id}] ${page.name_ja} -> ${shukubo_id}\n`);
    const sourceUrl = `${BASE}/provider/${id}`;
    const carried = page.description_ja
      ? null
      : carriedDescription(previousRecords.find((p) => p.shukubo_id === shukubo_id));
    records.push({
      source: "koyasan_shukubo",
      authority: AUTHORITY,
      shukubo_id,
      provider_id: id,
      name_ja: page.name_ja,
      name_kana: page.name_kana,
      name_en: null,
      prefecture_jp: "和歌山県",
      prefecture_codes: ["30"],
      municipality_jp: "高野町",
      postal_code: page.postal_code,
      address_jp: page.address_jp,
      phone: page.phone,
      latitude: page.latitude,
      longitude: page.longitude,
      description_ja: page.description_ja ?? carried?.description_ja ?? null,
      description_source_url: page.description_ja
        ? sourceUrl
        : carried?.description_source_url ?? null,
      source_url: sourceUrl,
      fetched_at: fetchedAt,
    });
  }

  const kept = new Set(records.map((r) => r.shukubo_id));
  const dropped = previousRecords.filter((p) => !kept.has(p.shukubo_id));
  if (dropped.length > 0) {
    process.stderr.write(
      `no longer listed: ${dropped.map((p) => `${p.shukubo_id} (${p.name_ja})`).join(", ")}\n`,
    );
  }
  assertNotCollapsed("koyasan_shukubo", previous, records.length);
  await mkdir(dirname(OUT_FILE), { recursive: true });
  const out = {
    source: "koyasan_shukubo",
    authority: AUTHORITY,
    fetched_at: fetchedAt,
    count: records.length,
    records,
  };
  await writeFile(OUT_FILE, JSON.stringify(out, null, 2), "utf8");
  process.stderr.write(`Wrote ${records.length} records to ${OUT_FILE}\n`);
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    process.stderr.write(`[koyasan_shukubo] FAILED: ${(err as Error).message}\n`);
    process.exit(1);
  });
}
