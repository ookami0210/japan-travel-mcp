/**
 * Shared fixture builder for the MCP server integration suites.
 *
 * The server reads its dataset from JAPAN_TRAVEL_MCP_CACHE (when set) or
 * ~/.japan-travel-mcp/data; if neither has every RUNTIME_FILES entry on
 * disk, ensureDataFromHf() will try to download from Hugging Face. To keep
 * the test offline we materialise minimal-but-valid stand-ins for every
 * runtime file into a tmpdir and point JAPAN_TRAVEL_MCP_CACHE at it.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import { OPTIONAL_RUNTIME_FILES, RUNTIME_FILES } from "../../src/lib/hf_data.js";

/**
 * Documented MCP tool registry. Shared between the stdio and HTTP smoke
 * suites so both transports assert the exact same contract — adding /
 * removing / renaming a tool fails both at once and forces the author to
 * update this single list.
 */
export const EXPECTED_TOOLS = [
  "get_description",
  "get_dmo",
  "get_entities_bulk",
  "get_entity_full",
  "get_events",
  "get_festivals",
  "get_hotels",
  "get_japan_heritage",
  "get_local_food",
  "get_local_specialty",
  "get_multilingual",
  "get_spots",
  "get_traditional_arts",
  "get_transport",
  "plan_feasibility_check",
  "resolve_entity",
  "search_area",
  "search_hybrid",
  "search_semantic",
] as const;

export type PrefectureFixture = {
  code: string;
  nameJa: string;
  nameEn: string;
  attractions?: Array<Record<string, unknown>>;
  municipalities?: Array<Record<string, unknown>>;
};

const SLUG_TO_FIXTURE: Record<string, PrefectureFixture> = {
  tottori: {
    code: "31",
    nameJa: "鳥取県",
    nameEn: "Tottori",
    attractions: [
      {
        qid: "Q-TEST-TOTTORI-1",
        wikidata_url: "https://www.wikidata.org/wiki/Q-TEST-TOTTORI-1",
        name_ja: "鳥取砂丘",
        name_en: "Tottori Sand Dunes",
        name_zh: null,
        name_ko: null,
        description_en: "Test fixture sand dunes.",
        coordinates: { lat: 35.5, lng: 134.2 },
        prefecture_code: "31",
        admin_code: null,
        admin_name: null,
        types: ["Q207326"],
      },
      {
        qid: "Q900000001",
        wikidata_url: "https://www.wikidata.org/wiki/Q900000001",
        name_ja: "テスト灯台",
        name_en: "Test Lighthouse",
        name_zh: null,
        name_ko: null,
        description_en: "Test fixture lighthouse.",
        coordinates: { lat: 35.55, lng: 134.25 },
        prefecture_code: "31",
        admin_code: null,
        admin_name: null,
        types: [],
      },
      {
        // A 文化庁 row whose old id named two properties (issue #82).
        qid: "BUNKA-401-90721",
        legacy_qid: "BUNKA-90721",
        wikidata_url: "https://kunishitei.bunka.go.jp/heritage/detail/401/90721",
        name_ja: "テスト史跡",
        name_en: null,
        name_zh: null,
        name_ko: null,
        description_en: null,
        coordinates: { lat: 35.52, lng: 134.22 },
        prefecture_code: "31",
        admin_code: null,
        admin_name: null,
        types: [],
        source_anchor: "bunka_kunishitei",
      },
    ],
    municipalities: [
      {
        municipality: {
          code: "31201",
          name: "鳥取市",
          prefecture_code: "31",
          prefecture_name: "鳥取県",
        },
        spots: [
          {
            id: "31201-tottori-castle",
            url: "https://www.city.tottori.lg.jp/kanko/tottori-castle",
            name: "鳥取城跡",
            description:
              "Historic hilltop castle ruins overlooking the city, a popular sightseeing spot with stone walls, cherry blossoms in spring, and panoramic views from Kyusho-zan.",
            category: null,
            address: "鳥取県鳥取市東町",
            coordinates: { lat: 35.5106, lng: 134.2515 },
            language: "en",
            source_url: "https://www.city.tottori.lg.jp/kanko/tottori-castle",
            last_scraped_at: "2026-08-01T00:00:00.000Z",
            body_paragraphs: [
              "Tottori Castle was the seat of the Ikeda clan and its ruins are now a designated national historic site.",
              "The grounds are one of the region's best-known cherry blossom viewing spots.",
            ],
          },
        ],
      },
    ],
  },
  kochi: {
    code: "39",
    nameJa: "高知県",
    nameEn: "Kochi",
    attractions: [],
  },
};

