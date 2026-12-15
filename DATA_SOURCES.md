# Data Sources — japan-travel-mcp

> **THE RULE (one sentence)**:
> _Any PR that adds, modifies, or removes a data source MUST update this
> file AND pass `npm run validate:data-sources` (CI green) before it is
> allowed to merge._

That rule is enforced by [`scripts/validate_data_sources.ts`](scripts/validate_data_sources.ts)
running automatically on every PR via
[`.github/workflows/validate-data-sources.yml`](.github/workflows/validate-data-sources.yml).
The PR template ([`.github/pull_request_template.md`](.github/pull_request_template.md))
shows the per-channel checklist when you open the PR.

If you're hitting a CI failure on this validator, read the error
message — it points exactly at what's out of sync (fetcher file ↔ this
MD ↔ `r3_refresh.ts` ↔ workflow yml).

---

This is the **single source of truth** for what data is fetched, from where,
under what license, with what cadence, and into what file. Every fetcher
implementation MUST be registered here. Every rotation scheduler reads from
here to plan its work.

If a source is not listed here, **it is not being fetched**. If you think
something should be fetched but isn't here, propose adding it via a PR
that updates this document AND lands the fetcher.

Companion docs:
- [`DATA_POLICY.md`](DATA_POLICY.md) — what we collect / robots.txt / 30-day SLA
- [`docs/EDITORIAL_POLICY.md`](docs/EDITORIAL_POLICY.md) — content principle (公式の積み上げ)
- [`docs/automation/AUTOMATION_DESIGN.md`](docs/automation/AUTOMATION_DESIGN.md) — scraper rotation design

## Conventions

- **Status**:
  - `active` — fetcher implemented AND wired to a rotation channel (running
    in some venue: local cold-start or gh-actions steady)
  - `scaffolded` — fetcher file exists in scrapers/ but rotation wiring
    not yet done (no records produced yet, awaiting completion). Validator
    accepts it without channel/rotation registration.
  - `planned` — agreed but not implemented (no fetcher file yet)
  - `deprecated` — legacy, not running

- **Cadence (steady)**: the steady-state refresh rate this source SHOULD
  run at when in normal operation. Each source has a single canonical
  cadence regardless of where it currently runs.

- **Execution venue (current)**: where the source CURRENTLY runs. Two modes:
  - **local** — one-shot run on the operator's machine, used during the
    cold-start / bootstrap phase to populate the corpus quickly without
    incurring GitHub Actions runtime
  - **gh-actions** — scheduled run via GitHub Actions (the steady mode)

  Source identity and steady cadence are unchanged across modes; only the
  execution venue differs. A source migrates from `local` → `gh-actions`
  when the corresponding workflow is enabled.

- **License**: per the project data principle, public information from
  official bodies (政府機関 / 自治体 / 公式団体) is in scope even when no
  explicit open license is stated, with takedown-on-request as the
  operating contract. CC0 / CC BY 4.0 / ODbL / 政府標準利用規約 are
  preferred when available. Listed for traceability.

- **Coverage**: how many records currently in master / target

## Master rotation contract (= steady channels)

Every active source MUST be assigned to exactly one of the following
steady channels. The channel defines the eventual GH Actions workflow + cadence.
Currently several sources run via local one-shot during cold-start —
they are still in this table and graduate to GH Actions when the
corresponding workflow flips ON.

| Channel | Workflow (steady) | Cadence | Current venue | Sources |
|:---|:---|:---|:---|:---|
| **MUNI** | `steady-scrape.yml` | daily cron 03:00 JST, 65–130 munis/day, 30-day SLA | gh-actions (cron OFF until launch) | #23 |
| **R3** | `steady-scrape.yml` (chained `r3_refresh.ts`) | weekly per-source rotation (Mon/Tue/Wed/Thu); #48 daily | gh-actions (chained) | #5–9, #48 |
| **DMO** | `dmo-refresh.yml` | bi-weekly (1st + 15th) 04:00 JST | gh-actions (cron OFF until launch) | #10–13 |
| **WD-FOUNDATION** | `wd-foundation.yml` (matrix legs) | monthly (1st) 05:00 JST | gh-actions (cron OFF until launch) | #1–4, #15–19, #24, #25, #29–38, #39 |
| **GLOSSARY** | `wd-foundation.yml` (leg `glossary`) | monthly | gh-actions (cron OFF until launch) | #20–22 |
| **WIKIPEDIA-ABSTRACT** | `wd-foundation.yml` (leg `wikipedia-summaries`) | monthly | gh-actions (cron OFF until launch) | #34 / #35 / #36 (live) / #P1 (planned alias) |
| **LODGING** | `campground-refresh.yml` | monthly (8th) 05:00 JST | gh-actions | #45, #46, #47 |
| **FACTS** | (operator machine; `fetch_official_page_facts.ts`) | monthly, 30-day recheck | local | #49 |
| **EVENTS** | (planned) | weekly during seasons | local (cold-start, planned) | #P4, #P10, #P14 |
| **SEASONAL** | (planned) | weekly during seasons | gh-actions (planned) | #P9 |

Additionally, the corpus is refreshed end-to-end on demand via
`burst-scrape.yml` (manual `workflow_dispatch` + PR-label `burst-required`)
and the embedding index is rebuilt automatically by
`embeddings-rebuild.yml` on each successful `wd-foundation.yml` run.
See [`docs/automation/AUTOMATION_DESIGN.md`](docs/automation/AUTOMATION_DESIGN.md)
for the launch-grade design including the budget calculation and the single
launch switch.

If a source has no channel yet, it is `planned`. Implementing a fetcher
requires either extending an existing channel or creating a new one.

---

## Master source list

### Government registries (中央)

#### #1 — 全国地方公共団体コード (master municipality list)
- **Authority**: 総務省 (Ministry of Internal Affairs and Communications)
- **URL**: https://www.soumu.go.jp/denshijiti/code.html (XLSX)
- **License**: public domain
- **Fetcher**: `scrapers/sources/fetch_municipalities.ts`
- **Output**: `data/_state/municipalities.json`
- **Cadence**: monthly (rare changes)
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: 1,938 munis (47 prefs × all sub-units)
- **Status**: `active`

#### #2 — Municipality centroid coordinates
- **Authority**: Wikidata
- **URL**: https://query.wikidata.org/sparql (P625 for muni Q-IDs)
- **License**: CC0
- **Fetcher**: `scrapers/sources/fetch_municipality_centroids.ts`
- **Output**: `data/_state/municipality_centroids.json`
- **Cadence**: monthly
- **Channel**: WD-FOUNDATION
- **Coverage**: 1,938 munis
- **Status**: `active`

#### #3 — Official municipal / prefectural URLs
- **Authority**: Wikidata
- **URL**: https://query.wikidata.org/sparql (P856 official site)
- **License**: CC0
- **Fetcher**: `scrapers/sources/fetch_official_urls.ts`
- **Output**: `data/_state/official_urls.json`
- **Cadence**: monthly
- **Channel**: WD-FOUNDATION
- **Coverage**: 1,938 munis + 47 prefs
- **Status**: `active`

#### #4 — Tourism organization URLs (auto-discovery)
- **Authority**: Each municipality / prefecture (公式観光協会)
- **URL**: search-engine driven discovery
- **License**: 公式機関 (license per site, see DATA_POLICY)
- **Fetcher**: `scrapers/sources/discover_tourism_orgs.ts`
- **Output**: `data/_state/tourism_org_urls.json`
- **Cadence**: quarterly (URL drift slow)
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: ~85% of munis with discovered tourism org
- **Status**: `active`

### Cultural designation programs (公式登録/認定制度)

#### #5 — 農林水産省 地理的表示 (MAFF GI)
- **Authority**: 農林水産省
- **URL**: https://www.maff.go.jp/j/shokusan/gi_act/register/
- **License**: 政府標準利用規約 2.0 (= CC BY 4.0 互換)
- **Fetcher**: `scrapers/sources/fetch_maff_gi.ts`
- **Output**: `data/r3/maff_gi.json`
- **Cadence**: weekly (Mon)
- **Channel**: R3
- **Coverage**: 172 records
- **Status**: `active`

#### #6 — 経済産業省 伝統的工芸品 (METI Densan)
- **Authority**: 経済産業省
- **URL**: https://kougeihin.jp
- **License**: 公式情報 (政府標準利用規約)
- **Fetcher**: `scrapers/sources/fetch_meti_densan.ts`
- **Output**: `data/r3/meti_densan.json`
- **Cadence**: weekly (Tue)
- **Channel**: R3
- **Coverage**: 231 records
- **Status**: `active`

#### #7 — 文化庁 日本遺産 (Japan Heritage stories)
- **Authority**: 文化庁
- **URL**: https://japan-heritage.bunka.go.jp/
- **License**: 出典明記による二次利用可
- **Fetcher**: `scrapers/sources/fetch_japan_heritage.ts`
- **Output**: `data/r3/japan_heritage.json`
- **Cadence**: weekly (Wed)
- **Channel**: R3
- **Coverage**: 104 stories (designated narratives)
- **Status**: `active`

#### #8 — 文化庁 重要無形文化財 (Bunka Intangible)
- **Authority**: 文化庁 (carrier: Wikidata)
- **URL**: https://query.wikidata.org/sparql
- **License**: CC0 (Wikidata) / 公式 (文化庁)
- **Fetcher**: `scrapers/sources/fetch_bunka_intangible.ts`
- **Output**: `data/r3/bunka_intangible.json`
- **Cadence**: weekly (Thu)
- **Channel**: R3
- **Coverage**: 125 records
- **Status**: `active`

#### #9 — UNESCO Intangible Cultural Heritage (Japan)
- **Authority**: UNESCO (carrier: Wikidata)
- **URL**: https://query.wikidata.org/sparql
- **License**: CC0 (Wikidata) / UNESCO public list
- **Fetcher**: `scrapers/sources/fetch_unesco_japan.ts`
- **Output**: `data/r3/unesco_japan.json`
- **Cadence**: weekly (Thu)
- **Channel**: R3
- **Coverage**: 58 inscriptions (Japan)
- **Status**: `active`

### DMO (観光庁 公式)

#### #10 — 観光庁 DMO 登録簿
- **Authority**: 観光庁 (Japan Tourism Agency)
- **URL**: https://www.mlit.go.jp/kankocho/seisaku_seido/kanrendantai/dmo_kanko_chiiki.html
- **License**: 公式 (政府標準利用規約)
- **Fetcher**: `scrapers/sources/fetch_dmo.py`
- **Output**: `data/r3/dmo.json`
- **Cadence**: monthly
- **Channel**: DMO
- **Coverage**: ~326 DMOs (full official registry)
- **Status**: `active`

