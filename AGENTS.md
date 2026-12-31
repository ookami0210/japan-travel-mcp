# AGENTS.md

## Baseline rules for every session (read first)

These rules apply in every session, including cloud and mobile sessions, where machine-level instructions, memory and local git hooks are not loaded.

1. **Voice and attribution.** Follow [`AGENT_VOICE_POLICY.md`](AGENT_VOICE_POLICY.md). No AI co-author trailers, AI generation signatures or session links in commit messages, PR titles, PR bodies or files. Local hooks are not active in a fresh clone, so run `bash .githooks/_scan.sh` on the diff and on the commit message before committing.
2. **Secrets.** Never read, print, create or edit `.env` or any other secret value. Check configuration by variable name only, never by value.
3. **Personal data.** Never put real personal data in the repo. Fixtures and samples must be fictional.
4. **Staging files.** Review `git status` before committing and stage files by explicit path, never with `git add .`. Do not commit caches or build output.
5. **Pull requests.** Every change goes through a PR, one issue per PR. Do not merge without an explicit request from the maintainer. In the PR body, state what was tested and what was not.
6. **Testing.** Check a change against the real shape of the data the code receives in production (actual field names and values), not only against data made up for the test.

Operator's guide for AI coding agents (Claude Code, Cursor, Codex, Aider, etc.)
working on this repository. User-facing docs live in [`README.md`](README.md);
this file is the **engineering** brief.

> **`CLAUDE.md` is a symlink to this file** — keep edits in `AGENTS.md`.

> ## ⚠️ READ FIRST — applies to every git output
>
> [`AGENT_VOICE_POLICY.md`](AGENT_VOICE_POLICY.md) is a **mandatory** read
> for all AI agents before producing any commit, PR text, or code comment.
> Mechanical hooks (`.githooks/_scan.sh`) and a CI workflow
> (`.github/workflows/no-internal-leakage.yml`) block violations — bypassing
> with `--no-verify` only delays the fix.
>
> @AGENT_VOICE_POLICY.md

> Companion documents (read these before changing the corresponding area):
>
> - [`AGENT_VOICE_POLICY.md`](AGENT_VOICE_POLICY.md) — git voice / forbidden content rules (read FIRST, see above)
> - [`DATA_POLICY.md`](DATA_POLICY.md) — what we crawl / robots.txt stance / 30-day SLA
> - [`DATA_SOURCES.md`](DATA_SOURCES.md) — **single source of truth** for every fetcher (CI-enforced)
> - [`docs/EDITORIAL_POLICY.md`](docs/EDITORIAL_POLICY.md) — what content we surface ("公式の積み上げ", no curation)
> - [`docs/automation/AUTOMATION_DESIGN.md`](docs/automation/AUTOMATION_DESIGN.md) — steady vs. burst scraping
> - [`docs/decisions/`](docs/decisions/) — ADRs (currently: 0001 multi-source data)
> - [`CONTRIBUTING.md`](CONTRIBUTING.md) — merge bar / PR flow

---

## TL;DR

`japan-travel-mcp` is **two things wired together**:

1. An **MCP server** (`src/`) — TypeScript, Node 20+, stdio + Streamable-HTTP
   transports, exposes **19 tools** over a static dataset of Japanese tourism data.
2. A **multi-source scraper pipeline** (`scrapers/`) — TypeScript with a few
   Python helpers (DMO PDFs, HF uploads), runs on GitHub Actions, writes
   JSON/JSONL artefacts under `data/` and syncs them to a Hugging Face dataset.

