---
license: cc-by-4.0
language:
  - en
  - ja
  - zh
  - ko
  - fr
  - es
  - de
  - it
  - pt
  - ru
  - th
  - vi
  - id
  - ms
  - ar
  - hi
  - tl
task_categories:
  - text-retrieval
  - translation
tags:
  - tourism
  - travel
  - japan
  - mcp
  - model-context-protocol
  - geography
  - cultural-heritage
size_categories:
  - 100K<n<1M
pretty_name: Japan Travel MCP — Comprehensive Travel Data
---

# Japan Travel MCP — Data

The runtime data for the [japan-travel-mcp](https://github.com/ookami0210/japan-travel-mcp)
Model Context Protocol server. Comprehensive Japanese travel data for AI agents,
built from public official sources, covering all 47 prefectures and 1,938 local
government entities.

> Code lives on GitHub: [github.com/ookami0210/japan-travel-mcp](https://github.com/ookami0210/japan-travel-mcp)
> Data lives here. The npm package downloads this dataset on first run.

## Why this dataset exists

Japan's tourism information — created to reach the world — is published across
thousands of municipal websites. Almost none of it is accessible to AI agents in
a structured, multilingual form. This dataset fixes that gap.

— **KJ Sunada**, founder of [KabuK Style](https://kabuk.co.jp/)

## What's inside

```
translations/
  descriptions_complete.jsonl     # 13,394 attractions × 18 languages — rich
                                  # 200-300 char tourism descriptions
  multilingual_complete.jsonl     # 13,961 attractions × 18 languages — names
  multilingual_wikipedia.jsonl    # 18-language names from Wikipedia sitelinks
  jp_en.jsonl                     # JP → EN canonical name mapping

prefectures/                      # 47 prefecture files: municipal-scrape spots
                                  # + Wikidata attractions per prefecture

hotels/
  master.json                     # ~20,000 accommodations (Wikidata + OSM merged)

campgrounds/
  official_pages.jsonl            # Official-page text for 241 campgrounds whose
                                  # own site is live (2,178 campgrounds and
                                  # glamping sites in the lodging layer, 370
                                  # with a URL on record).
                                  # Homepage + up to 7 pages carrying season, pitch
                                  # prices, facilities, access and rules; verbatim
                                  # text with a sha256 per page so a consumer can
                                  # re-read only what changed. Refreshed monthly.
  place_context.jsonl             # What every campground's coordinate can say:
                                  # the municipality and neighbourhood it falls in
                                  # (国土地理院 reverse geocoder), the nearest
                                  # railway station, the nearest national /
                                  # quasi-national park with that park's own area,
                                  # attractions within 15 km, and the facility tags
                                  # OpenStreetMap carries. Exists because 1,790 of
                                  # the 2,075 campgrounds have no website — this is
                                  # the data they do have.

r3/                               # Official designation registries
  maff_gi.json                    # 172 MAFF Geographical Indications (food / agri-products)
  meti_densan.json                # 231 METI-designated Traditional Crafts (Dentō Kōgeihin)
  japan_heritage.json             # 104 Japan Heritage stories (Nihon Isan)
  bunka_intangible.json           # 125 Important Intangible Cultural Properties
  unesco_japan.json               # 58 UNESCO ICH inscriptions for Japan
  translations/
    r3_translations.jsonl         # 690 designation records × 18 languages

glossary/
  seed_canonical.json             # House style for translations
  mlit_canonical.json             # Japan Tourism Agency (MLIT) official terminology
  wikipedia_multilingual.json     # 18-language Wikipedia sitelinks (build-time)

_state/
  wikidata_attractions.json       # 41,404 Wikidata attractions, ja-anchored
  municipalities.json             # 1,938 municipalities + designated-city wards
  municipality_centroids.json     # JIS-coded centroid coordinates
  official_urls.json              # Resolved official tourism site URLs
```

## Source policy — official build-up only

This dataset only contains records that an authoritative public body has
designated, scraped from that body's own publication. No editorial picks,
no AI-curated lists, no UGC.

| Layer | Authority | License of source |
|:---|:---|:---|
| Municipal tourism pages | 1,938 city / town / ward governments of Japan | Public information; per-page robots.txt respected |
| Wikidata attractions | Wikidata, Wikimedia Foundation | CC0 |
| Spot images (`images/`) | Wikidata P18 and the entity's own ja / en Wikipedia lead image, file metadata from Wikimedia Commons | Each image keeps its own license (CC0 / public domain / CC BY / CC BY-SA), stored per image with author, Commons file page and a credit line. The dataset holds URLs and metadata only, never image files |
| Official-site images (`images/official_site_images.json`) | The image each attraction's own official website (Wikidata P856) names for itself (`og:image`) | Rights remain with the site; stored as URL, size, source page and a credit line naming the site. Removal on request |
| Municipal page images (`images/municipal/<prefecture>.json`) | The picture of the municipal or tourism-association page a municipal spot was read from (its `og:image`, else the first body image that is not site furniture) | Rights remain with the publishing body; stored as URL, source page and a credit line naming the site. Removal on request |
| Official explanatory texts (`official_texts/mlit_tagengo.json`) | 観光庁 地域観光資源の多言語解説文データベース: texts regional councils had written for inbound visitors (en / ja, later years zh-Hans / zh-Hant / ko) | 政府標準利用規約 based terms: reuse with the credit line stored on each record; texts are kept verbatim because the source asks that they not be rewritten |
| Places named by official texts (`_state/official_text_places.json`) | Wikidata items whose exact Japanese label is the place an official explanatory text names, in the same prefecture | CC0 (Wikidata) |
| Hotels | Wikidata (CC0) + OpenStreetMap (ODbL) | CC0 + ODbL |
| Campground official pages | each campground operator, from its own public site | Operator's own text, kept as a dated snapshot with source URL and retrieval time. Rights remain with the operator; removal on request within 48 h |
| Campground place context | 国土地理院 (municipality per coordinate) + this dataset's own station / park / attraction layers + OpenStreetMap (facility tags) | 国土地理院 public service, attributed per record; OSM parts ODbL |
| Tourist descriptions (17-lang) | AI-generated from Wikidata-derived structured data + project glossary | CC BY 4.0 (this compilation) |
| Geographical Indications (GI) | Ministry of Agriculture, Forestry and Fisheries (MAFF) | Government Standard Terms of Use 2.0 (CC BY 4.0 compatible) |
| Traditional Crafts (Dentō Kōgeihin) | Ministry of Economy, Trade and Industry (METI) / Association for the Promotion of Traditional Craft Industries | Public designation; cited |
| Japan Heritage (Nihon Isan) | Agency for Cultural Affairs | Public designation; cited |
| Important Intangible Cultural Properties (Jūyō Mukei Bunkazai / Folk) | Agency for Cultural Affairs — mirrored via Wikidata | CC0 (Wikidata mirror) |
| UNESCO ICH inscriptions for Japan | UNESCO — mirrored via Wikidata | CC0 (Wikidata mirror) |

## 17 supported languages

English (en), Japanese (ja), Chinese Simplified (zh), Korean (ko),
French (fr), Spanish (es), German (de), Italian (it), Portuguese (pt),
Russian (ru), Thai (th), Vietnamese (vi), Indonesian (id), Malay (ms),
Arabic (ar), Hindi (hi), Tagalog (tl).

The 17 were chosen to cover the JNTO inbound-tourism priority languages plus
major source markets across Asia-Pacific, Europe, and the Middle East.

## Coverage

All 47 prefectures are populated; every entity has descriptions in **all 17
languages** (no per-language gaps inside the 13,394-entity description set).
The chart shows the per-prefecture entity count — the long tail outside Kyoto
/ Tokyo / Hokkaido is the actual point of this dataset.

![Coverage by prefecture](coverage_chart.png)

**13,394 attractions × 18 languages = 241,092 description cells.** Traditional Chinese (`zh-Hant`, Taiwan
lexicon) is derived from the quality-controlled Simplified layer via
deterministic OpenCC conversion (s2twp); records added after 2026-08 are
generated natively in both Chinese scripts. Plus 690
official-designation records (MAFF GI, METI crafts, Japan Heritage,
Bunka-cho intangible records, UNESCO ICH) translated to the same 17
languages = 12,420 more cells. Plus 13,961 canonical names × 18 languages
= 237,337 more cells.

The `zh` name of a spot is Simplified Chinese. Names taken from Chinese
Wikipedia sitelinks or written with Japanese character forms are converted
with a deterministic character mapping (OpenCC plus a short supplement) and
carry `sources.zh = "script_normalized"`.

## Refresh cadence

The GitHub Actions cron in the [code repo](https://github.com/ookami0210/japan-travel-mcp)
refreshes data on two tracks and re-publishes to this dataset:

| Track | Items | Cycle | Per-day work |
|:---|:---|:---|:---|
| Municipal tourism pages | 1,938 entities | rolling 30 days | ~70 / day |
| Official designation sources | 5 sources | rolling 7 days | 1–2 sources / day |
| Campground official pages | 241 sites | rolling 30 days | monthly batch |

Each domain is hit at most once per cycle.

## How to use

### Via the MCP server (recommended)

```bash
npm install -g japan-travel-mcp
japan-travel-mcp                  # downloads this dataset to ~/.japan-travel-mcp/data/ on first run
```

Then add to your AI agent's MCP config (Claude Desktop, Cursor, etc.).

### Direct download

```python
from huggingface_hub import snapshot_download
local_dir = snapshot_download(
    repo_id="open-travel/japan-travel-mcp-data",
    repo_type="dataset",
)
```

```bash
# Or via git-lfs:
git clone https://huggingface.co/datasets/open-travel/japan-travel-mcp-data
```

## Citation

If you use this dataset in research or a product, please cite:

```
KJ Sunada, "Japan Travel MCP", 2026.
GitHub: https://github.com/ookami0210/japan-travel-mcp
HF dataset: https://huggingface.co/datasets/open-travel/japan-travel-mcp-data
License: CC BY 4.0
```

## License

**Data**: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — free to use
including commercially, attribution required.

**Code** (separate repo): [MIT](https://github.com/ookami0210/japan-travel-mcp/blob/main/LICENSE).

Underlying source data carries its own licenses (see source-policy table above).
Images are not covered by the dataset license: show each image with its `credit`
and follow its own `license`.
Official explanatory texts (`official_texts/`) are the Japan Tourism Agency's: show
them unchanged with each record's `credit`.
