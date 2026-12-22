/**
 * One-line plain-text excerpt of a markdown body, for note list rows.
 * Strips markdown syntax, collapses whitespace and truncates with an ellipsis.
 */
export function noteExcerpt(body: string, maxLength = 140): string {
  if (!body || maxLength <= 0) return "";

  let text = body.replace(/\r\n?/g, "\n");

  // Protect markdown backslash escapes so they stay literal text.
  const escapes: string[] = [];
  text = text.replace(/\\([\\`*_{}\[\]()#+\-.!>~|])/g, (_match, char: string) => {
    const token = `\uE000${escapes.length}\uE001`;
    escapes.push(char);
    return token;
  });

  // Fenced code delimiters: keep the code text, drop the fences.
  text = text.replace(/^[ \t]*(?:`{3,}|~{3,})[^\n]*$/gm, " ");

  // Blockquote markers (including nested quotes).
  text = text.replace(/^[ \t]{0,3}(?:>[ \t]?)+/gm, "");

  // Heading markers, list markers, task checkboxes and horizontal rules.
  text = text.replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, "");
  text = text.replace(/^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+/gm, "");
  text = text.replace(/^[ \t]*\[[ xX]\](?:[ \t]+|$)/gm, "");
  text = text.replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, " ");

  // Table separator rows and cell pipes.
  text = text.replace(
    /^[ \t]*\|?[ \t]*:?-{2,}:?[ \t]*(?:\|[ \t]*:?-{2,}:?[ \t]*)*\|?[ \t]*$/gm,
    " ",
  );
  text = text.replace(/\|/g, " ");

  // Links and images keep their readable label.
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  text = text.replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1");

  // Inline emphasis, strikethrough and code.
  text = text.replace(/`+([^`]*)`+/g, "$1");
  text = text.replace(/~~([^~]+)~~/g, "$1");
  text = text.replace(/\*\*\*([^*]+)\*\*\*/g, "$1");
  text = text.replace(/\*\*([^*]+)\*\*/g, "$1");
  text = text.replace(/\*([^*\n]+)\*/g, "$1");
  text = text.replace(/___([^_]+)___/g, "$1");
  text = text.replace(/__([^_]+)__/g, "$1");
  text = text.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,;:!?])/g, "$1$2");

  // Raw HTML tags.
  text = text.replace(/<[^>]+>/g, " ");

  // Restore escaped characters and collapse whitespace.
  text = text.replace(/\uE000(\d+)\uE001/g, (_match, index: string) => {
    return escapes[Number(index)] ?? "";
  });
  text = text.replace(/\s+/g, " ").trim();
  if (text === "") return "";
  if (text.length <= maxLength) return text;

  const cut = text.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(" ");
  const kept = lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${kept.trimEnd()}…`;
}
