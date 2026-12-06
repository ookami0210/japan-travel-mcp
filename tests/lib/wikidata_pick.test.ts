import { describe, expect, it } from "vitest";

import {
  isPrefectureCode,
  preferAdminCode,
  preferCoordinate,
  preferString,
} from "../../scrapers/lib/wikidata_pick.js";

function pick<T>(values: T[], prefer: (cur: T | null, next: T | null) => boolean): T | null {
  let cur: T | null = null;
  for (const v of values) if (prefer(cur, v)) cur = v;
  return cur;
}

describe("wikidata_pick", () => {
  it("tells prefecture codes from municipality codes", () => {
    expect(isPrefectureCode("230006")).toBe(true);
    expect(isPrefectureCode("232025")).toBe(false);
  });

  it("picks the same admin area whatever the row order", () => {
    const codes = ["140007", "141003", "141011"];
    expect(pick(codes, preferAdminCode)).toBe("141011");
    expect(pick([...codes].reverse(), preferAdminCode)).toBe("141011");
    expect(pick(["016306", "010006"], preferAdminCode)).toBe("016306");
    expect(pick(["010006", "016306"], preferAdminCode)).toBe("016306");
  });

  it("picks the same point and site whatever the row order", () => {
    const pts = [{ lat: 35.1, lng: 139.2 }, { lat: 35.1, lng: 139.1 }, { lat: 35.3, lng: 139.0 }];
    expect(pick(pts, preferCoordinate)).toEqual({ lat: 35.1, lng: 139.1 });
    expect(pick([...pts].reverse(), preferCoordinate)).toEqual({ lat: 35.1, lng: 139.1 });
    expect(pick(["https://b.jp/", "https://a.jp/"], preferString)).toBe("https://a.jp/");
    expect(preferString("https://a.jp/", null)).toBe(false);
  });
});
