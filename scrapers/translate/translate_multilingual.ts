/**
 * Phase 4: Fill 17-language gaps for tourism entity names using Claude Sonnet 4.6
 * via the Anthropic Batch API (50% cost savings).
 *
 * Strategy:
 *   1. Layer 1 (gold): wikipedia_multilingual.json titles → use directly.
 *   2. Layer 2 (canonical seed): seed_canonical.json + mlit_canonical.json as
 *      cached system prompt — defines house style.
 *   3. Layer 3 (AI): Sonnet 4.6 fills any (qid, lang) pair Wikipedia doesn't
 *      cover. ONE request per entry asks for ALL missing languages at once
 *      (drastically reduces request count and exploits prompt cache).
 *
 * Inputs:
 *   data/glossary/wikipedia_multilingual.json (Phase 3 output)
 *   data/_state/wikidata_attractions.json (entity context)
 *   data/glossary/seed_canonical.json (style rules)
 *   data/glossary/mlit_canonical.json (200+ canonical jp/en/zh/ko terms)
 *
 * Outputs:
 *   data/translations/multilingual_complete.jsonl (final 17-lang dataset)
 *   data/_state/translation_batch_multilingual.json (batch ID for resume)
 *
 * Incremental across runs: languages already present from a previous run's
 * output are reused, so only genuinely-missing (qid, lang) pairs are sent to
 * the model. On a mature corpus a re-run costs ~$0; cost tracks the delta.
 *
 * Run:
 *   ANTHROPIC_API_KEY=... npx tsx scrapers/translate/translate_multilingual.ts
 *
 * Resume (after batch ID exists):
 *   ANTHROPIC_API_KEY=... RESUME=1 npx tsx scrapers/translate/translate_multilingual.ts
 *
 * Dry run (estimate request count + cost without submitting):
 *   DRY_RUN=1 npx tsx scrapers/translate/translate_multilingual.ts
 */

import Anthropic from "@anthropic-ai/sdk";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { enforceSpendGuard } from "../lib/spend_guard.js";

import {
  containsKana,
  needsZhKanaRetry,
  toSimplifiedZh,
} from "./lib/zh_script.js";

const ROOT = new URL("../../", import.meta.url);
const WP_MULTI_PATH = new URL(
  "data/glossary/wikipedia_multilingual.json",
  ROOT,
);
const ATTRACTIONS_PATH = new URL(
  "data/_state/wikidata_attractions.json",
  ROOT,
);
const SEED_GLOSSARY_PATH = new URL("data/glossary/seed_canonical.json", ROOT);
const MLIT_GLOSSARY_PATH = new URL("data/glossary/mlit_canonical.json", ROOT);
const OUTPUT_JSONL = new URL(
  "data/translations/multilingual_complete.jsonl",
  ROOT,
);
const BATCH_STATE = new URL(
  "data/_state/translation_batch_multilingual.json",
  ROOT,
);

const MODEL = "claude-sonnet-4-6";

// 16 non-Japanese target languages (ja is the source).
const TARGET_LANGUAGES = [
  "en",
  "zh",
  "ko",
  "fr",
  "es",
  "de",
  "it",
  "pt",
  "ru",
  "th",
  "vi",
  "id",
  "ms",
  "ar",
  "hi",
  "tl",
] as const;