Most of `data/` is **gitignored** — runtime files are fetched from
[`open-travel/japan-travel-mcp-data`](https://huggingface.co/datasets/open-travel/japan-travel-mcp-data)
on first server start and cached at `~/.japan-travel-mcp/data/` (override
with `JAPAN_TRAVEL_MCP_CACHE`). Scrapers write into the local `data/` tree
at dev time; GitHub Actions cron jobs upload results back to HF.

Code is MIT, dataset is CC BY 4.0. No API keys are required at runtime.

---

## Repository layout

```
japan-travel-mcp/
├── src/                           # MCP server
│   ├── index.ts                   # stdio transport + 19 tool definitions (~6.2k lines)
│   ├── index_http.ts              # Streamable-HTTP transport (HF Spaces / Cloudflare)
│   └── lib/
│       ├── hf_data.ts             # Hugging Face download + cache resolution
│       ├── match.ts               # Prefecture / municipality name matching
│       ├── semantic.ts            # multilingual-e5-small vector search
│       ├── hybrid.ts              # BM25 + vector + RRF fusion
│       ├── intent.ts              # Query-intent classifier (used by most tools, see SKIP_INTENT_TOOLS)
│       ├── kinds_defaults.ts      # Per-kind result-shape defaults
│       └── safety.ts              # Output sanitisation guards
│
├── scrapers/                      # Data pipeline
│   ├── lib/                       # Shared modules: fetcher, robots, extractor,
│   │                              #   discover (URL graph), quality_score,
│   │                              #   canonical, geocode, prefecture_match,
│   │                              #   prefectures, spot_filter, state, slack, types
│   ├── sources/                   # Per-source fetchers (TS; Python only for DMO PDF parsing)
│   ├── municipal/scrape_one.ts    # Single-municipality scraper entry
│   ├── matcher/match_hotels.ts    # Wikidata × OSM hotel entity matching
│   ├── translate/                 # Anthropic Batch API translation passes (Sonnet 4.6)
│   ├── glossary/                  # Multilingual canonical-name pair fetchers
│   ├── embed/build_embeddings.ts  # multilingual-e5 embedding builder (~50 MB index)
│   ├── quality/quality_report.ts  # Coverage gap dashboard + per-spot quality scoring
│   ├── hf/                        # HF dataset card / SPACE_README / upload scripts (Python)
│   ├── daily.ts                   # Steady scrape orchestrator (30-day SLA)
│   ├── pilot.ts                   # Dev-only smoke run (Tottori + Kochi)
│   ├── r3_refresh.ts              # R-3 official-source weekly rotation
│   ├── run_enriched_scrape.ts     # Multi-source burst orchestrator (ADR 0001)
│   ├── merge_wikidata.ts          # Wikidata → prefecture-file merge
│   ├── merge_wikidata_p1435_into_master.ts   # Heritage-status merge
│   ├── merge_osm_tags_into_master.ts         # OSM tag merge
│   └── merge_wikipedia_kinds_into_master.ts  # Wikipedia kinds merge
│
├── scripts/                       # One-shot utilities (run via `tsx`)
│   ├── validate_data_sources.ts   # CI gate: fetcher ↔ DATA_SOURCES.md ↔ r3_refresh ↔ workflows
│   ├── smoke_intent.ts            # Intent classifier smoke test
│   └── smoke_phase_a_c.ts         # End-to-end phase-A/C smoke test
│
├── data/                          # Mostly gitignored — see "Data layer" below
├── tests/lib/                     # Vitest unit tests for scrapers/lib + src/lib
├── tests/fixtures/                # Static input fixtures (prefectures, municipalities)
├── docs/                          # Policies, ADRs, automation design, quality iterations
└── .github/workflows/             # 18 workflows: see "Automation" below
```

---

## Common commands

```sh
# Build / run
npm run build                  # tsc → dist/, chmod +x dist/src/index.js
npm start                      # node dist/src/index.js (stdio MCP)
npm run dev                    # tsx watch src/index.ts

# Type-check
npm run typecheck              # src/ only (uses tsconfig.json)
npm run typecheck:all          # + scrapers/ + tests/ (uses tsconfig.scrapers.json)

# Tests
npm test                       # vitest run
npm run test:watch
npm run test:coverage          # v8 coverage (src/ + scrapers/lib/)

# CI gate — run before opening any PR that touches scrapers/ or DATA_SOURCES.md
npm run validate:data-sources

# Scraper orchestrators
npm run scrape:pilot           # Tottori (31) + Kochi (39); PILOT_PREFECTURES=all to override
npm run scrape:daily           # Steady incremental scrape (used by steady-scrape.yml)
npm run scrape:r3              # R-3 official sources weekly rotation
npm run scrape:enriched        # Multi-source burst (run_enriched_scrape.ts)
npm run scrape:municipality    # scrape_one.ts — single muni for debugging
npm run scrape:dmo_websites    # DMO sites pass

# Per-source fetchers (run once or rarely)
npm run fetch:municipalities   # Wikidata → _state/municipalities.json (1,938 entities)
npm run fetch:maff_gi          # MAFF Geographical Indications (R-3)
npm run fetch:meti_densan      # METI traditional crafts (R-3)
npm run fetch:japan_heritage   # 文化庁 Japan Heritage stories (R-3)
npm run fetch:bunka_intangible # 文化庁 intangible cultural property (R-3)
npm run fetch:unesco_japan     # UNESCO ICH Japan inscriptions (R-3)
npm run discover:tourism_orgs  # URL graph discovery (multi-source per ADR 0001)

# Translation (Anthropic Batch API — async, can take hours)
npm run translate:r3           # Translate freshly-fetched R-3 records into 18 languages

# Build derived artefacts
npm run embed:build            # Rebuild data/embeddings/spots.{f16.bin,index.json}
npm run quality:report         # Coverage gap dashboard + per-spot quality scores
npm run quality:campground_status  # Read each campground's official page once and
                                   #   label it active / closed_suspected / url_dead /
                                   #   ota_listing / no_official_site (--limit N)
npm run scrape:campground_sites    # Crawl the campgrounds the status pass found live
                                   #   (homepage + up to 7 info pages, 30-day recheck,
                                   #   LIMIT / ONLY / DEADLINE_MINUTES env overrides)
npm run import:campground_list     # Take the compiled campground list (#47) into the
                                   #   lodging layer: geocode its addresses, match it
                                   #   against what we hold, route look-alikes to review.
                                   #   Imports a list; does not build one
npm run enrich:campground_places   # Derive place context from each campground's coordinate
                                   #   (municipality via 国土地理院, nearest station / park,
                                   #   nearby attractions, OSM facility tags).
                                   #   SKIP_GEOCODE=1 for the offline parts only
```

Smoke scripts (run directly with `tsx`, not via npm script): `scripts/smoke_intent.ts`,
`scripts/smoke_phase_a_c.ts` — useful for verifying tool wiring before a PR.

---

## Architecture

### MCP server (`src/`)

The server registers **19 tools**, all defined in a single `TOOLS` array
near the bottom of `src/index.ts` (search for `const TOOLS = [`, around line 5318).
Both transports share the same registry via `buildServer()`.

| Tool | Purpose |
|---|---|
| `resolve_entity` | Conversation-grade name→entity resolution (free-text ja/en/romaji names → canonical id + variants + honest confidence) |
| `search_area` | Lexical search across prefectures / municipalities / attractions / R-3 records |
| `search_semantic` | Vector search over `multilingual-e5-small` embeddings |
| `search_hybrid` | BM25 + vector + RRF fusion — preferred general-purpose retriever |
| `get_spots` | Tourist spots in a prefecture / municipality (municipal scrape ∪ Wikidata) |
| `get_hotels` | Accommodations (Wikidata ∪ OSM, with confirmed-cluster flagging; `glamping` is its own type and `hotel_type=camping` returns it with `campground`) + `official_page` block from the #45 campground layer (page list always, text under `include_official_page_text`), plus a `place` block derived from the coordinate (#46: municipality via 国土地理院, nearest station / park, nearby attractions, OSM facility tags) |
| `get_transport` | Coordinates + official URL for a spot |
| `get_events` | Festivals via live Wikidata SPARQL (in-memory cache, optional month filter) |
| `get_festivals` | Festivals from R-3 + scrape Schema.org Events (broader coverage than `get_events`) |
| `get_multilingual` | Lightweight 4-language name lookup (ja/en/zh/ko) |
| `get_description` | **Signature tool** — 18-language descriptions, AI-generated by Claude Sonnet 4.6 |
| `get_local_specialty` | MAFF GI + METI traditional crafts |
| `get_local_food` | MAFF GI ∪ scraped 郷土料理 / 銘菓 / 地酒 |
| `get_traditional_arts` | 文化庁 important / folk + UNESCO ICH inscriptions |
| `get_japan_heritage` | 文化庁 日本遺産 stories (104 designated narratives) |
| `get_dmo` | 観光庁-registered Destination Management Organizations |
| `get_entity_full` | Full denormalised view of a single entity (joined across all layers) |
| `get_entities_bulk` | Batch variant of `get_entity_full` |
| `plan_feasibility_check` | Sanity-check a multi-stop itinerary against the dataset |

**Two transports**: `index.ts` is stdio (Claude Desktop, Cursor); `index_http.ts`
is Streamable-HTTP for HF Spaces / Cloudflare Workers (default port 7860, set
via `PORT`). Both call `buildServer()` — keep tool changes in `index.ts` and
they apply to both.

**Intent classifier**: most tools route their input through `src/lib/intent.ts`
before dispatch. The set `SKIP_INTENT_TOOLS` (currently `search_area`,
`get_spots`, `get_entity_full`, `get_entities_bulk`, `plan_feasibility_check`)
opts out — when adding a new structured-input tool, add it to that set rather
than fighting the classifier.

**Search infrastructure is content-neutral** (per
[`EDITORIAL_POLICY.md`](docs/EDITORIAL_POLICY.md)). BM25, embeddings, and RRF
**reorder** official content; they must not select or suppress it. Don't
introduce ranking signals like "famous", "popular", or "tourist-favourite" —
that's the LLM client's job, not the server's.

### Scraper pipeline (`scrapers/`)

Three orchestrators you'll touch most often:

- **`daily.ts`** — steady incremental scrape. Picks ~70 oldest-by-`last_scraped_at`
  municipalities, seeds each from its official_url plus any discovered
  tourism-association / portal URLs (`tourism_org_urls.json`, ADR 0001), hits
  each domain once with a 5 s interval, and updates
  `data/_state/scrape_state.json`. Run by `steady-scrape.yml` in four daily
  windows (two night windows with higher parallelism, two day windows gentler).
- **`r3_refresh.ts`** — refreshes R-3 sources (MAFF GI, METI, Japan Heritage,
  Bunka intangible, UNESCO, DMOs) on a day-of-week rotation, then incrementally
  translates new records via the Anthropic Batch API. Chained after `daily.ts`
  in the steady workflow.
- **`run_enriched_scrape.ts`** — multi-source burst: feeds municipal pages +
  prefecture portals + tourism-association sites into the same extractor.
  Triggered manually by `burst-scrape.yml`.

Top-level `merge_*_into_master.ts` scripts join secondary signals (Wikidata
P1435 heritage status, OSM tags, Wikipedia kinds) into the per-prefecture
master files. Run them when the underlying source has been re-fetched.

The shared modules in `scrapers/lib/` are well-tested (see `tests/lib/`)
and used by every orchestrator. New sources should reuse `fetcher`,
`extractor`, `robots`, `quality_score`, and `discover` rather than reinventing them.

**TS vs Python**: most fetchers are TypeScript. Python is used only where
an existing ecosystem tool fits better — currently DMO PDF parsing
(`scrapers/sources/fetch_dmo*.py`, `find_dmo_websites.py`) and HF dataset
upload (`scrapers/hf/*.py`). Don't add Python for anything that fits the TS pipeline.

### Data layer (`data/`)

Most of `data/` is **gitignored** because it's bulk runtime data that lives
on Hugging Face. See [`.gitignore`](.gitignore) for the authoritative list.
What **is** committed:

```
data/_state/
  scrape_state.json                # Steady-scrape SLA tracker (last_scraped_at, errors)
  prefecture_tourism_orgs.json     # Per-prefecture portal seed list
  tourism_org_urls.json            # Resolved multi-source URLs per muni (ADR 0001 A)
  tourism_org_overrides.json       # Manual/researched tourism-org seeds (fills discovery gaps; merged by daily.ts)
  campground_site_status.json      # Per-campground official-page verdict (gate for the #45 crawl)
  campground_list.json             # Compiled campground list (#47): name, and where known
                                   #   address, phone and the operator's own site. Compiled
                                   #   outside this repo; read by import_campground_list.ts
  campground_list_geocode.json     # Address -> coordinate cache for that import (国土地理院)
  dmo_website_overrides.json       # Manual DMO URL corrections
  translation_batch.json           # Anthropic batch IDs (transient)
  r3_translation_batch.json        # Same, for R-3 sources
data/_logs/                        # Run summaries (daily/pilot/quality, JSON + MD)
data/knowledge/taxonomies/         # japan_historical_eras.json, japan_regions.json
data/hotels/review/                # Reserved for human review of contested merges
data/hf_card_assets/               # Images / charts shipped with the HF dataset card
data/metadata.json                 # Dataset version metadata
```

What lives **only on Hugging Face** (downloaded at runtime, written by scrapers):

```
data/prefectures/<slug>.json       # 47 files — per-prefecture spots + wikidata_attractions
data/hotels/master.json            # Merged Wikidata + OSM hotels
data/hotels/raw/{wikidata,osm}.jsonl
data/campgrounds/place_context.jsonl            # Derived place context per campground (#46)
data/campgrounds/official_pages.jsonl           # Campground official-page text (#45;
                                                #   OPTIONAL_RUNTIME_FILES — a dataset
                                                #   without it degrades to "no official
                                                #   page text", never a boot failure)
data/translations/descriptions_complete.jsonl   # 17-lang descriptions
data/translations/multilingual_complete.jsonl   # 17-lang names
data/embeddings/spots.{f16.bin,index.json}      # Vector index (~50 MB)
data/r3/<source>.json + r3/translations/r3_translations.jsonl
data/_state/{municipalities,municipality_centroids,official_urls,wikidata_attractions}.json
```

**Don't commit anything in those paths** — `.gitignore` already excludes them,
but be aware that `git status` after a scrape run will look quiet even when
many MB have been written.

`src/lib/excluded_lodgings.ts` is the reviewed list of rows removed from the
lodging layer by the 2026-10 audit — the 2011 emergency-shelter import and bare
duplicate nodes — plus the two rows reclassified rather than deleted. It is
applied in three places (the matcher when it writes the master, the server when
it loads it, and the campground passes) so the dataset is consistent whether or
not the master has been regenerated. Add to it only after reading what OSM
actually says about the row.

---

## Hard rules — do NOT violate without an ADR

These rules have product-level consequences. Breaking them is worse than
leaving a task unfinished.

### `DATA_SOURCES.md` is the SSOT for every fetcher

Any PR that adds, modifies, or removes a fetcher MUST update
[`DATA_SOURCES.md`](DATA_SOURCES.md) AND pass `npm run validate:data-sources`
(green CI via [`.github/workflows/validate-data-sources.yml`](.github/workflows/validate-data-sources.yml))
before merging. The validator cross-checks:

1. Every fetcher under `scrapers/sources/` is documented in `DATA_SOURCES.md`
2. Every `active` entry has fetcher + channel + cadence + output
3. R3-channel sources are wired into `scrapers/r3_refresh.ts` (`DAY_TO_SOURCES` + `SOURCE_INFO`)
4. Documented workflow files exist under `.github/workflows/`

The PR template (`.github/pull_request_template.md`) carries the per-channel
checklist; don't ship without ticking it. Channels currently in use:
**MUNI / R3 / DMO / WD-FOUNDATION / GLOSSARY / WIKIPEDIA-ABSTRACT / EVENTS / SEASONAL / LODGING / FACTS**.

### Source selection ([`DATA_POLICY.md`](DATA_POLICY.md), [`EDITORIAL_POLICY.md`](docs/EDITORIAL_POLICY.md))

- **Only public, official, or open-licensed sources.** Government registries,
  content published by the subject itself (a city, a hotel), or open data
  with traceable provenance.
- **No OTAs, no paywalled content, no member-only content, no user reviews,
  no UGC.** This is a hard line — don't relax it for "richer" data.
- **Faithful integration is allowed; personal curation is not.** If an
  official source describes a craft as "dying", tagging that record `dying-craft`
  is fine. Inventing tags like "hidden gem" or "off the beaten path" is not.
  Test: could another person reading the same source produce the same tag?
- **Search reorders, never selects.** No ranking signal that encodes editorial
  taste ("famous", "popular", "good for kids") — that work belongs in the LLM client.

### Crawling behaviour

- **5-second per-domain interval at steady state**, 2-second floor during
  initial bootstrap. Never lower without explicit operator instruction.
- **Always check `robots.txt`** via `scrapers/lib/robots.ts` before fetching.
  Respect private paths absolutely. The project's stance on public tourism
  content is documented in `DATA_POLICY.md` — don't quietly change it in code.
- **Refresh budget: ~30 days per domain.** The steady scraper enforces this;
  if you write a new orchestrator, it should respect the same budget.
- **No live source fetches at MCP query time.** All data is precomputed.
  `get_events` is the *only* tool that hits a live source (Wikidata SPARQL),
  and it caches in-memory.

### Concurrency

- `steady-scrape.yml` and `burst-scrape.yml` share the GitHub Actions
  concurrency group `scrape` and **must never run concurrently**. If you add
  a third scrape workflow, put it in the same group. The other data workflows
  (`wd-foundation`, `dmo`, `campground`, `translations`, `embeddings`) each
  own a group of their own so they never wait for, or delay, a scrape window.

---

## Conventions

### TypeScript

- **ES2022, NodeNext, strict mode.** ESM only — `"type": "module"` in
  `package.json`. Use `.js` extensions on relative imports (NodeNext requirement).
- **Two tsconfigs**: `tsconfig.json` builds `src/` for shipping;
  `tsconfig.scrapers.json` extends it with `noEmit: true` and adds
  `scrapers/`, `tests/`, `vitest.config.ts` for type-checking only.
  `npm run typecheck:all` is the gate that catches scraper-side type errors.
- Don't add new packages without checking they're tree-shakeable and
  Node-compatible. The published `npx japan-travel-mcp` binary needs to start
  in <1 s on warm cache.

### Tests

- **Vitest, Node environment, `tests/**/*.test.ts`** (`vitest.config.ts`).
- Coverage targets `src/**/*.ts` and `scrapers/lib/**/*.ts`. Orchestrators
  (`daily.ts`, `pilot.ts`, etc.) and source fetchers are integration-level
  and not currently unit-tested — fixtures live in `tests/fixtures/`.
- HF download path is exercised against a stubbed `fetch` — tests run **fully
  offline**, no `HF_TOKEN` required.
- Bug-first when fixing: write a failing test first, then fix.

### Quality observability (`docs/quality/`)

A semi-automated LLM-judge harness lives under `docs/quality/`:
- `build_v3_prompts.py` / `build_v4data_prompts.py` — generate prompts from a test corpus
- `aggregate_v3.py` / `aggregate_v3_multijudge.py` / `aggregate_v4data*.py` — aggregate judge scores
- `auto_loop.sh` — iteration runner
- `DELTA_iter*.md` — per-iteration deltas (Iter54 baseline → current)

When tuning ranking, retrieval, or filter logic, run an iteration before/after
and commit the DELTA so the change is reviewable against the rubric.

### Commits & PRs

- **Don't add commit trailers identifying AI agents as co-authors** in this repo.
- Commit style is short, prefix-emoji + scope:
  `✨ DMO URL discovery via Claude API (Haiku 4.5 + strict 'official' prompt)`,
  `🧹 DMO data hygiene: 12 manual URLs + isolate 201 contaminated plans`,
  `🐛 burst-scrape: rebuild-embeddings prefetches HF data first`.
  Match the existing style.
- See [`CONTRIBUTING.md`](CONTRIBUTING.md): the bar for merging is intentionally
  low for data PRs — accuracy + public source + helpful coverage.

### Editorial discipline when adding tools

If you add a new MCP tool, it must satisfy the Editorial Policy:

1. Trace every record back to an official source registered in `DATA_SOURCES.md`.
2. Don't bake editorial taste into ranking or filtering.
3. Default to comprehensive output; let the LLM client narrow it.
4. If translations exist, use the requested `lang`; otherwise return original
   Japanese with a `translation_meta` marker (see `get_local_specialty` for
   the pattern).
5. Decide whether the tool needs intent-classifier preprocessing or should be
   added to `SKIP_INTENT_TOOLS` in `src/index.ts`.

---

## Automation (`.github/workflows/`)

Times are JST. The cron lines are UTC, so a 19:00–23:59 UTC slot lands on the next JST day.

| Workflow | Trigger | Purpose |
|---|---|---|
| `steady-scrape.yml` | 4 daily windows (23:30 / 03:15 / 07:30 / 19:00 JST) + manual | MUNI + R3 channels: `daily.ts` (overdue-first muni picker), then `r3_refresh.ts` (day-of-week rotation; `jma_volcano` every day), then `coverage_check.ts`. Commits state, syncs to HF. Group `scrape`. |
| `burst-scrape.yml` | manual + PR label `burst-required` | Full re-scrape across 6 batches (3-1 … 3-6); `shallow` (~4-6h) or `full` (~12h) mode. Group `scrape`. |
| `wd-foundation.yml` | monthly cron (2nd 05:00 JST) + manual (`legs=` runs a subset) | WD-FOUNDATION + GLOSSARY + WIKIPEDIA-ABSTRACT channels: Wikidata SPARQL, OSM Overpass, Wikipedia REST, hotel matcher. Group `wd-foundation`. |
| `mlit-tagengo-continue.yml` | hourly (`23 * * * *`) | Looks at the latest `wd-foundation` run; when it succeeded and nothing is running, starts another `mlit-tagengo` leg while the 観光庁 多言語解説文 build (#53) has pending entries and the last run made progress, then the places and images legs. A schedule, because `workflow_run` does not fire for runs dispatched with GITHUB_TOKEN. |
| `dmo-refresh.yml` | cron 2nd + 16th 04:00 JST + manual | DMO channel (`fetch_dmo` / `fetch_dmo_plans`, each skipped when recent). Group `dmo`. |
| `campground-refresh.yml` | monthly cron (9th 05:00 JST) + manual | LODGING channel: compiled list import (#47), official-page status pass (soft `DEADLINE_MINUTES`), official-page crawl (#45), place context (#46). Group `campground`. |
| `translations-refresh.yml` | after any completed `wd-foundation` run + monthly cron (6th 05:00 JST) + manual | Incremental 17-language names via the Anthropic Batch API. Descriptions run only on manual dispatch (`passes=both` or `descriptions`): by principle they are not translated automatically; inputs prefetched from HF, so a cancelled upstream run does not stall it. Group `translations`. |
| `embeddings-rebuild.yml` | after a successful `wd-foundation` run + weekly cron (Mon 06:00 JST) + manual | Incremental rebuild of `embeddings/spots.*`: vectors are reused for unchanged passages, `EMBED_FULL=1` forces a full build. Group `embeddings`. |
| `freshness-audit.yml` | weekly cron (Mon 08:00 JST) + manual | Reads HF file dates and sizes against the cadence table in `scrapers/quality/freshness_audit.py`; fails when a monitored file is stale or truncated ("workflow green but data frozen"). |
| `auto-fix-on-failure.yml` | `workflow_run` failure of steady-scrape / dmo-refresh / wd-foundation / embeddings-rebuild / translate + manual replay | Pulls the failed step logs, asks Claude for a diagnosis; mechanical fixes land on main, the rest opens a PR or only posts to Slack (see `scripts/auto_fix.py`). |
| `translate.yml` | manual only | Anthropic Batch API pass for attraction names missing English. The scheduled path is `translations-refresh.yml`. |
| `ci.yml` | push to main + every PR | Build, type-check, vitest. |
| `validate-data-sources.yml` | PR touching `scrapers/` / `DATA_SOURCES.md` / workflows + manual | Runs `validate:data-sources` — the SSOT gate. |
| `no-internal-leakage.yml` | push + every PR | Server-side run of `.githooks/_scan.sh`; cannot be bypassed with `--no-verify`. |
| `pii-guard.yml` | push + every PR | Scans the tracked tree for personal data patterns. |
| `selection-eval.yml` | manual only | Tool-selection eval: does an LLM pick the right MCP tool for a travel query. Needs `ANTHROPIC_API_KEY`. |
| `hf-remove-residue.yml` | manual only | Lists sync conflict copies (`name 2.json`) and backups (`*.bak`, `*.bak_*`) on the HF dataset; with `apply=true` deletes them in one commit (`scrapers/hf/delete_residue.py`). Uploads only add or replace, so nothing else removes them. |
| `publish.yml` | git tag `v*` (or manual dry-run) | Publishes to npm with provenance. Bump via `npm version <part> && git push --follow-tags`. |

**Required secrets**: `HF_TOKEN`, `ANTHROPIC_API_KEY`, `SLACK_WEBHOOK_URL`,
`NPM_TOKEN` (publish only). The HF token is required only while the dataset
is private — once public it's optional.

When changing a workflow, read [`docs/automation/AUTOMATION_DESIGN.md`](docs/automation/AUTOMATION_DESIGN.md)
first — it documents the steady/burst split, the SLA reasoning, and the
shared-state schema in `data/_state/scrape_state.json`.

---

## Where to look for…

| Question | File |
|---|---|
| Which fetcher feeds which output, and on what cadence | [`DATA_SOURCES.md`](DATA_SOURCES.md) |
| Why we have multiple data sources per municipality | [`docs/decisions/0001-multi-source-tourism-data.md`](docs/decisions/0001-multi-source-tourism-data.md) |
| Editorial line on "hidden gems" / curation | [`docs/EDITORIAL_POLICY.md`](docs/EDITORIAL_POLICY.md) |
| Crawling rules / robots.txt stance | [`DATA_POLICY.md`](DATA_POLICY.md) |
| How steady vs burst differ; SLA / scrape-state schema | [`docs/automation/AUTOMATION_DESIGN.md`](docs/automation/AUTOMATION_DESIGN.md) |
| Per-channel PR checklist | [`.github/pull_request_template.md`](.github/pull_request_template.md) |
| Coverage gaps per prefecture × topic | `docs/quality/GAP_ANALYSIS.md` (regenerated by `quality:report`) |
| Quality benchmark + LLM-judge iterations | `docs/quality/DELTA_iter*.md`, `docs/quality/TEST_*.md` |
| Burst batching playbook (which prefectures in which batch) | `docs/batches/README.md` |
| HF dataset card content | [`scrapers/hf/dataset_card.md`](scrapers/hf/dataset_card.md) |
| HF Space landing page | [`scrapers/hf/SPACE_README.md`](scrapers/hf/SPACE_README.md) |
| User-facing setup (MCP clients, dataset download) | [`README.md`](README.md) |
| How to add a hotel / muni / source | [`CONTRIBUTING.md`](CONTRIBUTING.md) |