function defaultFixtureForSlug(slug: string): PrefectureFixture {
  return (
    SLUG_TO_FIXTURE[slug] ?? {
      code: "00",
      nameJa: slug,
      nameEn: slug,
      attractions: [],
    }
  );
}


/**
 * One campground with stored official-page text, so the get_hotels
 * `official_page` surface (DATA_SOURCES.md #45) has something to assert
 * against. Fictional operator and domain — fixtures never copy a real page.
 */
export const FIXTURE_CAMPGROUND = {
  "id": "fixture-campground-1",
  "confidence": "confirmed",
  "name": "フィクスチャキャンプ場",
  "name_en": "Fixture Campground",
  "name_zh": null,
  "name_ko": null,
  "coordinates": {
    "lat": 35.5,
    "lng": 134.2
  },
  "phone": null,
  "website": "https://fixture-camp.example.jp/",
  "type": "camp_site",
  "postal_code": null,
  "street": null,
  "prefecture_code": "31",
  "sources": [
    {
      "source": "osm",
      "id": "node/1",
      "url": "https://www.openstreetmap.org/node/1"
    }
  ]
} as const;

export const FIXTURE_OFFICIAL_PAGES = {
  "id": "fixture-campground-1",
  "name": "フィクスチャキャンプ場",
  "prefecture_code": "31",
  "homepage": "https://fixture-camp.example.jp/",
  "pages": [
    {
      "url": "https://fixture-camp.example.jp/price.html",
      "final_url": "https://fixture-camp.example.jp/price.html",
      "title": "ご利用料金",
      "http_status": 200,
      "content_sha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      "chars": 24,
      "charset": "shift_jis",
      "text": "ご利用料金 1区画 4,000円 営業期間 4月〜11月",
      "fetched_at": "2026-10-08T00:00:00Z"
    }
  ],
  "pages_attempted": 2,
  "pages_failed": 0,
  "crawled_at": "2026-10-08T00:00:00Z",
  "pages_fetched_at": "2026-10-08T00:00:00Z"
} as const;


/**
 * A campground with no website at all — the common case in this layer, and the
 * one that should come back with a where-to-look pointer rather than nothing.
 */
export const FIXTURE_CAMPGROUND_NO_SITE = {
  "id": "fixture-campground-2",
  "confidence": "confirmed",
  "name": "フィクスチャ町営野営場",
  "name_en": "Fixture Town Campsite",
  "name_zh": null,
  "name_ko": null,
  "coordinates": {
    "lat": 35.4,
    "lng": 134.3
  },
  "phone": null,
  "website": null,
  "type": "camp_site",
  "postal_code": null,
  "street": null,
  "prefecture_code": "31",
  "sources": [
    {
      "source": "osm",
      "id": "node/2",
      "url": "https://www.openstreetmap.org/node/2"
    }
  ]
} as const;


/** Place context for the website-less fixture campground (DATA_SOURCES #46). */
export const FIXTURE_PLACE_CONTEXT = {
  "id": "fixture-campground-2",
  "name": "フィクスチャ町営野営場",
  "prefecture_code": "31",
  "coordinates": {
    "lat": 35.4,
    "lng": 134.3
  },
  "municipality": {
    "muni_code": "31201",
    "name": "鳥取市",
    "prefecture_name": "鳥取県",
    "locality": "国府町",
    "source": "国土地理院 (Geospatial Information Authority of Japan) reverse geocoder",
    "source_url": "https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress",
    "retrieved_at": "2026-10-08T00:00:00Z"
  },
  "nearest_station": {
    "name_ja": "フィクスチャ駅",
    "name_en": "Fixture Station",
    "qid": "Q-TEST-ST-1",
    "straight_line_m": 3200
  },
  "nearest_park": {
    "name_ja": "フィクスチャ国定公園",
    "name_en": "Fixture Quasi-National Park",
    "qid": "Q-TEST-PARK-1",
    "straight_line_m": 8100,
    "park_kind": "quasi_national_park",
    "park_area_km2": 123.4
  },
  "nearby_attractions": [
    {
      "name_ja": "フィクスチャ滝",
      "name_en": "Fixture Falls",
      "qid": "Q-TEST-ATT-1",
      "straight_line_m": 1800
    }
  ],
  "osm_facts": {
    "fee": "no",
    "toilets": "yes",
    "capacity_tents": "20"
  },
  "derived_at": "2026-10-08T00:00:00Z"
} as const;