const LANGUAGE_DESCRIPTIONS: Record<(typeof TARGET_LANGUAGES)[number], string> =
  {
    en: "English (American spelling). Use established Wikipedia-style names if known (e.g. 'Itsukushima Shrine', 'Mount Fuji'). Apply suffix glossary rules.",
    zh: "Chinese (Simplified characters only, modern PRC convention). Write every character in its Simplified form (観 → 观, 沢 → 泽, 縣 → 县); do not copy Japanese or Traditional forms. Never output hiragana or katakana: drop a linking ヶ / ケ / ノ (関ヶ原 → 关原, 霞ヶ関 → 霞关), write の as 之 or drop it as Chinese usage prefers (天の川 → 天之川), translate common nouns (滝 → 瀑布, 湯 → 温泉 where it means a hot spring), and transliterate katakana loanwords into Chinese characters (サント・ドミンゴ教会 → 圣多明我教堂).",
    ko: "Korean (Hangul). Use Korean transliteration of the Japanese reading (e.g. '이쓰쿠시마 신사' for 厳島神社).",
    fr: "French. Translate generic suffixes (Castle/Shrine/Temple) to French equivalents (château/sanctuaire/temple). Keep proper-noun stems romanized in modified Hepburn.",
    es: "Spanish. Same pattern as French — translate suffixes (castillo/santuario/templo), keep proper-noun stems romanized.",
    de: "German. Translate suffixes (Burg/Schrein/Tempel), keep proper-noun stems romanized.",
    it: "Italian. Translate suffixes (castello/santuario/tempio), keep proper-noun stems romanized.",
    pt: "Portuguese. Translate suffixes (castelo/santuário/templo), keep proper-noun stems romanized.",
    ru: "Russian (Cyrillic). Transliterate proper-noun stems using standard Russian Hepburn equivalents. Translate suffixes (Замок/Святилище/Храм).",
    th: "Thai. Transliterate proper-noun stems into Thai script. Translate suffixes (ปราสาท/ศาลเจ้า/วัด).",
    vi: "Vietnamese. Use Vietnamese suffix translations (Lâu đài/Đền/Chùa). Transliterate or use established Vietnamese names.",
    id: "Indonesian. Use Indonesian suffix translations (Kastil/Kuil Shinto/Kuil Buddha). Transliterate proper-noun stems.",
    ms: "Malay. Same approach as Indonesian (Istana/Kuil Shinto/Kuil Buddha).",
    ar: "Arabic. Transliterate to Arabic script. Translate suffixes (قلعة/مزار/معبد).",
    hi: "Hindi (Devanagari). Transliterate proper-noun stems. Translate suffixes (किला/श्राइन/मंदिर).",
    tl: "Tagalog/Filipino. Use English loanwords for suffixes (Castle/Shrine/Temple), transliterate proper-noun stems.",
  };

interface MultilingualPair {
  qid: string;
  titles: Record<string, string | null>;
  urls: Record<string, string | null>;
}

interface Attraction {
  qid: string;
  name_ja: string | null;
  name_en?: string | null;
  name_ko?: string | null;
  prefecture_code: string;
  admin_name: string | null;
  types: string[];
  [key: string]: unknown;
}

interface ToTranslate {
  qid: string;
  name_ja: string;
  context: string;
  missing_langs: string[];
  existing: Record<string, string>;
}

// ──────────────────────────────────────────────────────────────────────
// Load inputs

async function loadWikipediaMultilingual(): Promise<MultilingualPair[]> {
  const raw = JSON.parse(
    await readFile(fileURLToPath(WP_MULTI_PATH), "utf8"),
  ) as { pairs: MultilingualPair[] };
  return raw.pairs;
}

async function loadAttractions(): Promise<Map<string, Attraction>> {
  const raw = JSON.parse(
    await readFile(fileURLToPath(ATTRACTIONS_PATH), "utf8"),
  ) as { attractions: Attraction[] };
  const map = new Map<string, Attraction>();
  for (const a of raw.attractions) map.set(a.qid, a);
  return map;
}

async function loadGlossaries(): Promise<string> {
  const seed = await readFile(fileURLToPath(SEED_GLOSSARY_PATH), "utf8");
  const mlit = await readFile(fileURLToPath(MLIT_GLOSSARY_PATH), "utf8");
  return `# Seed Canonical Glossary (project house style)\n\n${seed}\n\n# MLIT Canonical Glossary (Japan Tourism Agency official terms)\n\n${mlit}`;
}

interface PriorRow {
  translations: Record<string, string | null>;
  sources: Record<string, string>;
  /** A kana retry was already spent on this row's zh name. */
  zhKanaRetried: boolean;
}

