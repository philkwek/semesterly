// Small, dependency-free HTML -> plain text helper used to normalise Canvas
// assignment descriptions before they reach the browser.

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  copy: "©",
  reg: "®",
  trade: "™",
  bull: "•",
  middot: "·",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (match, rawEntity: string) => {
    if (rawEntity.startsWith("#")) {
      const isHex = rawEntity[1] === "x" || rawEntity[1] === "X";
      const digits = isHex ? rawEntity.slice(2) : rawEntity.slice(1);
      const codePoint = Number.parseInt(digits, isHex ? 16 : 10);
      if (
        !Number.isFinite(codePoint) ||
        codePoint < 0 ||
        codePoint > 0x10ffff ||
        (codePoint >= 0xd800 && codePoint <= 0xdfff)
      ) {
        return match;
      }
      try {
        return String.fromCodePoint(codePoint);
      } catch {
        return match;
      }
    }
    const named = NAMED_ENTITIES[rawEntity.toLowerCase()];
    return named ?? match;
  });
}

const BLOCK_TAG_NAMES =
  "p|div|section|article|header|footer|main|aside|h[1-6]|tr|blockquote|pre|ul|ol|table|figure|figcaption";

/**
 * Convert a fragment of HTML into clean plain text.
 *
 * - strips comments, <script>, <style> and all other tags
 * - converts <br> and block boundaries to newlines, <li> to "• " bullets
 * - decodes common named and numeric entities
 * - collapses blank lines and trims
 * - truncates to at most `maxLen` characters (including the trailing "…")
 */
export function htmlToText(html: string | null | undefined, maxLen = 2000): string {
  if (typeof html !== "string" || html.length === 0) return "";

  let text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<\/li\s*>/gi, "\n")
    .replace(new RegExp(`<\\/?(?:${BLOCK_TAG_NAMES})\\b[^>]*>`, "gi"), "\n")
    .replace(/<\/?(?:td|th)\b[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, "");

  text = decodeEntities(text);
  text = text.replace(/\r\n?/g, "\n");
  // Collapse runs of spaces/tabs while preserving newlines.
  text = text.replace(/[^\S\n]+/g, " ");

  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  text = lines.join("\n");

  const limit = Math.max(0, Math.floor(maxLen));
  if (limit === 0 || text.length === 0) return "";
  if (text.length > limit) {
    if (limit === 1) return "…";
    text = `${text.slice(0, limit - 1).trimEnd()}…`;
  }
  return text;
}
