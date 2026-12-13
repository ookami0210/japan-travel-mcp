/**
 * Script normalisation for the `zh` name layer.
 *
 * `zh` in this dataset means Simplified Chinese. Names reach it from three
 * places that do not agree on script: Chinese Wikipedia sitelinks (often
 * Traditional), the translation model (which tends to copy the Japanese
 * string when the characters look shared), and earlier runs. Japanese
 * shinjitai such as 観 / 覚 / 沢 are neither Simplified nor Traditional.
 *
 * `toSimplifiedZh` is a deterministic character conversion (no API calls):
 * OpenCC Japanese → Traditional → Simplified, then a short supplement for
 * forms OpenCC leaves behind. It never touches kana; a name that still holds
 * kana needs a real translation and is detected with `containsKana`.
 */

// @ts-ignore opencc-js ships no bundled types
import * as OpenCC from "opencc-js";

const jpToCn: (s: string) => string = OpenCC.Converter({ from: "jp", to: "cn" });
const tToCn: (s: string) => string = OpenCC.Converter({ from: "t", to: "cn" });

/**
 * Characters the two OpenCC passes leave in a non-Simplified form. Two kinds:
 * Japanese forms OpenCC has no entry for (戸, 氷, 姫 …) and older variants its
 * Japanese → Traditional step produces (郎 → 郞, 研 → 硏 …) that the
 * Traditional → Simplified step then does not fold back.
 *
 * Deliberately short. Characters that Chinese writes the same way in Japanese
 * place names (埼, 潟, 栃, 堺, 畑, 峠, 辻, 榊 …) are not here.
 */
const SUPPLEMENT: Record<string, string> = {
  戸: "户",
  氷: "冰",
  姫: "姬",
  嶋: "岛",
  冨: "富",
  舎: "舍",
  窓: "窗",
  隣: "邻",
  讃: "赞",
  渕: "渊",
  脇: "胁",
  呉: "吴",
  壷: "壶",
  倶: "俱",
  剱: "剑",
  劔: "剑",
  澁: "涩",
  躰: "体",
  鵞: "鹅",
  礒: "矶",
  萠: "萌",
  郞: "郎",
  鄕: "乡",
  竝: "并",
  筿: "筱",
  硏: "研",
  緖: "绪",
  衞: "卫",
  鑛: "矿",
  甁: "瓶",
  愼: "慎",
  襃: "褒",
};

const SUPPLEMENT_RE = new RegExp(`[${Object.keys(SUPPLEMENT).join("")}]`, "g");

/** Convert a Chinese name to Simplified characters. Idempotent. */
export function toSimplifiedZh(name: string): string {
  return tToCn(jpToCn(name)).replace(SUPPLEMENT_RE, (ch) => SUPPLEMENT[ch]);
}

// Hiragana and katakana letters, including small ヶ / ヵ and the iteration
// marks. The middle dot (・) and the long-vowel mark (ー) alone do not count:
// neither is a letter, and both appear in otherwise Chinese strings.
const KANA_RE = /[ぁ-ゖゝ-ゟァ-ヺヽ-ヿ]/;

/** True when the string still holds Japanese kana. */
export function containsKana(name: string): boolean {
  return KANA_RE.test(name);
}

export interface ZhPriorState {
  /** `zh` value from the previous output, if any. */
  zh: string | null | undefined;
  /** Where that value came from (`sources.zh`). */
  source: string | undefined;
  /** Set once a kana retry has been spent on this row. */
  kanaRetried: boolean;
}

/**
 * Should a previously stored `zh` name go back to the model?
 *
 * Yes when it holds kana, did not come from a Wikipedia sitelink (those are
 * taken as published), and has not been retried before. The `kanaRetried`
 * mark makes this a one-off: a name the model returns with kana a second
 * time is kept, not queued on every run.
 */
export function needsZhKanaRetry(prior: ZhPriorState): boolean {
  if (!prior.zh || prior.kanaRetried) return false;
  if (prior.source === "wikipedia_sitelinks") return false;
  return containsKana(prior.zh);
}