/**
 * Two rows carrying ids the lodging audit acts on (src/lib/excluded_lodgings.ts):
 * one it deletes, one it reclassifies. Real ids, fictional names — the point is
 * that the server applies the audit to whatever master it is given.
 */
export const FIXTURE_AUDITED_OUT = {
  "id": "b39095fa1910",
  "confidence": "confirmed",
  "name": "フィクスチャ市立第一小学校",
  "name_en": null,
  "name_zh": null,
  "name_ko": null,
  "coordinates": {
    "lat": 35.45,
    "lng": 134.25
  },
  "phone": null,
  "website": null,
  "type": "camp_site",
  "postal_code": null,
  "street": null,
  "prefecture_code": "31",
  "sources": [
    {
      "source": "osm",
      "id": "node/3",
      "url": "https://www.openstreetmap.org/node/3"
    }
  ]
} as const;

export const FIXTURE_AUDITED_RELABEL = {
  "id": "179ec251dd73",
  "confidence": "confirmed",
  "name": "フィクスチャホテル",
  "name_en": null,
  "name_zh": null,
  "name_ko": null,
  "coordinates": {
    "lat": 35.46,
    "lng": 134.26
  },
  "phone": null,
  "website": null,
  "type": "camp_site",
  "postal_code": null,
  "street": null,
  "prefecture_code": "31",
  "sources": [
    {
      "source": "osm",
      "id": "node/4",
      "url": "https://www.openstreetmap.org/node/4"
    }
  ]
} as const;

/** Official explanatory texts (#53): two that name one spot, one theme text. */
export const FIXTURE_OFFICIAL_TEXTS = {
  records: [
    {
      entry_id: "R6-90001",
      url: "https://www.mlit.go.jp/tagengo-db/R6-90001.html",
      title_ja: "テスト灯台",
      prefectures: ["鳥取県"],
      prefecture_codes: ["31"],
      genres: ["建造物・施設"],
      media: ["看板"],
      fiscal_year: 2024,
      council: "テスト観光協議会",
      address: "鳥取県鳥取市テスト町1",
      texts: {
        en: { title: "Test Lighthouse", body: "The lighthouse first lit in 1900.\n\nIt still guides ships." },
        ja: { title: "テスト灯台", body: "灯台は1900年に初点灯しました。\n\n今も船を導いています。" },
        ko: { title: "테스트 등대", body: "등대는 1900년에 처음 켜졌습니다." },
      },
      fetched_at: "2026-11-25T00:00:00.000Z",
    },
    {
      entry_id: "R6-90002",
      url: "https://www.mlit.go.jp/tagengo-db/R6-90002.html",
      title_ja: "鳥取城跡 - 概要",
      prefectures: ["鳥取県"],
      prefecture_codes: ["31"],
      genres: ["史跡・城跡"],
      media: ["パンフレット"],
      fiscal_year: 2023,
      council: "テスト観光協議会",
      address: "鳥取県鳥取市東町",
      texts: { en: { title: "Tottori Castle Ruins", body: "The castle stood on Mt. Kyusho." } },
      fetched_at: "2026-11-25T00:00:00.000Z",
    },
    {
      entry_id: "R6-90003",
      url: "https://www.mlit.go.jp/tagengo-db/R6-90003.html",
      title_ja: "因幡の白うさぎの物語",
      prefectures: ["鳥取県"],
      prefecture_codes: ["31"],
      genres: ["集落・街"],
      media: ["Webページ"],
      fiscal_year: 2022,
      council: "テスト観光協議会",
      address: null,
      texts: { en: { title: "The Hare of Inaba", body: "A myth told along this coast." } },
      fetched_at: "2026-11-25T00:00:00.000Z",
    },
    {
      entry_id: "R6-90004",
      url: "https://www.mlit.go.jp/tagengo-db/R6-90004.html",
      title_ja: "テスト砂丘湖",
      prefectures: ["鳥取県"],
      prefecture_codes: ["31"],
      genres: ["自然"],
      media: ["看板"],
      fiscal_year: 2024,
      council: "テスト観光協議会",
      address: "鳥取県鳥取市福部町",
      texts: { en: { title: "Test Dune Lake", body: "A lake behind the dunes." } },
      fetched_at: "2026-11-25T00:00:00.000Z",
    },
  ],
} as const;