/** A stored zh name that holds kana and has not been retried yet. */
function zhNeedsRetry(priorRow: PriorRow | undefined): boolean {
  if (!priorRow) return false;
  return needsZhKanaRetry({
    zh: priorRow.translations?.zh,
    source: priorRow.sources?.zh,
    kanaRetried: priorRow.zhKanaRetried,
  });
}

/**
 * Load the previous run's output so we don't re-translate languages we already
 * have. Without this the script re-derives every (qid, lang) pair from scratch
 * each run, re-spending on names it already filled. Returns an empty map on
 * first run (file absent).
 */
async function loadExistingMultilingual(): Promise<Map<string, PriorRow>> {
  const map = new Map<string, PriorRow>();
  const path = fileURLToPath(OUTPUT_JSONL);
  if (!existsSync(path)) return map;
  const text = await readFile(path, "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const r = JSON.parse(trimmed) as {
        qid: string;
        translations?: Record<string, string | null>;
        sources?: Record<string, string>;
        zh_kana_retried?: boolean;
      };
      if (r.qid) {
        map.set(r.qid, {
          translations: r.translations ?? {},
          sources: r.sources ?? {},
          zhKanaRetried: r.zh_kana_retried === true,
        });
      }
    } catch {
      /* skip malformed line */
    }
  }
  return map;
}

// ──────────────────────────────────────────────────────────────────────
// Select what to translate

/**
 * Wikidata labels the master already holds, used before asking the model.
 * Only en and ko: the master's zh label can be either script, and the
 * output must be Simplified Chinese.
 */
const LABEL_LANGS = ["en", "ko"] as const;