#### #11 — DMO 観光計画書 (DMO plans)
- **Authority**: 観光庁
- **URL**: same as #10 (PDF links per DMO)
- **License**: 公式
- **Fetcher**: `scrapers/sources/fetch_dmo_plans.py`
- **Output**: `data/dmo/<dmo_id>/plan.pdf` etc.
- **Cadence**: quarterly
- **Channel**: DMO
- **Coverage**: ~80% of DMOs have plans
- **Status**: `active`

#### #12 — DMO website discovery
- **Authority**: search-engine driven from DMO names
- **URL**: —
- **License**: discovery only
- **Fetcher**: `scrapers/sources/find_dmo_websites.py`
- **Output**: `data/_state/dmo_seed_urls.json`
- **Cadence**: quarterly
- **Channel**: DMO (manual seed step)
- **Coverage**: 326 DMOs → ~88% URL identified
- **Status**: `active`

#### #13 — DMO 公式サイト scrape
- **Authority**: each DMO
- **URL**: per DMO official site
- **License**: 公式機関 (per site, robots.txt 尊重)
- **Fetcher**: `scrapers/sources/scrape_dmo_websites.ts`
- **Output**: `data/dmo/<dmo_slug>/` (per-DMO directory with extracted pages)
- **Cadence**: bi-weekly
- **Channel**: DMO
- **Coverage**: ~326 DMOs scraped
- **Status**: `active`

### Wikidata (broad coverage)

#### #14 — Wikidata attractions v1 (deprecated, kept as data origin)
- **Authority**: Wikidata
- **URL**: https://query.wikidata.org/sparql
- **License**: CC0
- **Fetcher**: `scrapers/sources/fetch_wikidata_attractions.ts`
- **Output**: `data/_state/wikidata_attractions.json`
- **Cadence**: —
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: 12 P31 type chain (subset of v2)
- **Status**: `deprecated` (superseded by v2 + p1435)

#### #15 — Wikidata attractions v2 (broader P31 type chain)
- **Authority**: Wikidata
- **URL**: https://query.wikidata.org/sparql (P625 coordinates, P856 official website, rdfs:label multilingual)
- **License**: CC0
- **Fetcher**: `scrapers/sources/fetch_wikidata_attractions_v2.ts`
- **Output**: `data/_state/wikidata_attractions.json` (master file)
- **Cadence**: monthly+ (one-shot per schema change)
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: 40 P31 classes, listed with their Wikidata labels in `scrapers/lib/wikidata_attraction_types.ts` (`npx tsx scripts/check_wikidata_type_labels.ts` checks them against live Wikidata). The published snapshot is still the v1 fetch of 2026-04-25 (62,715 items); the first v2.3 refresh replaces it. Each item also carries `official_url` (P856) when Wikidata publishes one — an honest null otherwise. The current snapshot is topped up between full fetches by `scrapers/backfill_attraction_official_urls.ts` (P856 via the wbgetentities REST API, non-destructive).
- **Status**: `active`

#### #16 — Wikidata P1435 heritage anchor
- **Authority**: Wikidata
- **URL**: https://query.wikidata.org/sparql
- **License**: CC0
- **Fetcher**: `scrapers/sources/fetch_wikidata_p1435.ts`
- **Output**: `data/_state/wikidata_attractions_p1435.json` (sidecar)
- **Cadence**: monthly+ (re-run when designation index updates)
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: 5,567 items with heritage designations + 6 direct-P31 types
- **Status**: `active` (added iter54, 2026-05-04)

#### #40 — OSM food venues (standalone dining layer)
- **Authority**: OpenStreetMap contributors
- **URL**: https://overpass-api.de/api/interpreter (Overpass API)
- **License**: ODbL 1.0 (attribution surfaced in every tool response)
- **Fetcher**: `scrapers/sources/fetch_osm_food.ts`
- **Output**: `data/food/<slug>.json` (one file per prefecture, 47 files)
- **Cadence**: monthly (1st, wd-foundation leg `osm-food`)
- **Channel**: WD-FOUNDATION
- **Coverage**: named dining POIs (amenity = restaurant / cafe / fast_food /
  food_court / ice_cream) per prefecture — name (ja/en where tagged),
  lat/lng, cuisine tags, raw `opening_hours`, venue website
  (`official_url`), wheelchair, takeaway. Honest nulls for everything OSM
  does not carry (price bands, last orders, reservation policy — those
  require a per-venue official-page enrichment pass). Consumed by
  `get_spots` `category=food` via `src/lib/food_layer.ts`.
- **Status**: `active` (2026-08-15 — the dataset previously had NO
  standalone food supply; food-focused consumers measured zero dining
  candidates in major cities)

#### #41 — Food-venue official-page facts (Schema.org JSON-LD)
- **Authority**: each venue's own official site (URL from OSM `website` tag)
- **URL**: per-venue official_url (robots-checked, one page per venue)
- **License**: facts published by the subject itself (structured data
  intended for machine consumption); no free-text copying
- **Fetcher**: `scrapers/sources/fetch_food_official_facts.ts`
- **Output**: `data/food/<slug>.json` (in-place `official_page{...}` per
  entry: hours_spec / opening_hours / price_range_raw /
  accepts_reservations / telephone + retrieved_at provenance)
- **Cadence**: monthly (manual or chained after the `osm-food` leg;
  idempotent, 30-day recheck window, per-prefecture checkpoint)
- **Channel**: WD-FOUNDATION
- **Coverage**: venues with an official_url (~9% of the food layer).
  Measured yield 2026-08-15: ~2% of pages carry venue-type JSON-LD (Japanese
  small-business sites rarely embed schema.org) — kept because it is
  deterministic, zero-cost, and the fetch+writeback skeleton is the base
  for a later extraction pass. Pages without JSON-LD record an honest
  `jsonld: false`, never guessed values.
- **Status**: `active`

#### #42 — Ryokan-gyo permit-registry discovery (CKAN cross-catalog survey)
- **Authority**: the 157 Hotel Business Act (旅館業法) permit authorities —
  47 prefectures + 87 public-health-center cities + 23 Tokyo special wards
  (authority list: `scrapers/sources/ryokan_authority_list.ts`; city
  designations verified against 地域保健法施行令 §1, 2026-08-16)
- **URL**: CKAN `package_search` across data.bodik.jp,
  catalog.data.metro.tokyo.lg.jp, data.e-gov.go.jp (phrase queries;
  swept-catalog list versioned in the fetcher)
- **License**: catalog metadata only at this stage (titles / orgs / formats /
  landing pages); per-dataset licenses recorded in the matrix for the
  ingestion pass to honor
- **Fetcher**: `scrapers/sources/discover_ryokan_registries.ts`
- **Output**: `data/_state/ryokan_registry/catalog_matrix.json` — per-authority
  coverage matrix with format tiers (A = CSV/XLSX/JSON, B = HTML,
  C/D = PDF, E = absent from swept catalogs → direct-survey worklist)
- **Cadence**: quarterly re-sweep (catalog drift is slow), or on demand when
  a new regional catalog endpoint is added
- **Channel**: WD-FOUNDATION (manual) — survey sidecar feeding the hotel
  ledger's public-verification layer; not part of MUNI/R3 rotation
- **Coverage**: first sweep 2026-08-16 — 33/157 authorities publish a
  permit-facility list in a swept catalog (31 tier A, 1 tier B, 1 unknown);
  124 tier E pending direct survey. E means "absent from swept catalogs",
  never "publishes nothing".
- **Status**: `active`

#### #43 — MHLW ryokan-gyo baseline (衛生行政報告例)
- **Authority**: Ministry of Health, Labour and Welfare (survey 00450027)
- **URL**: e-Stat file download, 生活衛生 第8表 (fiscal-year-end facility
  counts; statInfId pinned in the fetcher, currently 令和6年度 = FY2024)
- **License**: 政府標準利用規約（第2.0版） / compatible with CC BY 4.0
- **Fetcher**: `scrapers/sources/fetch_mhlw_ryokan_baseline.ts`
- **Output**: `data/_state/ryokan_registry/mhlw_baseline.json` — national +
  47 prefectures (full totals) + 20 designated / 62 core cities (再掲),
  counts for 旅館・ホテル営業 (facilities/rooms), 簡易宿所, 下宿
- **Cadence**: yearly (each autumn when the next fiscal year publishes —
  update statInfId + fiscal-year label together; the fetcher hard-fails if
  the downloaded vintage doesn't match)
- **Channel**: WD-FOUNDATION (manual) — the ground-truth denominator for
  ryokan ledger coverage, consumed by `quality:ryokan_coverage`
- **Coverage**: 令和6年度 (as of 2025-03-31): 52,946 旅館・ホテル +
  44,901 簡易宿所 + 491 下宿 = 98,338 facilities nationally. Prefecture
  sums are validated against the national row at parse time.
- **Status**: `active`

#### #44 — Ryokan-gyo permit facilities (tier-A municipal ledgers)
- **Authority**: each permit authority's own published ledger (datasets
  discovered by #42; per-source license recorded in every output file)
- **URL**: per-authority CKAN resources (CSV/XLSX), resolved fresh via
  `package_show` at fetch time
- **License**: per-dataset (CC BY 4.0 / 政府標準利用規約 variants) —
  recorded per authority in the output provenance
- **Fetcher**: `scrapers/sources/fetch_ryokan_facilities.ts`
- **Output**: `data/hotels/registry/<authority_key>.json` (bulk, gitignored,
  HF-synced later) + `data/_state/ryokan_registry/ingest_report.json`
  (committed summary). Normalized fields: facility name, address, permit
  category (旅館・ホテル / 簡易宿所 / 下宿), permit number, permit date,
  phone, rooms, capacity, lat/lng where published.
  **PII rule (hard)**: operator/applicant identity columns (営業者・申請者・
  代表者・法人名・肩書 etc.) are dropped at ingest and never enter the repo
  or the published dataset. Mixed-trade all-permit ledgers are filtered to
  lodging permit rows; rows carrying food/barber/cleaning permit types are
  dropped and counted.
- **Cadence**: monthly (rosters update monthly at most; delta-only
  authorities are queued for review, not accumulated)
- **Channel**: WD-FOUNDATION (manual) — feeds the hotel ledger's
  public-verification layer
- **Coverage**: first ingest 2026-08-16 — 30/33 tier-A authorities parsed,
  13,599 facilities (8,104 with permit numbers, 1,498 with coordinates);
  13.8% of the #43 national baseline, 59.9% of the Tokyo prefecture total.
  Where a roster exists, per-authority counts track the baseline at
  93–112% (post-baseline permits and closure lag explain the spread;
  福岡市 at 162% is flagged for verification).
- **Status**: `active`

#### #45 — Campground official-page text (operator sites)
- **Authority**: each campground's own official site (URL from the OSM
  `website` tag on the `tourism=camp_site` / `caravan_site` entity, #24/#28
  lodging layer)
