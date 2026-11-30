/**
 * Ids of the attractions added from the 文化庁 国指定文化財等データベース
 * (DATA_SOURCES.md #25, `scripts/inject_bunka_kunishitei.py`).
 *
 * The database numbers its entries per designation type, so one entry
 * number names different properties in different types: entry 721 is
 * 大森貝塚 under 史跡 (401) and a house in Toyama under 登録有形文化財 (101).
 * The first ids were `BUNKA-<entry>` and so named two properties at once
 * (issue #82). An id that names one property is `BUNKA-<type>-<entry>`.
 *
 * Ids are durable keys (DATA_POLICY.md), so only the ids that named more
 * than one property change. A changed row keeps its old id in
 * `legacy_qid`, and a lookup by that old id can list the properties it
 * named. A row whose detail page already has a two-part id anywhere keeps
 * that id, so running the rename again changes nothing.
 */

const LEGACY_RE = /^BUNKA-(\d+)$/;
const QUALIFIED_RE = /^BUNKA-\d+-\d+$/;
const DETAIL_RE = /\/heritage\/detail\/(\d+)\/(\d+)\/?$/;

export interface BunkaRow {
  qid: string;
  wikidata_url?: string | null;
  legacy_qid?: string | null;
}

/** The designation type and entry number in a kunishitei detail URL. */
export function bunkaDetail(url: string | null | undefined): { type: string; entry: string } | null {
  const m = DETAIL_RE.exec(url ?? "");
  return m ? { type: m[1], entry: m[2] } : null;
}

export function qualifiedBunkaId(type: string, entry: string): string {
  return `BUNKA-${type}-${entry}`;
}

function planKey(qid: string, url: string): string {
  return `${qid}\n${url}`;
}

/**
 * The renames the rows need: an old one-part id that names more than one
 * detail page, or whose detail page already has a two-part id, becomes the
 * two-part id of its page. Keyed by old id and detail URL.
 */
export function planBunkaIdRenames(rows: Iterable<BunkaRow>): Map<string, string> {
  const urlsByLegacy = new Map<string, Set<string>>();
  const qualifiedUrls = new Set<string>();
  const legacyRows: Array<{ qid: string; url: string }> = [];
  for (const r of rows) {
    const url = r.wikidata_url ?? "";
    if (!bunkaDetail(url)) continue;
    if (QUALIFIED_RE.test(r.qid)) {
      qualifiedUrls.add(url);
    } else if (LEGACY_RE.test(r.qid)) {
      let urls = urlsByLegacy.get(r.qid);
      if (!urls) urlsByLegacy.set(r.qid, (urls = new Set()));
      urls.add(url);
      legacyRows.push({ qid: r.qid, url });
    }
  }
  const plan = new Map<string, string>();
  for (const { qid, url } of legacyRows) {
    if ((urlsByLegacy.get(qid)?.size ?? 0) < 2 && !qualifiedUrls.has(url)) continue;
    const d = bunkaDetail(url)!;
    plan.set(planKey(qid, url), qualifiedBunkaId(d.type, d.entry));
  }
  return plan;
}

/** Apply a plan to rows in place; returns how many rows changed id. */
export function applyBunkaIdRenames(rows: Iterable<BunkaRow>, plan: Map<string, string>): number {
  let changed = 0;
  for (const r of rows) {
    const next = plan.get(planKey(r.qid, r.wikidata_url ?? ""));
    if (!next) continue;
    r.legacy_qid = r.qid;
    r.qid = next;
    changed += 1;
  }
  return changed;
}

/** The current ids of the rows that an old one-part id named. */
export function replacedBunkaIds(rows: Iterable<BunkaRow>, id: string): string[] {
  if (!LEGACY_RE.test(id)) return [];
  const out: string[] = [];
  for (const r of rows) if (r.legacy_qid === id && !out.includes(r.qid)) out.push(r.qid);
  return out;
}