function wikidataLabel(a: Attraction | undefined, lang: string): string | null {
  if (!a || !(LABEL_LANGS as readonly string[]).includes(lang)) return null;
  const v = a[`name_${lang}`];
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function selectForTranslation(
  pairs: MultilingualPair[],
  attractions: Map<string, Attraction>,
  prior: Map<string, PriorRow>,
): ToTranslate[] {
  const out: ToTranslate[] = [];
  for (const p of pairs) {
    const ja = p.titles.ja;
    if (!ja) continue; // need a Japanese anchor
    // The sitelink file can be older than the master; an item the master no
    // longer holds is not served, so its name is not worth translating.
    const a = attractions.get(p.qid);
    if (!a) continue;

    const priorRow = prior.get(p.qid);
    const existing: Record<string, string> = { ja };
    const missing: string[] = [];
    for (const lang of TARGET_LANGUAGES) {
      if (p.titles[lang]) {
        existing[lang] = p.titles[lang]!; // from Wikipedia sitelinks
      } else if (lang === "zh" && zhNeedsRetry(priorRow)) {
        // The stored zh name still holds kana: ask again, once, and do not
        // show the model the old value as an anchor.
        missing.push(lang);
      } else if (priorRow?.translations?.[lang]) {
        existing[lang] = priorRow.translations[lang]!; // already filled last run
      } else if (wikidataLabel(a, lang)) {
        existing[lang] = wikidataLabel(a, lang)!; // Wikidata label, no AI needed
      } else {
        missing.push(lang);
      }
    }
    if (missing.length === 0) continue; // fully covered (sitelinks + prior run + labels)

    const context = [a.admin_name, a.prefecture_code].filter(Boolean).join(", ");

    out.push({
      qid: p.qid,
      name_ja: ja,
      context,
      missing_langs: missing,
      existing,
    });
  }
  return out;
}

// ──────────────────────────────────────────────────────────────────────
// Build batch requests

function buildSystemPrompt(glossariesJson: string): string {
  return `You are an expert translator specializing in Japanese tourism and cultural entity names. Your job is to translate Japanese names of tourist attractions, temples, shrines, castles, parks, museums, and natural landmarks into multiple target languages — consistent, defensible, and travel-industry usable.

# Translation principles

You MUST follow the canonical glossaries below. When a Japanese term appears in the glossary, use the rule specified — do not invent alternative translations.

When translating a proper noun (e.g. 鶴ヶ城):
1. Apply the suffix rule (城 → Castle, 寺 → Temple, etc.) per the target language.
2. Romanize the proper-noun stem using modified Hepburn (鶴ヶ → Tsuruga, NOT Crane). Do NOT translate the stem literally.
3. Combine per the language convention: "Tsuruga Castle" (en), "Château de Tsuruga" (fr), "츠루가 성" (ko), etc.
4. If a well-known established name in the target language exists (e.g. Mount Fuji, 富士山 in zh), use it.
5. If you are NOT confident about the romanization or established name, do your best with modified Hepburn — never refuse.

# Per-language style guidance

You will be told which languages to translate into. Apply these per-language conventions:

${Object.entries(LANGUAGE_DESCRIPTIONS)
  .map(([lang, desc]) => `- **${lang}**: ${desc}`)
  .join("\n")}

# Output format

You will receive ONE entity per request along with a list of target languages.
Return the translations by calling the save_names tool — one field per
requested target language (the language code is the field name). Fill ONLY the
requested target languages; do not add extra languages.

# Canonical Glossaries

${glossariesJson}
`;
}

// Flat schema (one top-level field per language), mirroring
// translate_descriptions.ts's save_descriptions tool, which never parse-fails.
// A nested `translations` object here caused Sonnet 4.6 to leave the nested
// map unfilled on ~5/6 entities (stop_reason=tool_use, translations invalid).
// All languages are optional because each entity only fills its missing subset.
const SAVE_NAMES_TOOL: Anthropic.Tool = {
  name: "save_names",
  description:
    "Save the translated entity name — one field per requested target language. Omit languages you were not asked to fill.",
  input_schema: {
    type: "object",
    properties: Object.fromEntries(
      TARGET_LANGUAGES.map((l) => [
        l,
        { type: "string", description: `Entity name in ${l}.` },
      ]),
    ),
  },
};

function buildBatchRequest(
  item: ToTranslate,
  systemPrompt: string,
): {
  custom_id: string;
  params: Anthropic.Messages.MessageCreateParamsNonStreaming;
} {
  const existingHints = Object.entries(item.existing)
    .map(([lang, name]) => `  ${lang}: ${name}`)
    .join("\n");
  return {
    custom_id: item.qid,
    params: {
      model: MODEL,
      // Structured output via forced tool use — the model returns a validated
      // JSON object in tool_use.input, so there is no free-text JSON to parse
      // (mirrors translate_descriptions.ts, which never parse-fails). Headroom
      // for a full set of token-dense (zh/ko/th/ar/hi) names.
      max_tokens: 8192,
      tools: [SAVE_NAMES_TOOL],
      tool_choice: { type: "tool", name: "save_names" },
      system: [
        {
          type: "text",
          text: systemPrompt,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [
        {
          role: "user",
          content: `Translate this Japanese tourism entity name into the target languages.

Entity:
  qid: ${item.qid}
  name_ja: ${item.name_ja}
  context: ${item.context || "(none)"}

Already known in these languages (use as anchor for consistency, do not re-translate):
${existingHints || "  (none)"}

Target languages to fill: ${item.missing_langs.join(", ")}

Provide the requested languages by calling the save_names tool.`,
        },
      ],
    },
  };
}

// ──────────────────────────────────────────────────────────────────────
// Submit + poll
//
// Anthropic Message Batches API caps individual batch requests at 256MB
// of payload. With our ~33KB system prompt per request, we stay safe under
// 5000 requests per batch (~165MB). Larger jobs are split across multiple
// batches and processed in parallel.

const CHUNK_SIZE = 5000;

async function submitChunkedBatches(
  client: Anthropic,
  requests: ReturnType<typeof buildBatchRequest>[],
): Promise<string[]> {
  const batchIds: string[] = [];
  for (let i = 0; i < requests.length; i += CHUNK_SIZE) {
    const chunk = requests.slice(i, i + CHUNK_SIZE);
    const chunkIndex = Math.floor(i / CHUNK_SIZE) + 1;
    const totalChunks = Math.ceil(requests.length / CHUNK_SIZE);
    process.stderr.write(
      `[translate-multi] submitting chunk ${chunkIndex}/${totalChunks} with ${chunk.length} requests...\n`,
    );
    const batch = await client.messages.batches.create({
      requests:
        chunk as Anthropic.Messages.Batches.BatchCreateParams["requests"],
    });
    process.stderr.write(
      `[translate-multi]   chunk ${chunkIndex} batch id: ${batch.id}\n`,
    );
    batchIds.push(batch.id);
  }

  await writeFile(
    fileURLToPath(BATCH_STATE),
    JSON.stringify(
      {
        batch_ids: batchIds,
        submitted_at: new Date().toISOString(),
        request_count: requests.length,
        chunk_size: CHUNK_SIZE,
        target_languages: TARGET_LANGUAGES,
      },
      null,
      2,
    ),
    "utf8",
  );
  return batchIds;
}

async function pollAllUntilDone(
  client: Anthropic,
  batchIds: string[],
): Promise<void> {
  const remaining = new Set(batchIds);
  while (remaining.size > 0) {
    const lines: string[] = [];
    let totalProcessing = 0,
      totalSucceeded = 0,
      totalErrored = 0;
    for (const batchId of [...remaining]) {
      const r = await client.messages.batches.retrieve(batchId);
      totalProcessing += r.request_counts.processing;
      totalSucceeded += r.request_counts.succeeded;
      totalErrored += r.request_counts.errored;
      lines.push(
        `  ${batchId}: ${r.processing_status} (proc=${r.request_counts.processing} ok=${r.request_counts.succeeded} err=${r.request_counts.errored})`,
      );
      if (r.processing_status === "ended") remaining.delete(batchId);
    }
    process.stderr.write(
      `[translate-multi] aggregate proc=${totalProcessing} ok=${totalSucceeded} err=${totalErrored}\n${lines.join("\n")}\n`,
    );
    if (remaining.size === 0) return;
    await new Promise((r) => setTimeout(r, 60_000));
  }
}

// ──────────────────────────────────────────────────────────────────────
// Process results

interface TranslationResult {
  qid: string;
  translations: Record<string, string>;
}

async function processResults(
  client: Anthropic,
  batchId: string,
): Promise<TranslationResult[]> {
  const out: TranslationResult[] = [];
  let succeeded = 0,
    errored = 0,
    parseFailed = 0;
  for await (const r of await client.messages.batches.results(batchId)) {
    if (r.result.type !== "succeeded") {
      errored += 1;
      continue;
    }
    const msg = r.result.message;
    const content = msg.content;
    const toolUse = content.find(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
    );
    if (!toolUse) {
      parseFailed += 1;
      process.stderr.write(
        `[translate-multi] FAIL ${r.custom_id}: no tool_use; stop=${msg.stop_reason}; blocks=${content.map((b) => b.type).join(",")}\n`,
      );
      continue;
    }
    // Languages are top-level fields on the tool input (flat schema).
    const raw = toolUse.input as Record<string, unknown>;
    const translations: Record<string, string> = {};
    for (const [lang, val] of Object.entries(raw)) {
      if (typeof val === "string" && val.trim()) translations[lang] = val.trim();
    }
    if (Object.keys(translations).length === 0) {
      parseFailed += 1;
      process.stderr.write(
        `[translate-multi] FAIL ${r.custom_id}: empty names; stop=${msg.stop_reason}; input_keys=${Object.keys(raw).join(",")}\n`,
      );
      continue;
    }
    out.push({ qid: r.custom_id, translations }); // trust custom_id over model echo
    succeeded += 1;
  }
  process.stderr.write(
    `[translate-multi] results: succeeded=${succeeded}, errored=${errored}, parse_failed=${parseFailed}\n`,
  );
  return out;
}

// ──────────────────────────────────────────────────────────────────────
// Write back

async function writeBack(
  selectedItems: ToTranslate[],
  pairs: MultilingualPair[],
  results: TranslationResult[],
  prior: Map<string, PriorRow>,
  attractions: Map<string, Attraction>,
): Promise<void> {
  const aiByQid = new Map<string, TranslationResult>();
  for (const r of results) aiByQid.set(r.qid, r);
  const itemByQid = new Map<string, ToTranslate>();
  for (const it of selectedItems) itemByQid.set(it.qid, it);

  const pairByQid = new Map<string, MultilingualPair>();
  for (const p of pairs) pairByQid.set(p.qid, p);

  const lines: string[] = [];
  let aiFilledCount = 0;
  let wpOnlyCount = 0;
  let zhNormalized = 0;
  let zhKanaLeft = 0;
  for (const p of pairs) {
    if (!p.titles.ja) continue;
    const ai = aiByQid.get(p.qid);
    const priorRow = prior.get(p.qid);
    const merged: Record<string, string | null> = { ja: p.titles.ja };
    const sources: Record<string, string> = { ja: "wikipedia_sitelinks" };
    for (const lang of TARGET_LANGUAGES) {
      if (p.titles[lang]) {
        merged[lang] = p.titles[lang];
        sources[lang] = "wikipedia_sitelinks";
      } else if (ai?.translations?.[lang]) {
        merged[lang] = ai.translations[lang];
        sources[lang] = "ai_translated";
      } else if (priorRow?.translations?.[lang]) {
        // Preserve a language filled by an earlier run (else it would be lost
        // and have to be re-translated, defeating the incremental selection).
        merged[lang] = priorRow.translations[lang];
        sources[lang] = priorRow.sources?.[lang] ?? "ai_translated";
      } else if (wikidataLabel(attractions.get(p.qid), lang)) {
        merged[lang] = wikidataLabel(attractions.get(p.qid), lang);
        sources[lang] = "wikidata_label";
      } else {
        merged[lang] = null;
      }
    }
    if (ai) aiFilledCount++;
    else wpOnlyCount++;

    // zh is Simplified Chinese whatever the name came from. The conversion
    // is deterministic and idempotent, so it runs on every row, every run.
    if (merged.zh) {
      const simplified = toSimplifiedZh(merged.zh);
      if (simplified !== merged.zh) {
        merged.zh = simplified;
        sources.zh = "script_normalized";
        zhNormalized++;
      }
      if (containsKana(simplified)) zhKanaLeft++;
    }
    // One retry per row: mark it once this run got an answer for a zh name
    // that was queued because of kana, and keep the mark afterwards.
    const retriedNow =
      zhNeedsRetry(priorRow) && Boolean(ai?.translations?.zh);
    const zhKanaRetried = priorRow?.zhKanaRetried === true || retriedNow;

    lines.push(
      JSON.stringify({
        qid: p.qid,
        translations: merged,
        sources,
        domain: "japan_tourism_attraction",
        ...(zhKanaRetried ? { zh_kana_retried: true } : {}),
      }),
    );
  }

  await mkdir(dirname(fileURLToPath(OUTPUT_JSONL)), { recursive: true });
  await writeFile(fileURLToPath(OUTPUT_JSONL), lines.join("\n") + "\n", "utf8");
  process.stderr.write(
    `[translate-multi] multilingual_complete.jsonl: ${lines.length} rows (ai=${aiFilledCount}, wp_only=${wpOnlyCount})\n` +
      `[translate-multi] zh script: ${zhNormalized} names converted to Simplified this run, ${zhKanaLeft} still hold kana\n`,
  );
}

// ──────────────────────────────────────────────────────────────────────
// Main

async function main(): Promise<void> {
  const isDryRun = process.env.DRY_RUN === "1";
  const isResume = process.env.RESUME === "1";
  if (!isDryRun && !process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY environment variable is required");
  }

  const pairs = await loadWikipediaMultilingual();
  const attractions = await loadAttractions();
  const prior = await loadExistingMultilingual();
  const items = selectForTranslation(pairs, attractions, prior);

  // Coverage report (pre)
  const totalPairs = pairs.filter((p) => p.titles.ja).length;
  const fullyCovered = totalPairs - items.length;
  const totalMissingPairs = items.reduce(
    (s, it) => s + it.missing_langs.length,
    0,
  );
  process.stderr.write(
    `[translate-multi] entries with name_ja: ${totalPairs}\n` +
      `[translate-multi] already fully covered (17 langs): ${fullyCovered}\n` +
      `[translate-multi] need AI translation: ${items.length} entries, ${totalMissingPairs} (qid, lang) pairs\n`,
  );

  // Cost estimate
  const estimatedInputTokensPerReq = 4500;
  const estimatedOutputTokensPerReq = 200;
  const cacheEffectivenessRatio = 0.05; // assume 95% cache hit on system prompt
  const estimatedTotalInputTokens =
    items.length * estimatedInputTokensPerReq * cacheEffectivenessRatio;
  const estimatedTotalOutputTokens =
    items.length * estimatedOutputTokensPerReq;
  const inputUsd =
    (estimatedTotalInputTokens / 1_000_000) * 1.5 * 0.5; // batch discount
  const outputUsd =
    (estimatedTotalOutputTokens / 1_000_000) * 7.5 * 0.5;
  const totalUsd = inputUsd + outputUsd;
  process.stderr.write(
    `[translate-multi] est. cost (Sonnet 4.6 batch): input $${inputUsd.toFixed(2)} + output $${outputUsd.toFixed(2)} = $${totalUsd.toFixed(2)}\n`,
  );

  if (isDryRun) {
    process.stderr.write("[translate-multi] DRY_RUN=1 — exiting\n");
    return;
  }

  if (items.length === 0) {
    process.stderr.write(
      "[translate-multi] nothing to translate — writing pass-through output\n",
    );
    await writeBack([], pairs, [], prior, attractions);
    return;
  }

  // Circuit breaker: the mature corpus needs only a handful of new names per
  // run — a large AI batch means the prior output was not restored on the
  // runner, not a genuine surge. Resume runs skip it (spend already made).
  if (!isResume) {
    const capLimit = parseInt(process.env.AI_LIMIT ?? "0", 10);
    const planned =
      capLimit > 0 ? Math.min(items.length, capLimit) : items.length;
    await enforceSpendGuard({
      label: "translate-multi",
      planned,
      estUsd: null,
      capEnv: "NAMES_SPEND_GUARD_MAX",
      defaultCap: 1000,
    });
  }

  const client = new Anthropic();

  let batchIds: string[];
  if (isResume && existsSync(fileURLToPath(BATCH_STATE))) {
    const st = JSON.parse(
      await readFile(fileURLToPath(BATCH_STATE), "utf8"),
    ) as { batch_ids?: string[]; batch_id?: string };
    batchIds = st.batch_ids ?? (st.batch_id ? [st.batch_id] : []);
    if (batchIds.length === 0) {
      throw new Error("RESUME=1 but no batch_ids found in state file");
    }
    process.stderr.write(
      `[translate-multi] resuming ${batchIds.length} batch(es): ${batchIds.join(", ")}\n`,
    );
  } else {
    const glossaries = await loadGlossaries();
    const systemPrompt = buildSystemPrompt(glossaries);

    const limit = parseInt(process.env.AI_LIMIT ?? "0", 10);
    const target = limit > 0 ? items.slice(0, limit) : items;
    process.stderr.write(
      `[translate-multi] sending ${target.length} requests to Batch API (chunked)\n`,
    );

    const requests = target.map((item) =>
      buildBatchRequest(item, systemPrompt),
    );
    batchIds = await submitChunkedBatches(client, requests);
  }

  await pollAllUntilDone(client, batchIds);

  // Aggregate results from all batches
  const allResults: TranslationResult[] = [];
  for (const batchId of batchIds) {
    process.stderr.write(
      `[translate-multi] retrieving results for ${batchId}...\n`,
    );
    const partial = await processResults(client, batchId);
    allResults.push(...partial);
  }
  process.stderr.write(
    `[translate-multi] aggregated ${allResults.length} translation results across ${batchIds.length} batch(es)\n`,
  );
  await writeBack(items, pairs, allResults, prior, attractions);
  process.stderr.write("[translate-multi] done\n");
}

main().catch((err) => {
  console.error("[translate-multi] FAILED:", err);
  process.exit(1);
});