- **URL**: per-campground official page (robots-checked per URL; homepage plus
  up to 7 pages that carry prices, facilities, access, rules and season)
- **License**: text published by the subject itself, kept as a dated snapshot
  with its source URL and retrieval time on every page. Rights remain with the
  operator — the snapshot is redistributed as cached public content under the
  removal commitment in `DATA_POLICY.md` (48 hours), not as part of the
  dataset's own CC BY grant. Booking-portal listings are never fetched.
- **Fetcher**: `scrapers/sources/scrape_campground_sites.ts`
- **Output**: `data/campgrounds/official_pages.jsonl` (one line per campground:
  homepage, pages[{url, title, content_sha256, chars, charset, text,
  fetched_at}], pages_attempted / pages_failed, crawled_at)
- **Cadence**: monthly (`campground-refresh.yml`, 8th 05:00 JST; 30-day
  recheck window enforced in-job, oldest-first, soft deadline, resumable)
- **Channel**: LODGING
- **Coverage**: 2,178 campgrounds and glamping sites in the lodging layer,
  370 with a website on record (17.0%) — up from 285 of 2,075 once #47 brought
  in the commercial segment, which is the segment that keeps a site. 241 have
  had their own site read. The gate is the status pass
  (`scrapers/quality/campground_site_status.ts`,
  `npm run quality:campground_status`), which reads each URL once per 30 days
  and labels it active / closed_suspected / url_dead / ota_listing /
  no_official_site; only `active` pages are crawled, so dead domains and
  portal listings cost nothing. 55 of the 370 sit on a municipality's own
  domain, where the municipal crawl also visits: the crawl doubles its
  per-domain interval on those hosts so the combined rate stays inside the
  published 5-second floor.
- **Why text and not facts**: a campground's season, pitch prices and rules are
  written as prose on one page, with no structured markup to read (contrast
  #41, where JSON-LD exists and only facts are kept). The text is stored
  verbatim and interpreted by consumers; `content_sha256` per page lets a
  consumer re-format only what changed.
- **Status**: `active`

#### #46 — Campground place context (coordinates → municipality, station, park, surroundings)
- **Authority**: 国土地理院 (Geospatial Information Authority of Japan) for the
  municipality a coordinate falls in; the dataset's own station (#30-series
  Wikidata railway stations), national-park and Wikidata-attraction layers for
  everything else; OpenStreetMap for the facility tags.
- **URL**: https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress
  (one request per distinct coordinate, 1.2 s apart, cached permanently —
  coordinates do not move)
- **License**: 国土地理院 public service; attribution recorded in every record
  (`municipality.source` + `source_url`). OSM tags remain ODbL, attributed in
  the block that carries them.
- **Fetcher**: `scrapers/sources/enrich_campground_places.ts`
- **Output**: `data/campgrounds/place_context.jsonl` (per campground:
  municipality + locality, nearest_station, nearest_park with the park's own
  area, nearby_attractions within 15 km, osm_facts) and
  `data/_state/campground_geocode_cache.json` (coordinate → municipality)
- **Cadence**: monthly (`campground-refresh.yml`, chained after the crawl;
  incremental — only coordinates not already in the cache are geocoded)
- **Channel**: LODGING
- **Coverage**: this exists because 1,790 of 2,075 campgrounds have no website,
  while every one has a coordinate. Measured after the 2026-10-11 audit:
  municipality for 2,069, nearest station within 30 km for 1,968, nearest park
  within 20 km for 552, attractions within 15 km for 2,012, OSM facility tags
  for 505 — **at least one fact for every row**.
- **Why derived and not scraped**: the operator has no page to read. Distances
  are straight lines and a park's distance is to its recorded point, never a
  claim of containment; OSM tags are published as tagged, not normalised.
- **Status**: `active`

#### #47 — Compiled campground list (name, address, phone, operator URL)
- **Authority**: each campground operator, for the facts the list carries —
  that the facility exists, where it is, and where its own site is.
