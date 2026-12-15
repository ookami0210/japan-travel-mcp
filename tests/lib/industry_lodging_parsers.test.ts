import { describe, it, expect } from "vitest";
import { parseList, parseDetail } from "../../scrapers/sources/fetch_hito_yu_kai.js";
import {
  assignShukuboId,
  carriedDescription,
  introduction,
  nameKey,
  parseProviderPage,
} from "../../scrapers/sources/fetch_koyasan_shukubo.js";

describe("hito_yu_kai parseList", () => {
  it("accepts both shapes of the member link", () => {
    const html = `
      <li><a href="/provider/589" class="defList05__link">A旅館</a></li>
      <li><a href="/provider/detail?providerId=591">B温泉</a></li>
      <li><a href="/provider/589">dup</a></li>
      <li><a href="/provider/list">list</a></li>`;
    const items = parseList(html);
    expect(items.map((i) => i.id)).toEqual(["589", "591"]);
    expect(items[0].url).toBe("https://www.hitou.or.jp/provider/589");
    expect(items[0].name_text).toBe("A旅館");
  });
});

describe("hito_yu_kai parseDetail", () => {
  it("reads the name from an h1 or h2 and the address cell", () => {
    const html = `
      <meta property="og:title" content="A旅館 - 日本秘湯を守る会 公式Webサイト">
      <meta property="og:description" content="山の宿">
      <h1 id="providerName" class="title02__h2">X温泉 A旅館 </h1>
      <table><tr><th class="table01__th">住所</th><td>〒000-0000 秋田県Y市Z 1-1 <a>[→MAP]</a></td></tr></table>`;
    const d = parseDetail(html, "fallback");
    expect(d.name_ja).toBe("X温泉 A旅館");
    expect(d.address_jp).toBe("〒000-0000 秋田県Y市Z 1-1");
    expect(d.prefecture_jp).toBe("秋田県");
    expect(d.description_ja).toBe("山の宿");
  });
});

const templePage = `
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"BreadcrumbList"}</script>
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Hotel",
    "name":"高野山宿坊 A院","telephone":"0000-00-0000",
    "address":{"@type":"PostalAddress","postalCode":"000-0000","streetAddress":"和歌山県伊都郡高野町高野山1番地"},
    "geo":{"@type":"GeoCoordinates","latitude":34.2,"longitude":135.5}}</script>
  <h1 id="providerName" class="title02__h2">高野山宿坊 A院 </h1>
  <p class="title02__ruby">こうやさんしゅくぼう えいいん</p>
  <p class="text02__ttl">静かな宿坊です。
  </p>
  <p class="text02__desc">基本情報境内に庭園があります。&amp;精進料理。詳細
  </p>`;

describe("koyasan parseProviderPage", () => {
  it("reads a temple page", () => {
    const p = parseProviderPage(templePage);
    expect(p).toEqual({
      kind: "temple",
      name_ja: "A院",
      name_kana: "えいいん",
      postal_code: "000-0000",
      address_jp: "〒000-0000 和歌山県伊都郡高野町高野山1番地",
      phone: "0000-00-0000",
      latitude: 34.2,
      longitude: 135.5,
      description_ja: "静かな宿坊です。\n境内に庭園があります。&精進料理。",
    });
  });

  it("reports an invalid id", () => {
    expect(parseProviderPage("<h2>Sorry</h2><p>invalid provider id. 5</p>")).toEqual({ kind: "invalid" });
  });

  it("skips the association's own page", () => {
    const html = templePage
      .replace(/高野山宿坊 A院/g, "高野山宿坊協会");
    expect(parseProviderPage(html)).toEqual({ kind: "not_temple", name: "高野山宿坊協会" });
  });
});

describe("koyasan assignShukuboId", () => {
  const previous = [
    { shukubo_id: "ekoin", name_ja: "惠光院 / えこういん" },
    { shukubo_id: "daienin", name_ja: "大円院 / だいえんいん" },
    { shukubo_id: "hojoin", provider_id: 22, name_ja: "宝城院" },
  ];

  it("keeps the previous id by provider id, then by name across old and new kanji", () => {
    const taken = new Set<string>();
    expect(assignShukuboId(22, "別名", previous, taken)).toBe("hojoin");
    expect(assignShukuboId(57, "恵光院", previous, taken)).toBe("ekoin");
    expect(assignShukuboId(45, "大圓院", previous, taken)).toBe("daienin");
  });

  it("gives a new temple an id from its provider id", () => {
    expect(assignShukuboId(70, "新院", previous, new Set())).toBe("p70");
  });

  it("does not hand out an id twice", () => {
    expect(assignShukuboId(57, "恵光院", previous, new Set(["ekoin"]))).toBe("p57");
  });

  it("matches names written with the reading", () => {
    expect(nameKey("北室院 /  きたむろいん")).toBe(nameKey("北室院"));
  });
});

describe("koyasan introduction", () => {
  it("treats the template labels as no text", () => {
    expect(introduction("概要", "基本情報詳細")).toBe("");
  });

  it("drops a lead line the body repeats", () => {
    expect(introduction("当院は古い。", "基本情報当院は古い。庭がある。詳細")).toBe("当院は古い。庭がある。");
  });
});

describe("koyasan carriedDescription", () => {
  it("keeps the older text with the page it came from", () => {
    expect(
      carriedDescription({
        shukubo_id: "a",
        name_ja: "A院",
        description_ja: " 庭がある。 ",
        source_url: "https://www.shukubo.net/contents/stay/a.html",
      }),
    ).toEqual({
      description_ja: "庭がある。",
      description_source_url: "https://www.shukubo.net/contents/stay/a.html",
    });
  });

  it("keeps the original source when the text was already carried", () => {
    expect(
      carriedDescription({
        shukubo_id: "a",
        name_ja: "A院",
        description_ja: "庭がある。",
        description_source_url: "https://old.example/a",
        source_url: "https://new.example/a",
      })?.description_source_url,
    ).toBe("https://old.example/a");
  });

  it("does not carry the older site's footer", () => {
    expect(
      carriedDescription({ shukubo_id: "a", name_ja: "A院", description_ja: "一般社団法人高野山宿坊協会・X" }),
    ).toBeNull();
  });
});