/** A place (#54) the attraction fixtures lack, named by entry R6-90004. */
export const FIXTURE_OFFICIAL_TEXT_PLACES = {
  records: [
    {
      qid: "Q900000777",
      wikidata_url: "https://www.wikidata.org/wiki/Q900000777",
      name_ja: "テスト砂丘湖",
      name_en: "Test Dune Lake",
      name_zh: null,
      name_ko: null,
      description_en: "lake in Tottori Prefecture, Japan",
      coordinates: { lat: 35.54, lng: 134.27 },
      prefecture_code: "31",
      admin_code: "312011",
      admin_name: "鳥取市",
      types: ["Q23397"],
      aliases: [],
      source_anchor: "official_text",
      official_entry_ids: ["R6-90004"],
    },
    {
      qid: "Q900000001",
      wikidata_url: "https://www.wikidata.org/wiki/Q900000001",
      name_ja: "テスト灯台",
      name_en: "Test Lighthouse",
      name_zh: null,
      name_ko: null,
      description_en: null,
      coordinates: { lat: 35.55, lng: 134.25 },
      prefecture_code: "31",
      admin_code: null,
      admin_name: null,
      types: [],
      aliases: ["テスト岬灯台"],
      source_anchor: "official_text",
      official_entry_ids: [],
    },
  ],
} as const;

/** Image layer record (#50) for the Tottori fixture attraction. */
export const FIXTURE_SPOT_IMAGES = {
  qid: "Q-TEST-TOTTORI-1",
  images: [
    {
      url: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Fixture_dunes.jpg/960px-Fixture_dunes.jpg",
      width: 960,
      height: 640,
      source: "wikidata_p18",
      page_url: "https://commons.wikimedia.org/wiki/File:Fixture_dunes.jpg",
      license: "CC BY-SA 4.0",
      license_url: "https://creativecommons.org/licenses/by-sa/4.0",
      author: "Fixture Author",
      attribution_required: true,
      credit: "Photo: Fixture Author / CC BY-SA 4.0 (Wikimedia Commons)",
    },
    {
      url: "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b2/Fixture_lead.jpg/960px-Fixture_lead.jpg",
      width: 960,
      height: 720,
      source: "wikipedia_lead",
      page_url: "https://commons.wikimedia.org/wiki/File:Fixture_lead.jpg",
      license: "CC0",
      license_url: null,
      author: null,
      attribution_required: false,
      credit: "Photo: Wikimedia Commons / CC0 (Wikimedia Commons)",
    },
  ],
};

