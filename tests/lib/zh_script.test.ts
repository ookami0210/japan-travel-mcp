import { describe, expect, it } from "vitest";
import {
  containsKana,
  needsZhKanaRetry,
  toSimplifiedZh,
} from "../../scrapers/translate/lib/zh_script.js";

describe("toSimplifiedZh", () => {
  it("converts Traditional characters", () => {
    expect(toSimplifiedZh("日本橋 (東京都中央區橋樑)")).toBe("日本桥 (东京都中央区桥梁)");
    expect(toSimplifiedZh("龍洞院")).toBe("龙洞院");
    expect(toSimplifiedZh("大阪市中央公會堂")).toBe("大阪市中央公会堂");
  });

  it("converts Japanese shinjitai", () => {
    expect(toSimplifiedZh("観音寺")).toBe("观音寺");
    expect(toSimplifiedZh("覚園寺")).toBe("觉园寺");
    expect(toSimplifiedZh("金沢城")).toBe("金泽城");
    expect(toSimplifiedZh("広島城")).toBe("广岛城");
    expect(toSimplifiedZh("横浜中華街")).toBe("横滨中华街");
  });

  it("covers forms OpenCC leaves behind", () => {
    expect(toSimplifiedZh("姫路城")).toBe("姬路城");
    expect(toSimplifiedZh("氷川神社 (江戸川区)")).toBe("冰川神社 (江户川区)");
    // OpenCC's Japanese step turns 郎 into the older 郞; it must come back.
    expect(toSimplifiedZh("新九郎山")).toBe("新九郎山");
    expect(toSimplifiedZh("研究所")).toBe("研究所");
  });

  it("leaves names that are already Simplified, or shared, unchanged", () => {
    for (const s of ["高知城", "浅草寺", "后乐园", "埼玉县", "新潟县", "栃木山车会馆"]) {
      expect(toSimplifiedZh(s)).toBe(s);
    }
  });

  it("is idempotent", () => {
    for (const s of ["観心寺", "彥根城", "宝蔵寺 (足立区鹿浜)", "玉姫稻荷神社"]) {
      const once = toSimplifiedZh(s);
      expect(toSimplifiedZh(once)).toBe(once);
    }
  });

  it("does not touch kana", () => {
    expect(toSimplifiedZh("笠ヶ岳 (長野縣)")).toBe("笠ヶ岳 (长野县)");
  });
});

describe("containsKana", () => {
  it("detects hiragana, katakana and small ke", () => {
    expect(containsKana("白猪の泷")).toBe(true);
    expect(containsKana("サント・ドミンゴ教会")).toBe(true);
    expect(containsKana("笠ヶ岳")).toBe(true);
  });

  it("ignores Chinese text, the middle dot and a bare long-vowel mark", () => {
    expect(containsKana("高知城")).toBe(false);
    expect(containsKana("圣多明我・教堂")).toBe(false);
    expect(containsKana("A ー B")).toBe(false);
  });
});

describe("needsZhKanaRetry", () => {
  const base = { source: "ai_translated", kanaRetried: false };

  it("queues a model-written name that holds kana", () => {
    expect(needsZhKanaRetry({ ...base, zh: "义光山矢の堂" })).toBe(true);
  });

  it("does not queue a clean name or a missing one", () => {
    expect(needsZhKanaRetry({ ...base, zh: "高知城" })).toBe(false);
    expect(needsZhKanaRetry({ ...base, zh: null })).toBe(false);
  });

  it("keeps Wikipedia sitelinks as published", () => {
    expect(
      needsZhKanaRetry({ zh: "の", source: "wikipedia_sitelinks", kanaRetried: false }),
    ).toBe(false);
  });

  it("retries a row only once", () => {
    expect(needsZhKanaRetry({ ...base, zh: "笠ヶ岳", kanaRetried: true })).toBe(false);
  });
});