- **URL**: none to fetch. The list is compiled and deduplicated outside this
  repository and arrives as one file, `data/_state/campground_list.json`.
  Coordinates for entries that arrive without one come from 国土地理院 address
  search (https://msearch.gsi.go.jp/address-search/AddressSearch).
- **License**: facts about a place — a name, an address, a phone number and the
  operator's own URL. Nothing a guest would read is held here: the operator's
  page is crawled from the operator's own server by #45, under the ordinary
  politeness rules. This is the line that keeps the dataset inside
  `DATA_POLICY.md` — the list may say a campground exists, it is not a source
  of what the campground is like.
- **Fetcher**: `scrapers/sources/import_campground_list.ts`
- **Output**: `data/hotels/raw/campground_list.json` (a third matcher input
  beside wikidata.json and osm.json) and
  `data/_state/campground_list_geocode.json` (address → coordinate cache)
- **Cadence**: monthly (`campground-refresh.yml`, before the status pass, so a
  newly listed operator URL is read the same month; the geocode cache makes a
  re-run cheap). The import is idempotent — an entry keeps its list id, so a
  re-import updates rather than duplicates.
- **Channel**: LODGING
- **Coverage**: this exists because the OSM-derived layer misses the commercial
  side of the sector. The list holds **1,345 campgrounds**, of which 101 carry
  an address and are therefore placeable; of those, **6 merged** into rows
  already held (operator domain 4, name in prefecture 2), **9 went to the
  review queue** as possible duplicates under another name, and **95 were
  new** — 戸隠キャンプ場, くるみの森キャンプ場, ペンギン村オートキャンプ場 among
  them. 84 carry the operator's own URL, which is why so few campgrounds had a
  readable official page: the segment that keeps a website was the segment
  missing from the ledger. Measured effect on what can be crawled: campgrounds
  whose own site has been read went **176 → 241**, over 1,429 pages on 234
  distinct operator hosts. (The status pass reports a higher `active` count,
  but that cache is cumulative and still holds ids the 2026-10-11 audit
  removed, so the corpus size is the figure to quote.)
- **The 1,244 entries with no address**: they are on the list because they
  exist, and they are deliberately **not** imported. The lodging tools filter
  on prefecture, so a row with neither a coordinate nor a prefecture would be
  invisible to every caller while carrying nothing — the opposite of the point.
  They wait for an address; filling that in is the next piece of work on this
  layer.
- **Why the matcher and not a sidecar**: a campground we already hold must
  merge and contribute only its URL, not append a second row. Identity is
  decided at import (`scrapers/lib/campground_identity.ts`), which is the only
  place that has the prefecture, and handed to the matcher as an explicit
  `matches_held` reference to an OSM or Wikidata id. The matcher honours it
  rather than re-deriving identity from a distance and a name: an address
  geocodes to the block, commonly hundreds of metres and sometimes kilometres
  from the facility node, so geometry pairs nothing. Entries that merely
  resemble a row we hold go to `data/hotels/review/` for a person — one of the
  nine candidates is a hotel that shares a name with a campground, which an
  automatic merge would have collapsed into one row.
- **Status**: `active`

#### #34 — Wikipedia ja summaries (description_ja upgrade)
- **Authority**: Wikipedia (Wikimedia Foundation)
- **URL**: https://ja.wikipedia.org/w/api.php (action=query&prop=extracts&exintro=1&exsentences=2&explaintext=1)
- **License**: CC BY-SA 4.0 (with attribution requirement on downstream consumers)
- **Fetcher**: `scrapers/sources/fetch_wikipedia_ja_summaries.ts`
- **Output**: `data/_state/wikipedia_ja_summaries.json` (sidecar; per-cache HTML at `data/_state/wikipedia_ja_summaries_cache/`)
- **Cadence**: monthly+ (re-run after master expansion or after #33 adds new ja sitelinks)
- **Channel**: WD-FOUNDATION (manual) — produces sidecar consumed by master inject; not part of MUNI/R3 rotation.
- **Coverage**: every master attraction whose `wikipedia_titles.ja` exists. Wikipedia's intro extract (1–2 sentences, ~50–200 chars) is significantly richer than the Wikidata short description Stage 1 backfill (#33) captured. Empirically upgrades 2,800+ entries from a 10–25 char stub to a usable description.
- **Status**: `active`
- **Inject (downstream)**: `scripts/inject_wikipedia_ja_summaries.py` overwrites `description_ja` only when the new extract strictly improves on the existing value (length × content heuristics).

#### #35 — Wikipedia en summaries (description_en upgrade)
- **Authority**: Wikipedia (Wikimedia Foundation)
- **URL**: https://en.wikipedia.org/w/api.php (action=query&prop=extracts&exintro=1&exsentences=2&explaintext=1)
- **License**: CC BY-SA 4.0
- **Fetcher**: `scrapers/sources/fetch_wikipedia_en_summaries.ts`
- **Output**: `data/_state/wikipedia_en_summaries.json` (sidecar; per-cache HTML at `data/_state/wikipedia_en_summaries_cache/`)
- **Cadence**: monthly+
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: every master attraction whose `wikipedia_titles.en` exists (collected by #36 enwiki sitelinks). Combined with #36 the path now lifts roughly 35,000 entries from "no English description" to a usable English intro for retrieval embedding.
- **Status**: `active`
- **Inject (downstream)**: `scripts/inject_wikipedia_en_summaries.py` populates `description_en` where the existing field is null or shorter than the extract.

#### #36 — Wikidata enwiki sitelinks (whole-master)
- **Authority**: Wikidata
- **URL**: https://www.wikidata.org/w/api.php (action=wbgetentities&props=sitelinks&sitefilter=enwiki)
- **License**: CC0
- **Fetcher**: `scrapers/sources/fetch_enwiki_sitelinks.ts`
- **Output**: `data/_state/enwiki_sitelinks.json` (sidecar; consumed downstream by #35)
- **Cadence**: monthly+ (re-run alongside or just before #35)
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: every master QID. Distinct from the #33 Stage 1 backfill (which only covered entries lacking `description_en`) — this fetcher pulls enwiki titles for the FULL master so that entries already carrying a Wikidata short description can also gain a richer Wikipedia intro via #35. The scraping is rate-limited to the standard wbgetentities batch budget; partial output is checkpointed under `data/_state/wikidata_attractions.partial/` so reruns can resume.
- **Status**: `active`
- **Inject (downstream)**: merged into master `wikipedia_titles.en` via the same inject pass that #33 already runs for the en/ja sitelinks captured by the Stage 1 backfill (idempotent).

#### #33 — Wikidata description backfill (description_ja + sitelinks)
- **Authority**: Wikidata
- **URL**: https://www.wikidata.org/w/api.php (action=wbgetentities)
- **License**: CC0
- **Fetcher**: `scrapers/sources/fetch_wikidata_descriptions.ts`
- **Output**: `data/_state/wikidata_descriptions.json` (sidecar; consumed by `scripts/inject_wikidata_descriptions.py`)
- **Cadence**: monthly+ (re-run after master expansion to backfill new entries)
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: targets master attractions lacking `description_en`
  (~38,000 entries). For each QID, retrieves the Wikidata short
  description (en + ja) and the enwiki / jawiki sitelink titles via
  batch wbgetentities (50 QIDs / call). Empirically Wikidata has
  description_ja for ~85% of these (the niche-Japanese-tourism set is
  well-described in Japanese on Wikidata; description_en is sparse).
  Sitelinks enable a future Wikipedia REST summary fetch / e5
  embedding rebuild without re-querying Wikidata.
- **Status**: `active`
- **Inject (downstream)**: `scripts/inject_wikidata_descriptions.py`
  populates `description_ja`, fills any missing `description_en`, and
  records `wikipedia_titles: { en, ja }` on master + per-prefecture
  files. Non-destructive: existing values win.

#### #32 — Wikidata railway / train stations (Japan, with coords)
- **Authority**: Wikidata
- **URL**: https://query.wikidata.org/sparql
- **License**: CC0
- **Fetcher**: `scrapers/sources/fetch_railway_stations.ts`
- **Output**: `data/_state/railway_stations.json` (sidecar; consumed by `scripts/inject_nearest_transit.py`)
- **Cadence**: monthly+
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: 11,778 station entities (Q55488 / subclasses) with coords
  in 47 prefectures + 2,373 stations lacking explicit P131 admin (border /
  multi-jurisdiction stations).
- **Status**: `active`
- **Inject (downstream)**: `scripts/inject_nearest_transit.py` annotates
  every attraction with coordinates with a `nearest_transit` field
  (station QID + name (ja/en) + coords + distance_m + walk_minutes
  (= round(distance_m / 80)) + operator). 5 km cap; same-prefecture +
  bordering-prefectures candidate set for O(N×k) lookup. Result:
  41,087 / 74,008 attractions annotated (56%).

#### #31 — Wikidata Japan national-park anchor
- **Authority**: Wikidata (designations originate from 環境省 / Ministry of the Environment)
- **URL**: https://query.wikidata.org/sparql
- **License**: CC0
- **Fetcher**: `scrapers/sources/fetch_national_parks.ts`
- **Output**: `data/_state/national_parks.json` (sidecar; folded into master via `scripts/inject_national_parks.py`)
- **Cadence**: monthly+ (designations rare — annual+ is sufficient)
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: 94 unique items — 35 国立公園 (Q1071482) + 59 国定公園 (Q11832860)
  in 41 prefectures. The 35 NP count matches the official 環境省 list exactly;
  the 59 QNP count is one above the standard "58" figure due to reorganisation
  history captured by Wikidata. 3 items skipped (no P131 admin code — typically
  multi-prefecture-spanning parks; future enhancement: derive prefecture from
  P706 / P276 / coordinate buckets).
- **Status**: `active`

#### #30 — Wikidata shukubo (temple-lodging) anchor
- **Authority**: Wikidata
- **URL**: https://query.wikidata.org/sparql
- **License**: CC0
- **Fetcher**: `scrapers/sources/fetch_temple_lodgings.ts`
- **Output**: `data/_state/temple_lodgings.json` (sidecar; folded into master via `scripts/inject_temple_lodgings.py`)
- **Cadence**: monthly+
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: 29 unique items typed Q11455614 (shukubō) or its subclasses
  in Japan. Distribution: 13 高野町 (Wakayama) / 5 富士吉田市 (Yamanashi 御師
  住宅) / 4 平群町・吉野町 (Nara) / 1 each in Yamagata 鶴岡市 / Tokyo 青梅市 /
  Nagano / Mie / Gifu / Fukuoka / Nagasaki. **Kyoto coverage 0** —
  Wikidata has no entities for 知恩院和順会館 / 智積院会館 / 御室会館 / 各宗派
  塔頭 facilities; closing this gap requires per-sect official-directory
  scrapers (planned as separate sources).
- **Status**: `active`

#### #17 — Wikidata hotels
- **Authority**: Wikidata
- **URL**: https://query.wikidata.org/sparql
- **License**: CC0
- **Fetcher**: `scrapers/sources/fetch_wikidata_hotels.ts`
- **Output**: `data/hotels/raw/wikidata.json`
- **Cadence**: monthly+
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: ~20,000 lodging entities, hotel / ryokan / capsule hotel /
  boutique hotel / hostel / campsite (incl. global noise — filtered downstream)
- **Status**: `active`

#### #18 — OpenStreetMap hotels (Overpass API)
- **Authority**: OpenStreetMap contributors
- **URL**: https://overpass-api.de/api/interpreter
- **License**: ODbL
- **Fetcher**: `scrapers/sources/fetch_osm_hotels.ts`
- **Output**: `data/hotels/raw/osm.json`
- **Cadence**: monthly+
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: ~45,000 lodging tags in the Japan bbox (2026-08: hotel /
  hostel / guest_house / motel / apartment + the seasonal-lodging layer
  chalet / alpine_hut / wilderness_hut — ski cottages and mountain huts
  that operate part of the year; `seasonal` and `opening_hours` raw tags
  are carried through to the master) plus the camping layer (camp_site /
  caravan_site, added 2026-09) — staffed campgrounds and auto-camp sites,
  which outside the cities are often the only lodging for miles. Bbox
  catches Korean/Taiwanese points — dropped downstream by the 30km
  nearest-centroid rule in #19.
- **Status**: `active`

#### #19 — Hotel master merge (#17 + #18 + corrections)
- **Authority**: composite
- **Fetcher**: `scrapers/matcher/match_hotels.ts`
- **Output**: `data/hotels/master.json`
- **Cadence**: triggered after #17/#18 update
- **Channel**: WD-FOUNDATION (chain)
- **Status**: `active`

### Wikipedia (multilingual labels)

#### #20 — Wikipedia 17-language attraction names
- **Authority**: Wikipedia (Wikimedia Foundation)
- **URL**: https://www.wikidata.org/w/api.php (sitelinks)
- **License**: CC BY-SA 4.0
- **Fetcher**: `scrapers/glossary/fetch_wikipedia_multilingual.ts`
- **Output**: `data/glossary/...`
- **Cadence**: monthly+
- **Channel**: GLOSSARY (manual)
- **Coverage**: 41,404 attractions × ja/en/zh/ko + others
- **Status**: `active`

#### #21 — Wikipedia ja/en pairs (canonical glossary seed)
- **Authority**: Wikipedia + 観光庁 公式対訳
- **URL**: Wikipedia API + 観光庁 docs
- **License**: CC BY-SA 4.0 / 公式
- **Fetcher**: `scrapers/glossary/fetch_wikipedia_pairs.ts`
- **Output**: `data/glossary/seed_canonical.json`
- **Cadence**: rare (seed, manually curated)
- **Channel**: GLOSSARY (manual)
- **Status**: `active`

#### #22 — 観光庁 多言語対訳ガイドライン
- **Authority**: 観光庁
- **URL**: https://www.mlit.go.jp/kankocho/news08_000305.html (PDF)
- **License**: 公式 (政府標準利用規約)
- **Fetcher**: manual import
- **Output**: `data/glossary/mlit_canonical.json`
- **Cadence**: rare (when 観光庁 updates the dictionary)
- **Channel**: GLOSSARY (manual)
- **Coverage**: 400+ canonical translation pairs
- **Status**: `active` (manually curated)

### OSM POI tag enrichment (constraint-encodable fields source)

#### #24 — OpenStreetMap attraction tags (joined via `wikidata=Q*` tag)
- **Authority**: OpenStreetMap contributors
- **URL**: https://overpass-api.de/api/interpreter
- **License**: ODbL
- **Fetcher**: `scrapers/sources/fetch_osm_attraction_tags.ts`
- **Output**: `data/_state/osm_attraction_tags.json`
- **Cadence**: monthly+
- **Channel**: WD-FOUNDATION
- **Coverage**: every Japanese OSM element with `wikidata=Q*` tag joined to
  attractions corpus. Fields: `opening_hours`, `wheelchair`,
  `tactile_paving`, `phone`, `website`, `cuisine`, `fee`, `fee:adult`,
  `internet_access`, `raw_tags`. **Source for Phase A
  constraint-encodable structured fields** (research_0504 memo).
- **Status**: `active` (existing implementation, used by iter58 onward)

### Industry-association registries (SCAFFOLDED)

#### #26 — 日本秘湯を守る会 公式会員旅館リスト
- **Authority**: 日本秘湯を守る会 (industry association, founded 1975)
- **URL**: https://www.hitou.or.jp/
- **License**: 公式団体の公開情報 (削除依頼即対応)
- **Fetcher**: `scrapers/sources/fetch_hito_yu_kai.ts`
- **Output**: `data/r3/hito_yu_kai.json` (planned)
- **Cadence (planned)**: monthly
- **Channel (planned)**: extend WD-FOUNDATION (chain into hotel master #19)
- **Coverage**: target ~185 member ryokans (e.g. 乳頭温泉 鶴の湯 / 玉川温泉
  等の 公式 hisoyu inn)
- **Status**: `scaffolded`

#### #27 — 高野山宿坊組合 公式宿坊リスト
- **Authority**: 高野山宿坊協会 (official Koyasan shukubo association)
- **URL**: https://koyasan-shukubo.net/provider/detail?providerId=<n> (the
  association's own booking site; temple facts only, no plans, prices or
  reviews). The older site www.shukubo.net redirects every page to a
  maintenance notice that points here.
- **License**: 公式団体の公開情報
- **Fetcher**: `scrapers/sources/fetch_koyasan_shukubo.ts`
- **Output**: `data/r3/koyasan_shukubo.json` (planned)
- **Cadence (planned)**: monthly
- **Channel (planned)**: extend WD-FOUNDATION (chain into hotel master #19)
- **Coverage**: target all Koyasan member shukubo (恵光院 / 福智院 / 西禅院
  / 赤松院 / 等)
- **Status**: `scaffolded`

### Wikipedia categories (SCAFFOLDED)

#### #28 — Japanese Wikipedia categories for travel concepts
- **Authority**: Wikipedia (Wikimedia Foundation)
- **URL**: https://ja.wikipedia.org/w/api.php (categorymembers + summary)
- **License**: CC BY-SA 4.0
- **Fetcher**: `scrapers/sources/fetch_wikipedia_categories.ts`
- **Output**: `data/_state/wikipedia_categories.json` (planned)
- **Cadence (planned)**: monthly+
- **Channel (planned)**: planned new `WIKIPEDIA-ABSTRACT` channel (or
  GLOSSARY extension)
- **Coverage**: target travel-related concepts that lack heritage_designation
  tagging (e.g. 花火大会 / 雪まつり / 横丁 / 鶴の生息地 / 擬洋風建築 etc.).
  Used to derive `kinds` tags for entities whose Wikidata P31 chain doesn't
  reach those semantics.
- **Status**: `scaffolded`

### Wikipedia list articles

#### #29 — Japanese Wikipedia list articles for canonical enumerations
- **Authority**: Wikipedia (Wikimedia Foundation)
- **URL**: https://ja.wikipedia.org/w/api.php (action=parse on list articles)
- **License**: CC BY-SA 4.0
- **Fetcher**: `scrapers/sources/fetch_wikipedia_lists.ts`
- **Output**: `data/r3/wikipedia_lists.json`
- **Inject**: `scripts/inject_wikipedia_lists.py` folds non-festival lists
  into master via `wikipedia_kind_tags[]`; festival-class kinds (hanabi /
  yuki_matsuri / matsuri / matsuri_top / fire_festival / bon_odori) are
  consumed directly by `get_festivals` and intentionally skipped here.
- **Cadence**: monthly+
- **Channel**: WD-FOUNDATION (manual) — was previously planned for
  `WIKIPEDIA-ABSTRACT` channel (#P1); folded under WD-FOUNDATION since
  the inject ultimately writes into the Wikidata-anchored master.
- **Coverage**: 28 list articles → 4,906 page-link members; 4,206 are
  QID-linked + non-noise. After festival-class skip + inject:
  master +1,969 new / 823 enriched across 23 non-festival lists,
  including 日本100名城 (404) / 続100名城 (367) / 日本さくら名所100選 (267) /
  森林浴の森100選 (261) / 日本の渚百選 (261) / 日本の音風景100選 (292) /
  日本の道100選 (250) / 日本の棚田百選 (191) / 日本三景 (159) /
  重要伝統的建造物群保存地区 (438) / 重要文化的景観 (322) / 美しい日本の歩きたくなるみち500選 (713) etc.
  Festival-class lists (#hanabi/#yuki_matsuri/etc) remain consumed
  directly by get_festivals, not injected to master.
- **Status**: `active`

### 文化庁 国指定文化財等データベース

#### #25 — 文化庁 国指定文化財等データベース (Bunka kunishitei)
- **Authority**: 文化庁 (Agency for Cultural Affairs)
- **URL**: https://kunishitei.bunka.go.jp/bsys/index
- **License**: 公式機関の公開情報 (一部「無断転載禁止」明示あり、削除依頼即対応)
- **Fetcher**: `scrapers/sources/fetch_bunka_kunishitei.py`
- **Output**: `data/r3/bunka_kunishitei.json` + per-type checkpoints under `data/_state/bunka_kunishitei.partial/<register_sub_id>.json`
- **Cadence**: monthly+ (manual; future: extend R3 rotation when wiring is added to `scrapers/r3_refresh.ts`)
- **Channel**: WD-FOUNDATION (manual) — promoted to R3 when registered with the rotation scheduler
- **Coverage**: 国宝 / 重要文化財 (建造物 + 美術工芸品) / 登録有形文化財 / 重要無形文化財 / 重要無形民俗文化財 / 重要有形民俗文化財 / 史跡名勝天然記念物 / 重要文化的景観 / 重要伝統的建造物群保存地区 / 登録美術品 / 登録記念物 / 選定保存技術 / 世界遺産 — 20 designation types in total. Per-record fields: `entry_id` / `register_sub_id` / `name_ja` / `kind_jp` / `classification_jp` / `era_jp` / `prefecture_jp` / `lat` / `lng` (when present) / `source_url`. Coordinates are extracted inline from the result page's `mapChange()` JS handlers and require no per-record drill-down.
- **Ids**: `scripts/inject_bunka_kunishitei.py` adds a property the master lacks as `BUNKA-<register_sub_id>-<entry_id>`, since entry numbers repeat across designation types. Older rows keep `BUNKA-<entry_id>` unless that id named more than one property; `scrapers/merge_wikidata.ts` gives those the two-part id and keeps the old one in `legacy_qid` (`src/lib/bunka_ids.ts`, DATA_POLICY.md "Id corrections").
- **Status**: `active`
- **Implementation note**: the kunishitei DB form requires a `_csrfToken` (extracted from `/bsys/index`) and a session cookie. POST to `/bsys/searchlist` with `register_sub_id` (designation type) + `pageNumber` (the form's pagination control; the `page_no` field is unused). 5 s per-domain interval per `DATA_POLICY.md`. The script is resumable via `--resume`; per-type partial checkpoints survive process restarts.

#### #38 — Wikidata canonical landmark gap-fill (name → QID resolver)
- **Authority**: Wikidata (CC0)
- **URL**: https://www.wikidata.org/w/api.php (wbsearchentities + wbgetentities)
- **License**: CC0
- **Fetcher**: `scrapers/sources/fetch_landmark_by_name.ts`
- **Output**: `data/_state/landmark_by_name.json` (intermediate, fed into `scripts/inject_landmark_by_name.py` which writes back to `data/_state/wikidata_attractions.json` and the per-prefecture files)
- **Cadence**: monthly+ (manual; canonical landmark list grows slowly)
- **Channel**: WD-FOUNDATION
- **Coverage**: a curated list of high-traffic Japanese landmarks (JNTO top-100, MICHELIN Green Guide canon, common itinerary anchors) that the v2 SPARQL fetcher missed because its P31 type set didn't reach them — the resolver searches Wikidata by name in ja/en, fetches up to 5 candidate entities, and picks the first whose P17=Q17 (Japan) and P625 coordinates fall inside the JP bbox. Per-name JSON checkpoint in `data/_state/landmark_by_name.partial/` so a Ctrl-C / timeout retains progress (`RESUME=1`). Custom name list: pass `LANDMARK_NAMES=<file>`. The default list resolved 172 / 177 names on its first run; injection enriches 149 existing master records with descriptions / sitelinks and inserts 23 new canonical entities.
- **Status**: `active`

#### #37 — Kyoto sect-affiliated shukubo (per-temple operator pages)
- **Authority**: 各宗派 公式 (per-temple operator pages — 浄土宗, 天台宗, 黄檗宗, 真言宗御室派, 真言宗智山派, 浄土真宗本願寺派, 真宗大谷派, 臨済宗妙心寺派, 臨済宗大徳寺派)
- **URL**: per-facility (e.g. https://www.wajun-kaikan.jp/, https://syukubo.jp/)
- **License**: 公式機関の公開情報 (operator-published facility pages)
- **Fetcher**: `scrapers/sources/fetch_kyoto_sect_shukubo.py`
- **Output**: `data/r3/kyoto_sect_shukubo.json`
- **Cadence**: monthly+ (manual)
- **Channel**: WD-FOUNDATION (manual)
- **Coverage**: closes the Kyoto-area shukubo gap that #30 (Wikidata shukubo anchor) cannot fill — the per-sect facilities like 和順会館 / 御室会館 / 智積院会館 / 同朋会館 are not indexed in Wikidata. Each record carries the head temple's identity, sect affiliation, facility name, and the operator-published page metadata (title / description / phone / address) when the canonical URL fetches successfully. Entries with `fetch_status="pending_url_confirm"` carry the operator identity for the data layer even when the canonical URL has not yet been confirmed; they are filled in on a future revision.
- **Status**: `active` (currently 3 facilities fetched + 6 pending URL confirmation)

### Regional alliance official sites (自治体連合)

#### #39 — 西のゴールデンルート (Golden Route to West Japan) 公式英語サイト
- **Authority**: 西日本・九州ゴールデンルートアライアンス (2023-09 設立、300+ 自治体・団体; 事務局: 福岡市観光マーケティング課)
- **URL**: https://japan-west-goldenroute.com/ (公式英語版。日本語ポータル https://west-goldenroute.jp/ は福岡市運営で、ヘッダーから本サイトへ公式リンク)
- **License**: 公式機関の公開情報 (robots.txt が GPTBot / ClaudeBot / CCBot 等 AI クローラーを明示 `Allow: /`; 削除依頼即対応)
- **Fetcher**: `scrapers/sources/fetch_west_goldenroute.ts`
- **Output**: `data/r3/west_goldenroute.json`
- **Cadence**: monthly (1st, wd-foundation leg `west-goldenroute`)
- **Channel**: WD-FOUNDATION
- **Coverage**: 4 sitemap-driven page sets — member-destination guides
  (~19 cities/prefectures with fixed slug → 都道府県コード table), model
  itineraries (~11 courses), special features (~15 articles), per-spot
  browse-content pages (~300, category / season / destination tags).
  English-native content; `name_ja` is populated for member destinations
  from the alliance's fixed destination list. Records carry
  `record_type` (destination / itinerary / feature / content),
  `official_links` (per-city official tourist-guide URLs), and
  `prefecture_codes` derived from the member-destination table.
- **Status**: `active`
- **Consumers**: `search_area` (searchR3Registries — canonical-answer boost
  when the query mentions the golden route), embedding index
  (`harvestR3` in `scrapers/embed/build_embeddings.ts`).

### Official-page facts (each venue's own site)

#### #49 — Opening hours, closed days and prices read from each entity's official page
- **Authority**: each entity's own official site, from the URL its record
  already holds (attractions: Wikidata P856 `official_url`; lodging: the OSM
  / Wikidata `website`; food venues: the OSM `website`). Review sites,
  booking portals, social networks and map services are never read, even
  when a record's website tag points there; a URL shared by three or more
  entities is a brand site and is skipped.
- **URL**: per-entity official page (robots-checked per URL), plus at most
  two same-host info pages (店舗情報 / ご利用案内 / アクセス / 料金) when the
  first page states no facts.
- **License**: facts published by the subject itself, stored as values with
  the verbatim page fragment they were read from and the retrieval time.
  Rights remain with the operator; the fragments are short quotations kept
  as evidence under the removal commitment in `DATA_POLICY.md`.
- **Fetcher**: `scrapers/sources/fetch_official_page_facts.ts` (readers in
  `scrapers/lib/ja_hours_rules.ts` and `scrapers/lib/official_page_facts.ts`;
  optional local-model pass `scrapers/llm_local/extract_facts_mlx.py` folded
  in by `scrapers/merge_llm_facts.ts`)
- **Output**: `data/facts/official_page_facts.jsonl` (one line per entity:
  id, layer, url, pages_read, fetched_at, method, opening_hours in OSM
  syntax, closed_days, open_every_day, hours_partial, hours_ambiguous,
  hours_evidence, price {adult_jpy, child_jpy, free, from_jpy},
  price_evidence, lodging {checkin, checkout}, closure_notice, needs_llm)
- **Cadence (steady)**: monthly (operator machine for now; 30-day recheck
  window enforced in-job, resumable, `DEADLINE_MINUTES` soft stop)
- **Channel**: FACTS
- **How a value is read**: three readers in order of trust, and the first
  that answers wins. (1) Schema.org JSON-LD the operator embedded
  (`openingHoursSpecification`, `openingHours`, `priceRange`), read as data.
  (2) Deterministic Japanese text rules: a time range next to an hours label
  (営業時間 / 開館時間 / 拝観時間 …) with the day words written in the same
  fragment, closed days next to 定休日 / 休館日, admission next to 入館料 /
  拝観料 / 料金 (大人 / 小人), check-in and check-out on lodging pages. Every
  value carries the verbatim fragment. A page whose hours blocks disagree
  (a chain's top page listing several stores) is `hours_ambiguous` and
  yields no hours. Hours labels that belong to a phone desk, parking, a
  bath or a shuttle are not read. (3) A local instruction model (MLX, on the
  operator's machine, no page text leaves it) over the pages the first two
  readers could not parse; it only locates the sentence, the same rules
  structure it, and every time and amount it returns is checked against
  the page text before it is kept.
- **What is never done**: no price is read from a restaurant page (menu
  items are not an admission), no hours are read from a hotel page (its
  labels belong to the restaurant or the bath), no value is inferred from
  a typical schedule. Missing stays null.
- **Consumers**: none yet (data-only); the server's `opening_hours_structured`
  parser accepts the OSM syntax as is.
- **Status**: `active`

### Natural hazards (気象庁)

#### #48 — 気象庁 噴火警報・予報 / 噴火警戒レベル (JMA volcanic alert levels)
- **Authority**: 気象庁 (Japan Meteorological Agency)
- **URL**: https://www.data.jma.go.jp/developer/xml/feed/eqvol.xml + `eqvol_l.xml`
  (JMA XML Atom feed, primary) / https://www.jma.go.jp/bosai/volcano/const/volcano_list.json
  + `https://www.jma.go.jp/bosai/volcano/data/{warning,info}/<code>.json` (JMA bosai JSON, secondary)
- **License**: 公共データ利用規約 (第1.0版) per the 気象庁ホームページ terms
  (https://www.jma.go.jp/jma/kishou/info/coment.html). Attribution
  「出典：気象庁ホームページ」 plus a note that the data was restructured, both
  carried in the output's `source` block. Neither host serves a robots.txt
  (both return 404).
- **Fetcher**: `scrapers/sources/fetch_jma_volcano.ts` (decisions in `scrapers/lib/jma_volcano.ts`)
- **Output**: `data/r3/jma_volcano.json`
- **Cadence (steady)**: daily (every day of the R3 rotation — the alert in effect can change any day)
- **Channel**: R3
- **Coverage**: one record per volcano in JMA's volcano list (117 after
  dropping the 900-series grouping entries), each with `status`
  (`reported` / `unknown`), `alert_level` (1–5, or null when the kind is not
  a level, e.g. 火口周辺危険), `alert_kind`, `issued_at`, `bulletin_url` and `as_of`.
- **How the level in effect is derived**: the Atom feeds list only the last
  few days of bulletins, so they cannot speak for every volcano. Every
  VFVO50 (噴火警報・予報) and VFVO51 (火山の状況に関する解説情報) bulletin in
  the feeds is read, then the latest 噴火警報・予報 JMA has on file for each
  volcano is read from bosai, and for a volcano still without a bulletin,
  the latest 解説情報 on file (it restates the alert in effect; the level
  itself only changes through a 噴火警報・予報). The newest bulletin across both channels
  decides; on a tie the XML wins because its URL is the bulletin itself.
  A volcano for which neither channel has a bulletin, whose lookup failed,
  or whose newest bulletin is a cancellation is written as `unknown` —
  never as Level 1. Consumers read a record whose `as_of` is older than 48 h
  as unknown (`readAlert` in `scrapers/lib/jma_volcano.ts`).
- **Scope**: volcanic alert levels only. Weather warnings change by the hour
  and would need a live lookup, which this project does not do.
- **Consumers**: none yet (data-only; no MCP tool reads it).
- **Status**: `active`

### Spot images (one layer, several sources)

#### #50 — Wikidata P18 and Wikipedia lead images (Wikimedia Commons)
- **Authority**: Wikidata (the entity's P18 image statement) and the
  entity's own ja / en Wikipedia article (its lead image), with file
  metadata from Wikimedia Commons
- **URL**: https://query.wikidata.org/sparql (P18 with statement rank,
  ja / en sitelinks), `https://{ja,en}.wikipedia.org/w/api.php`
  (`prop=pageimages`, free images only), https://commons.wikimedia.org/w/api.php
  (`prop=imageinfo`: thumbnail URL, size, MIME type, license, author)
- **License**: each image keeps its own license, stored per image with its
  Commons file page, author and a credit line (`Photo: <author> / <license>
  (Wikimedia Commons)`). Only CC0, public domain, CC BY and CC BY-SA files
  are kept. The dataset carries URLs and metadata, never the image bytes.
- **Fetcher**: `scrapers/sources/fetch_wikidata_images.ts` (shared shape,
  checks and ordering in `src/lib/spot_images.ts`)
- **Output**: `data/images/wikidata_images.json` (`records: [{ qid, images }]`;
  each image: url, width, height, source, page_url, license, license_url,
  author, attribution_required, credit)
- **Cadence (steady)**: monthly
- **Execution venue (current)**: gh-actions (`wd-foundation.yml`, leg `wikidata-images`)
- **Channel**: WD-FOUNDATION
- **How an image is tied to a spot**: only through the spot's own QID: its
  P18 statement (preferred rank first, deprecated never) or the lead image
  of the article its sitelink names. No image is found by searching for a
  name. A file is dropped when it is not on Commons (a local upload), is not
  a raster photo format (SVG maps and GIFs are out), is narrower than 400 px,
  or carries a license outside the list above.
- **Coverage**: a 200-entity random sample of the attraction master had a
  P18 image for 28% and an image from either source for 33%; 80% of
  entities with a heritage designation have a P18 image.
- **Consumers**: `get_spots` and `search_area` (`image`: the primary image),
  `get_entity_full` / `get_entities_bulk` (`images`: up to three, P18 first).
  The file is optional at runtime.
- **Status**: `active`

#### #51 — Official-site images (the image an attraction's own website names)
- **Authority**: each attraction's own official website, from the URL its
  Wikidata record holds (P856, `official_url` in the attraction master).
  Review sites, booking portals, social networks and map services are never
  read, and a URL held by three or more entities is a brand site and is
  skipped (the same rules as #49, `scrapers/lib/official_hosts.ts`).
- **URL**: per-attraction official page (robots-checked), and the image it
  names (robots-checked, first 64 KB only, ranged request)
- **License**: the site's own picture, published by the subject itself.
  Rights remain with the site; the dataset stores the image URL, its size,
  the page that names it and a credit line naming the site (`license` is
  null). Removal on request under `DATA_POLICY.md`.
- **Fetcher**: `scrapers/sources/fetch_official_site_images.ts` (page image
  choice and size reading in `scrapers/lib/image_probe.ts`)
- **Output**: `data/images/official_site_images.json` (`records: [{ qid, images }]`,
  the same image shape as #50 with `source: "official_site"`)
- **Cadence (steady)**: monthly
- **Execution venue (current)**: gh-actions (`wd-foundation.yml`, leg `official-site-images`)
- **Channel**: WD-FOUNDATION
- **Which image is kept**: the page's `og:image` (then `twitter:image`).
  Dropped: data URIs, SVG / GIF / ICO / BMP files, paths that name a logo,
  icon, banner, button, placeholder or site furniture, a government site's
  generic share image (`ogp.png` on a city site), an image named by three
  or more attractions' pages (a site-wide default), and an image that is
  not JPEG / PNG / WebP, is narrower than 400 px, or is a strip (wider than
  4:1 or taller than 1:3). An attraction whose page could not be read this
  run (network error, 5xx, the run's soft deadline) keeps its previous image.
- **Coverage**: on the first 60 targets, 17 pages named an image and 12
  passed every check.
- **Consumers**: the #50 image layer (listed after Wikimedia images).
- **Status**: `active`

#### #52 — Municipal page images (the picture of the page a municipal spot was read from)
- **Authority**: the municipal or tourism-association page each municipal
  spot was scraped from (MUNI channel). The image is one the page itself
  carries; no other page is read.
- **URL**: none fetched. The municipal scrape already stores up to five image
  URLs per page (`og:image` first, then the first body images); this step
  only chooses among them.
- **License**: the publishing body's own picture. Rights remain with it; the
  dataset stores the image URL, the page and a credit line naming the site
  (`license`, `width` and `height` are null). Removal on request under
  `DATA_POLICY.md`.
- **Fetcher**: `scrapers/sources/enrich_municipal_images.ts` (rules in
  `scrapers/lib/municipal_images.ts` and `scrapers/lib/image_probe.ts`)
- **Output**: `data/images/municipal/<slug>.json` (one per prefecture,
  `records: [{ key: "spot:<id>", images }]`, `source: "municipal_page"`)
- **Cadence (steady)**: every steady-scrape window, after the municipal scrape
- **Execution venue (current)**: gh-actions (`steady-scrape.yml`)
- **Channel**: MUNI
- **Which image is kept**: the first stored image that is not a data URI,
  SVG / GIF / ICO / BMP, a path naming a logo, icon, banner, button,
  placeholder or site furniture, a government site's generic share image, a
  file whose name marks it as a thumbnail (a "thumb" path word, or a
  WordPress size suffix under 400 px), or an image that appears on three or
  more pages of the prefecture (site furniture). Images are not downloaded,
  so their size is unknown.
- **Coverage**: 72,782 of 230,200 municipal spots (32%) on the local
  prefecture files of 2026-11.
- **Consumers**: `get_spots` and `search_area` (`image` on municipal spots).
- **Status**: `active`

### Official explanatory texts

#### #53 — 観光庁 地域観光資源の多言語解説文データベース (Japan Tourism Agency multilingual explanatory texts)
- **Authority**: 観光庁 (Japan Tourism Agency). Each entry was commissioned by a
  regional council (a DMO, municipality or national-park office) for signs,
  pamphlets, web pages and apps at the place itself; the page names the
  council.
- **URL**: https://www.mlit.go.jp/tagengo-db/ (search listing
  `cgi-bin/search.cgi`, entry pages `/tagengo-db/<id>.html`)
- **License**: 政府標準利用規約 (第2.0版) based site policy: reuse, including
  commercial reuse, with the credit `出典：地域観光資源の多言語解説文データベース
  <entry URL>` (https://www.mlit.go.jp/tagengo-db/sitepolicy.html). The usage
  notes (attention.html) ask that texts not be rewritten and that English
  texts carry "This English-language text was created by the Japan Tourism
  Agency." Texts are therefore stored and served verbatim with both lines,
  and never enter the translation pipeline.
- **Fetcher**: `scrapers/sources/fetch_mlit_tagengo.ts` (page parsing in
  `scrapers/lib/mlit_tagengo.ts`)
- **Output**: `data/official_texts/mlit_tagengo.json` (`records: [{ entry_id,
  url, title_ja, prefectures, prefecture_codes, genres, media, fiscal_year,
  council, address, texts: { en, ja, zh-Hans, zh-Hant, ko } }]`)
- **Cadence (steady)**: monthly (new entries; each entry re-read after 180 days)
- **Execution venue (current)**: gh-actions (`wd-foundation.yml`, leg `mlit-tagengo`)
- **Channel**: WD-FOUNDATION
- **How it is read**: every listing page (100 entries a page) for the entry
  ids, then each entry page that is new or older than 180 days, one request
  every 5 s, until the run's soft deadline. Entries not read this run keep
  their record, so the first build fills over several runs, each started
  by `mlit-tagengo-continue.yml` while entries are pending. An entry that
  returns 404 is dropped; entries missing from a complete listing are
  dropped.
- **Linking to spots** (server, at load time, `src/lib/official_texts.ts`):
  an entry is attached to a spot only when its title (or the part after the
  title's last colon, or a name in parentheses) names exactly one Wikidata
  attraction, or failing that one municipal spot, in the entry's
  prefectures; the entry's location picks between same-named spots in
  different municipalities. Entries about a theme or an area stay unlinked
  and are found by title in `search_area` and by text in `search_hybrid`.
- **Coverage**: the listing reports 9,369 entries (FY2018 to FY2024), all
  with English and Japanese; later years add Simplified / Traditional
  Chinese and Korean.
- **Consumers**: `get_entity_full` / `get_entities_bulk` (`official_texts`,
  full texts with credit), `get_spots` (`official_text` pointer),
  `search_area` (`type: "official_text"`), embedding index.
- **Status**: `active`

#### #54 — Places named by official explanatory texts (Wikidata items the master lacked)
- **Authority**: Wikidata (CC0) for the item (names, coordinates, types, English
  description); the 観光庁 entry (#53) that names it is the reason it is held.
- **URL**: https://query.wikidata.org/sparql (exact-label lookup) and
  https://www.wikidata.org/w/api.php (`wbgetentities`)
- **License**: CC0
- **Fetcher**: `scrapers/sources/match_tagengo_places.ts`
- **Output**: `data/_state/official_text_places.json` (`records: [...]` in the
  attraction shape, plus `official_entry_ids`); added to their prefecture by
  the server at load time (`src/lib/official_text_places.ts`)
- **Cadence (steady)**: monthly, and once after each completed #53 build
  (`mlit-tagengo-continue.yml` starts it, then the `wikidata-images` leg)
- **Execution venue (current)**: gh-actions (`wd-foundation.yml`, leg `official-text-places`)
- **Channel**: WD-FOUNDATION
- **Which items are kept**: for each #53 entry whose title names no master
  attraction in its prefectures, items in Japan with coordinates whose
  Japanese label or alias is exactly the title's place name. Kept only when
  one item lies in the entry's prefectures (nearest municipality centroid
  within 30 km); when the name is held by several items in Japan, the item's
  municipality (its P131 label or the centroid's name) must also appear in
  the entry's location. Administrative units (items with P429) are never
  kept, and entries whose genres are only events, food, local products or
  crafts are not looked up. An item the master already holds under another
  name gets the entry's name as an alias instead.
- **Coverage**: a dry run over the 8,943 titled entries of the bulk file
  resolved 553 places (摩周湖, 洞爺湖, 河童橋, 華厳の滝, 銀山温泉, 二本松城 ...),
  70 of them already held under another name.
- **Consumers**: every attraction surface (the places are attractions), the
  #50 image layer (targets), the embedding index, and #53 linking.
- **Status**: `active`

### Municipal scrape (the largest channel)

#### #23 — 全 1,938 自治体 観光公式ページ scrape
- **Authority**: each municipality (1,938 munis incl. designated-city wards)
- **URL**: official municipal tourism pages + 観光協会 pages (#3 + #4 derived)
- **License**: 公式機関の公開情報 (per DATA_POLICY)
- **Fetcher**: `scrapers/daily.ts` → `scrapers/municipal/scrape_one.ts`
- **Output**: `data/prefectures/<slug>.json` (47 files, in-place merge by muni code)
- **Cadence**: 30-day rolling SLA (steady-scrape picker)
- **Channel**: MUNI
- **Coverage**: **1,912 / 1,938 munis (98.6%)** — current status
- **Status**: `active` — running on `steady-scrape.yml` (legacy `scrape.yml` was removed 2026-05-21; cron disabled until launch per AUTOMATION_DESIGN.md)

> **Important — coverage rule per project principle**:
> No "top-N selection". **Every municipality is covered at the same
> granularity**, regardless of size or fame. Residual 26 munis (1.4%) are
> tiny villages with no tourism page or scrape failures — pending
> investigation and resolution.

---

## Planned (next session)

These sources are agreed for next session implementation. Each MUST be moved
to the active list (above) when implemented, with channel + cadence assigned.

### #P1 — Wikipedia abstract (multilingual lead section)
- **Authority**: Wikipedia
- **License**: CC BY-SA 4.0
- **Purpose**: enrich attraction `description` with first-paragraph abstract for
  semantic search precision (擬洋風 / shukubo / etc.)
- **Cadence**: monthly+
- **Channel**: planned new `WIKIPEDIA-ABSTRACT` channel chained after #20

### #P2 — 文化庁 国指定文化財等データベース (SUPERSEDED by #25)
- See #25 below — fetcher scaffold is already in place, moved to active list.

### #P3 — OSM POI tag enrichment (opening_hours / wheelchair / cuisine)
- **URL**: Overpass API
- **License**: ODbL
- **Purpose**: provide structured constraint fields per
  `project_japan_travel_mcp_research_0504.md` Phase A
- **Cadence**: bi-monthly
- **Channel**: extend WD-FOUNDATION

### #P4 — JNTO 公式 events / observances
- **Authority**: JNTO (日本政府観光局)
- **URL**: https://www.japan.travel
- **License**: 公式
- **Purpose**: 全国祭り・季節イベント (花火大会、雪まつり、桜開花、紅葉) — 全件、主要選別なし
- **Cadence**: weekly (event timing changes seasonally)
- **Channel**: planned new `EVENTS` channel

### #P5 — 全国旅館組合連合会 旅館 / ryokan registry
- **Authority**: 全国旅館組合連合会 (公式団体)
- **URL**: https://www.ryokan.or.jp
- **License**: 公式機関の公開情報
- **Purpose**: ryokan ground truth, 全件
- **Cadence**: monthly
- **Channel**: extend WD-FOUNDATION (chain into #19)
- **Status note**: partial — #26 (日本秘湯を守る会) is scaffolded as a
  starting subset; full 全国旅館組合 registry remains planned.

### #P6 — 高野山宿坊組合 / 各宿坊組合 — SUPERSEDED by #27
- See #27 above (scaffolded).

### #P7 — 環境省 国立公園・国定公園
- **Authority**: 環境省
- **URL**: https://www.env.go.jp/park/
- **License**: 公式
- **Purpose**: 自然観光地網羅
- **Cadence**: rare
- **Channel**: extend R3 (or new GOVERNMENT channel)

### #P8 — 林野庁 保護林・森林浴の森100選
- **Authority**: 林野庁
- **URL**: https://www.rinya.maff.go.jp/
- **License**: 公式
- **Purpose**: 保護林 / 森林観光地
- **Cadence**: rare
- **Channel**: extend R3

### #P9 — 気象庁 桜開花前線・紅葉前線 (seasonal)
- **Authority**: 気象庁
- **URL**: https://www.jma.go.jp/
- **License**: 公式
- **Purpose**: seasonal event timing
- **Cadence**: weekly during seasons
- **Channel**: planned new `SEASONAL` channel

### #P10 — 各祭り公式サイト (全網羅、主要選別なし)
- **Authority**: 各祭り主催組織
- **URL**: per festival site
- **License**: 公式 (per site)
- **Purpose**: festival data full coverage
- **Cadence**: bi-weekly
- **Channel**: planned new `EVENTS` channel
- **Note**: per project coverage principle, no "top-N festivals" selection.
  Pull from each prefectural tourism federation's festival calendar in
  full.

### #P11 — 各宗教/巡礼 公式団体
- **Authority**: 四国八十八ヶ所霊場会 / 西国三十三所 / 板東三十三観音 / 秩父三十四観音 / 高野山真言宗総本山金剛峯寺 / 等
- **URL**: per association site
- **License**: 公式団体
- **Purpose**: pilgrimage data
- **Cadence**: monthly
- **Channel**: extend R3

### #P12 — 各窯元組合 / 公式工芸団体
- **Authority**: 有田 / 伊万里 / 備前 / 九谷 / 信楽 / 瀬戸 等
- **URL**: per association
- **License**: 公式団体
- **Purpose**: craft producer ground truth
- **Cadence**: monthly
- **Channel**: extend R3

### #P13 — 全国 各都道府県 観光連盟 (47 prefs)
- **Authority**: 各都道府県観光連盟 (公式)
- **URL**: per pref tourism federation
- **License**: 公式機関
- **Purpose**: prefecture-level event/spot calendar (existing #4 covers tourism orgs but not always pref-level federations explicitly)
- **Cadence**: bi-weekly
- **Channel**: extend MUNI (treat as 47 + sub-units like munis) or new PREF channel

### #P14 — 国立文楽劇場 / 国立能楽堂 / 歌舞伎座 公演スケジュール
- **Authority**: 各劇場 (公式)
- **URL**: per venue
- **License**: 公式
- **Purpose**: 伝統芸能 公演情報 (L1-11 Bunraku type cases)
- **Cadence**: monthly
- **Channel**: planned new `EVENTS` channel

---

## Operational rule for fetcher implementations

Going forward, every new fetcher implementation MUST:

1. Update this `DATA_SOURCES.md` with a numbered entry (move from `planned`
   to `active` when shipped).
2. Be assigned to a rotation channel.
3. Set a cadence + register with the rotation scheduler (steady-scrape.yml /
   r3_refresh.ts / new workflow).
4. Output to a documented path.
5. Record `source` / `source_url` / `authority` / `license` on every record.
6. Pass the editorial principle (公式の積み上げ — see EDITORIAL_POLICY.md).

If any of those are skipped, the PR cannot land.

## Anti-drift mechanism (2026-05-04 added)

Three layers prevent DATA_SOURCES.md from drifting out of sync with the
actual fetcher inventory + rotation schedulers:

### Layer 1 — PR template forced checklist
[`.github/pull_request_template.md`](.github/pull_request_template.md)
shows up automatically when opening a PR. The "Data source checklist"
section requires checking every box when scrapers/ or DATA_SOURCES.md
is touched. Includes channel-specific checklist (R3 needs r3_refresh.ts
update; new channel needs workflow yml; etc.).

### Layer 2 — CI validation (mandatory)
[`scripts/validate_data_sources.ts`](scripts/validate_data_sources.ts)
parses DATA_SOURCES.md + scans scrapers/ + reads r3_refresh.ts +
inventories .github/workflows/, then cross-checks:
1. Every fetcher file is documented in DATA_SOURCES.md (or in exempt list)
2. Every `active` entry has Fetcher / Channel / Cadence / Output filled in
3. R3-channel sources are registered in `scrapers/r3_refresh.ts`
   `SOURCE_INFO`
4. Documented workflow filenames exist in `.github/workflows/`

Run locally with `npm run validate:data-sources`. Runs automatically on
every PR via [`.github/workflows/validate-data-sources.yml`](.github/workflows/validate-data-sources.yml).
**Failing CI blocks merge** until reconciliation.

### Layer 3 — When source is updated, GH Actions reflection workflow

When a source's cadence or fetcher changes, the validator catches the
drift and CI fails until the corresponding workflow is updated. This
forces the PR author to keep the workflow yml file in lockstep with
DATA_SOURCES.md.

**Concrete reflection paths:**

| What changed in DATA_SOURCES.md | What MUST be updated alongside |
|:---|:---|
| New `active` entry, channel = R3 | Add fetcher import + `DAY_TO_SOURCES` + `SOURCE_INFO` entry in `scrapers/r3_refresh.ts` |
| New `active` entry, channel = MUNI | If municipal source, picker logic in `scrapers/daily.ts` (existing pipeline) |
| New `active` entry, new channel (e.g. EVENTS) | Create new workflow yml `.github/workflows/<channel>-scrape.yml` (model after `r3` chained pattern) + this MD's "Master rotation contract" table |
| Cadence (steady) changed | Update cron schedule in workflow yml |
| Status: `active` → `deprecated` | Remove fetcher from rotation (workflow chain or r3_refresh) |
| Output path changed | Update consumers (merge scripts, embed builder, etc.) |

If a PR changes DATA_SOURCES.md without the corresponding workflow change,
**the validator fails on a Layer 2 check, CI is red, merge blocked**. This
is the structural guarantee that prevents drift between this document,
the fetcher inventory, and the rotation schedulers.

### Future: Layer 4 (workflow generation)

Eventually DATA_SOURCES.md (or a paired structured registry) can be the
sole source from which workflow yml files are generated. Until that
generator exists, Layer 1 + Layer 2 + Layer 3 reflection table are the
contract.

---

## Change log

- 2026-12-15 — #27 (Koyasan shukubo) reads the association's own booking
  site, koyasan-shukubo.net, since www.shukubo.net has shown only a
  maintenance notice for weeks. Records gain postal code, coordinate and
  reading; `shukubo_id` values carry over from the previous file so
  `koyasan_shukubo:<id>` keys do not change.

- 2026-11-15 — registry fetchers (the R3 rotation and the #26 / #27 / #37
  industry lodging lists) now refuse to replace a populated output with an
  empty or halved one (`scrapers/lib/r3_write_guard.ts`). Three files had
  shipped with zero records after a 503 maintenance page (kougeihin.jp), a
  site rebuild (shukubo.net) and a changed member-list link (hitou.or.jp);
  the previous good files are restored on the dataset, and #26 reads both
  link shapes now.

- 2026-11-15 — added #49, official-page facts (opening hours, closed days,
  admission and room prices, check-in/out) read from each entity's own
  official page with deterministic readers (JSON-LD, then Japanese text
  rules that keep the verbatim fragment as evidence), and an optional local
  model pass that only locates sentences for the same rules to structure.
  New FACTS channel. Data-only for now.

- 2026-11-09 — added #48, JMA volcanic alert levels (噴火警報・予報 /
  噴火警戒レベル), to the R3 rotation as its one daily source. It reads JMA
  directly: the XML Atom feed for recent bulletins and the bosai JSON for the
  latest bulletin on file per volcano. A volcano no bulletin speaks for is
  written as unknown rather than Level 1. Data-only for now — no tool reads it.

- 2026-08-15 — consumer-feedback pass (measured against real itinerary
  generation): (1) dataset-integrity fix — the nightly merge was collapsing
  re-scraped prefecture files to that night's municipalities and dropping
  the `wikidata_attractions` layer; merge is now preservation-first, the
  steady/embeddings prefetch pulls the current prefecture files, and a
  repair restored the full corpus (all 47 files re-published). (2) NEW #40
  OSM food-venue layer (`data/food/<slug>.json`, monthly wd-foundation leg
  `osm-food`) + `get_spots category=food` — the dataset previously had no
  standalone dining supply. (3) `area_id` (JIS muni code) stamped on
  municipal spots at merge time. (4) New completeness KPI reporter
  (`npm run quality:completeness`) — tracks placeable-entity counts
  (name+geo+id+source+category+hours), not raw record counts. (5) Server:
  OOM crash fix (heap guard + load-time compaction) for default-heap
  machines.

- 2026-10-11 — added #47, a compiled campground list, as a source of two facts:
  that a campground exists, and where its own site is. The OSM-derived layer
  covers the public side of this sector and misses the commercial one — 86 of a
  101-entry list were absent, and 87% of the list carried an operator URL,
  which is the real reason the official-page count sat at 176. The list is
  compiled outside this repository; nothing about what a campground is like is
  held here, and the operator's page is crawled from the operator's own server
  by #45.
- 2026-10-11 — audited the campground layer and removed 86 rows that were not
  campgrounds: 74 from the 2011 emergency-shelter import (prefectural shelter
  lists mapped as `tourism=camp_site` with `temporary=yes` / `refugee=<count>`
  — schools, gymnasiums, community centres) and 12 bare duplicate nodes beside
  a named campground. Two rows that are real accommodations wearing the wrong
  label were reclassified rather than deleted. The list is
  `src/lib/excluded_lodgings.ts`, applied by the matcher, the server and the
  campground passes. Layer: 2,163 → 2,075.
- 2026-10-08 — added #46 campground place context. Most of this layer has no
  page to read: 1,877 of 2,163 campgrounds carry no website and 2,145 no
  address, so a record was a name and a point on the map. The point, placed
  against the station, park and attraction layers already in the dataset plus
  the national mapping agency's reverse geocoder, gives at least one usable
  fact for 2,154 of 2,162 of them.
- 2026-10-08 — charset-aware decoding became the fetcher default, and a spot
  whose name or description did not survive decoding is no longer published.
  The municipal channel was the reason: 395 spot names in the distributed
  prefecture files were replacement characters, from 10 hosts that declare
  Shift_JIS in their own headers (魚津市, 高山村, 仙北市 and others) which a
  UTF-8 read ignored. Existing rows clear as each municipality comes round in
  the 30-day cycle; the filter keeps any future mis-decode out of the dataset
  regardless of where it came from.
- 2026-10-08 — added #45 campground official-page text as the first source of
  a new LODGING channel (`campground-refresh.yml`, monthly). The channel
  exists because an accommodation's own page is a different crawl from a
  municipality's: known targets, eight pages, no discovery, and a monthly
  recheck because prices and seasons move seasonally. The shared fetcher
  gained opt-in charset-aware decoding (`scrapers/lib/decode.ts`) for the
  same reason — this tail still serves Shift_JIS and EUC-JP, which a UTF-8
  read turns into mojibake rather than an error.
- 2026-08-04 — reliability pass after the dataset-freshness audit:
  steady-scrape picker order restored (stalest-first survives into the
  task list; the order was being lost and the daily budget re-scraped the
  same lowest-JIS-code block), fetch_dmo.py now discovers the registry
  PDF URLs from the MLIT page at run time (hardcoded content IDs rot),
  dmo-refresh gained a fail-loud gate over its continue-on-error source
  steps, the wikipedia-summaries ja fetcher derives targets from the #33
  sidecar (the regenerated master carries no wikipedia_titles), and a new
  weekly `freshness-audit.yml` compares per-file HF last-commit dates
  against declared cadences (+ min-size floors) and alerts on drift.
- 2026-07-24 — added #39 西のゴールデンルート (Golden Route to West Japan
  Alliance official English site) as a WD-FOUNDATION monthly leg
  (`west-goldenroute`), output `data/r3/west_goldenroute.json`, wired into
  search_area + the embedding index.
- 2026-05-21 — launch-grade automation. Legacy `scrape.yml` removed; MUNI +
  R3 now run via `steady-scrape.yml`. New workflows `dmo-refresh.yml`,
  `wd-foundation.yml`, `embeddings-rebuild.yml` provide cron paths for the
  DMO, Wikidata/OSM/Wikipedia, and embedding-rebuild channels respectively.
  Every steady workflow ships with `schedule:` commented until launch; the
  launch switch is documented in `docs/automation/AUTOMATION_DESIGN.md`.
  The rotation contract table above reflects the new venue assignments.
- 2026-05-04 — initial creation. Inventoried 23 active fetchers and 14
  planned sources. Established the drift-prevention contract (PR template
  + CI validator + reflection table).