export function pickFixtureContent(rel: string): string {
  if (rel.startsWith("prefectures/")) {
    const fx = defaultFixtureForSlug(basename(rel, ".json"));
    return JSON.stringify({
      prefecture: { code: fx.code, name: fx.nameJa, name_en: fx.nameEn },
      data_as_of: "2026-01-01",
      source: "test-fixture",
      municipalities: fx.municipalities ?? [],
      wikidata_attractions: fx.attractions ?? [],
    });
  }
  if (rel === "hotels/master.json") {
    return JSON.stringify({
      generated_at: "2026-01-01",
      hotels: [
        FIXTURE_CAMPGROUND,
        FIXTURE_CAMPGROUND_NO_SITE,
        FIXTURE_AUDITED_OUT,
        FIXTURE_AUDITED_RELABEL,
      ],
    });
  }
  if (rel === "campgrounds/place_context.jsonl") {
    return `${JSON.stringify(FIXTURE_PLACE_CONTEXT)}\n`;
  }
  if (rel === "campgrounds/official_pages.jsonl") {
    return `${JSON.stringify(FIXTURE_OFFICIAL_PAGES)}\n`;
  }
  if (rel === "_state/wikidata_attractions.json") {
    return JSON.stringify({ attractions: [] });
  }
  if (rel === "images/municipal/tottori.json") {
    return JSON.stringify({
      prefecture: "31",
      records: [
        {
          key: "spot:31201-tottori-castle",
          images: [
            {
              url: "https://www.city.tottori.example.jp/kanko/img/castle_ruins.jpg",
              source: "municipal_page",
              page_url: "https://www.city.tottori.example.jp/kanko/castle.html",
            },
          ],
        },
      ],
    });
  }
  if (rel === "_state/official_text_places.json") {
    return JSON.stringify(FIXTURE_OFFICIAL_TEXT_PLACES);
  }
  if (rel === "official_texts/mlit_tagengo.json") {
    return JSON.stringify(FIXTURE_OFFICIAL_TEXTS);
  }
  if (rel === "images/wikidata_images.json") {
    return JSON.stringify({
      records: [FIXTURE_SPOT_IMAGES, { ...FIXTURE_SPOT_IMAGES, qid: "Q900000001" }],
    });
  }
  if (rel === "translations/descriptions_complete.jsonl") {
    return `${JSON.stringify({
      qid: "Q-TEST-DESC-1",
      name_ja: "テスト名所",
      descriptions: { en: "Test description.", ja: "テスト説明。" },
    })}\n`;
  }
  if (rel === "translations/multilingual_complete.jsonl") {
    return `${JSON.stringify({
      qid: "Q-TEST-ML-1",
      names: { ja: "テスト", en: "Test", zh: "测试", ko: "테스트" },
    })}\n`;
  }
  if (rel === "r3/translations/r3_translations.jsonl") {
    return `${JSON.stringify({ id: "fixture", lang: "en", text: "test" })}\n`;
  }
  if (rel === "r3/west_goldenroute.json") {
    return JSON.stringify({
      source: {
        name: "GOLDEN ROUTE to WEST JAPAN (fixture)",
        authority: "test",
        url: "https://japan-west-goldenroute.com/",
        license: "test",
      },
      fetched_at: "2026-01-01",
      total: 2,
      records: [
        {
          source: "west_goldenroute",
          authority: "test",
          record_id: "destination:beppu-city",
          record_type: "destination",
          name_en: "Beppu City",
          name_ja: "別府市",
          description_en: "Fixture destination guide.",
          body_en: null,
          categories: ["Wellness"],
          seasons: ["Winter"],
          destinations: [],
          prefecture_codes: ["44"],
          official_links: [],
          url: "https://japan-west-goldenroute.com/destinations/beppu-city/",
          fetched_at: "2026-01-01",
        },
        {
          source: "west_goldenroute",
          authority: "test",
          record_id: "itinerary:short01",
          record_type: "itinerary",
          name_en: "Fixture Model Course",
          name_ja: null,
          description_en: "Fixture itinerary crossing western Japan.",
          body_en: null,
          categories: [],
          seasons: [],
          destinations: [],
          prefecture_codes: ["28", "44"],
          official_links: [],
          url: "https://japan-west-goldenroute.com/itineraries/short01/",
          fetched_at: "2026-01-01",
        },
      ],
    });
  }
  if (rel.startsWith("r3/")) {
    return JSON.stringify({
      source: { name: "test", authority: "test", url: "", license: "" },
      fetched_at: "2026-01-01",
      total: 0,
      records: [],
    });
  }
  if (rel.startsWith("food/")) {
    return JSON.stringify({
      prefecture: basename(rel, ".json"),
      generated_at: "2026-01-01",
      source: "test-fixture",
      count: 0,
      entries: [],
    });
  }
  if (rel.startsWith("_state/")) return JSON.stringify({});
  if (rel.startsWith("glossary/")) return JSON.stringify([]);
  return "{}";
}

export async function materialiseFixtures(cacheDir: string): Promise<void> {
  // Optional layers included on purpose: ensureDataFromHf() downloads ANY
  // missing file, optional or not — leaving them out silently turns the
  // "fully offline" smoke suite into a network test that only passes when
  // Hugging Face responds inside the hook timeout.
  for (const rel of [...RUNTIME_FILES, ...OPTIONAL_RUNTIME_FILES]) {
    const full = join(cacheDir, rel);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, pickFixtureContent(rel), "utf8");
  }
}
