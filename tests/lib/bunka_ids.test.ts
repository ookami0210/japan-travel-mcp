import { describe, expect, it } from "vitest";

import {
  applyBunkaIdRenames,
  bunkaDetail,
  planBunkaIdRenames,
  replacedBunkaIds,
  type BunkaRow,
} from "../../src/lib/bunka_ids.js";
import { mergePrefecture, type WikidataAttraction } from "../../scrapers/merge_wikidata.js";

const url = (type: string, entry: string) => `https://kunishitei.bunka.go.jp/heritage/detail/${type}/${entry}`;
const row = (qid: string, type: string, entry: string, pc = "13"): BunkaRow & WikidataAttraction => ({
  qid,
  wikidata_url: url(type, entry),
  prefecture_code: pc,
  source_anchor: "bunka_kunishitei",
});

describe("bunkaDetail", () => {
  it("reads the designation type and entry from a detail URL", () => {
    expect(bunkaDetail(url("401", "721"))).toEqual({ type: "401", entry: "721" });
    expect(bunkaDetail("https://www.wikidata.org/wiki/Q1")).toBeNull();
    expect(bunkaDetail(null)).toBeNull();
  });
});

describe("planBunkaIdRenames", () => {
  it("renames only an id that names more than one property", () => {
    const rows: BunkaRow[] = [
      row("BUNKA-721", "401", "721", "13"),
      row("BUNKA-721", "101", "721", "16"),
      row("BUNKA-5", "102", "5"),
      // One property listed in two prefectures is still one property.
      row("BUNKA-9", "401", "9", "13"),
      row("BUNKA-9", "401", "9", "14"),
      { qid: "Q1", wikidata_url: "https://www.wikidata.org/wiki/Q1" },
    ];
    const plan = planBunkaIdRenames(rows);
    expect(applyBunkaIdRenames(rows, plan)).toBe(2);
    expect(rows.map((r) => r.qid)).toEqual(["BUNKA-401-721", "BUNKA-101-721", "BUNKA-5", "BUNKA-9", "BUNKA-9", "Q1"]);
    expect(rows[0].legacy_qid).toBe("BUNKA-721");
    expect(replacedBunkaIds(rows, "BUNKA-721")).toEqual(["BUNKA-401-721", "BUNKA-101-721"]);
    expect(replacedBunkaIds(rows, "BUNKA-5")).toEqual([]);
  });

  it("follows a page that already has a two-part id, so a rerun changes nothing", () => {
    // The files were renamed; the master still has the old id for one twin only.
    const master = [row("BUNKA-721", "401", "721")];
    const files = [row("BUNKA-401-721", "401", "721"), row("BUNKA-101-721", "101", "721", "16")];
    const plan = planBunkaIdRenames([...master, ...files]);
    applyBunkaIdRenames(master, plan);
    expect(master[0].qid).toBe("BUNKA-401-721");
    expect(planBunkaIdRenames([...master, ...files]).size).toBe(0);
  });

  it("lets the merge line up the renamed master row with the file's row", () => {
    const master = [row("BUNKA-721", "401", "721"), row("BUNKA-721", "101", "721", "16")];
    const file = [row("BUNKA-721", "401", "721")];
    const plan = planBunkaIdRenames([...master, ...file]);
    applyBunkaIdRenames(master, plan);
    applyBunkaIdRenames(file, plan);
    const merged = mergePrefecture(file, master.filter((r) => r.prefecture_code === "13"));
    expect(merged.rows.map((r) => r.qid)).toEqual(["BUNKA-401-721"]);
  });
});
