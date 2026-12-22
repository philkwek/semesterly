import {
  defineLanguageFacet,
  ensureSyntaxTree,
  languageDataProp,
  Language,
  syntaxTree,
} from "@codemirror/language";
import {
  type EditorState,
  type Extension,
  type Range,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import { GFM, parser } from "@lezer/markdown";

type Tree = ReturnType<typeof syntaxTree>;
type SyntaxNode = ReturnType<Tree["resolveInner"]>;
type Doc = EditorState["doc"];
type Line = ReturnType<Doc["lineAt"]>;

const markdownData = defineLanguageFacet();

export const markdownLanguage = new Language(
  markdownData,
  parser.configure([
    GFM,
    {
      props: [
        languageDataProp.add((type) =>
          type.isTop ? markdownData : undefined,
        ),
      ],
    },
  ]),
  [],
  "markdown",
);

const LINK_CLASS =
  "rounded-sm font-medium text-accent underline decoration-accent/50 underline-offset-2 transition-colors hover:decoration-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface break-words";
const STRONG_CLASS = "font-semibold text-text";
const EMPHASIS_CLASS = "italic";
const STRIKETHROUGH_CLASS = "text-text-muted line-through";
const INLINE_CODE_CLASS =
  "rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.85em] text-text ring-1 ring-hairline";
const QUOTE_CLASS =
  "cm-md-quote border-l-2 border-border-strong text-text-muted";
const ORDERED_MARK_CLASS = "text-text-muted";
const CODE_LINE_CLASS =
  "cm-md-code font-mono text-[13px] leading-5 text-text bg-surface-2";
const INDENTED_CODE_LINE_CLASS = "font-mono text-[13px] leading-5 text-text";
const TABLE_LINE_CLASS = "font-mono text-[13px] leading-5";
const UNDERLINE_CLASS = "text-text-muted";
const CHECKBOX_CLASS =
  "mr-2 h-4 w-4 shrink-0 translate-y-[1px] cursor-pointer align-baseline disabled:cursor-default disabled:opacity-60";

const HEADING_CLASSES = [
  "",
  "font-note-display text-[19px] leading-tight text-text",
  "font-note-display text-[17px] leading-tight text-text",
  "font-note-display text-[15px] leading-snug text-text",
  "text-[14px] font-semibold leading-snug text-text",
  "text-[14px] font-semibold leading-snug text-text",
  "text-[14px] font-semibold leading-snug text-text",
];

class BulletWidget extends WidgetType {
  readonly columns: number;

  constructor(columns: number) {
    super();
    this.columns = columns;
  }

  eq(other: WidgetType): boolean {
    return other instanceof BulletWidget && other.columns === this.columns;
  }

  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "inline-block indent-0 pl-[0.25ch]";
    span.style.width = `${this.columns}ch`;
    span.textContent = "•";
    return span;
  }
}

class HorizontalRuleWidget extends WidgetType {
  eq(other: WidgetType): boolean {
    return other instanceof HorizontalRuleWidget;
  }

  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "inline-block h-px w-full bg-hairline align-middle";
    return span;
  }
}

class CheckboxWidget extends WidgetType {
  readonly markerPos: number;
  readonly checked: boolean;

  constructor(markerPos: number, checked: boolean) {
    super();
    this.markerPos = markerPos;
    this.checked = checked;
  }

  eq(other: WidgetType): boolean {
    return (
      other instanceof CheckboxWidget &&
      other.markerPos === this.markerPos &&
      other.checked === this.checked
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = this.checked;
    input.setAttribute(
      "aria-label",
      this.checked ? "Mark as not done" : "Mark as done",
    );
    input.className = CHECKBOX_CLASS;
    input.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    input.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      view.dispatch({
        changes: {
          from: this.markerPos,
          to: this.markerPos + 1,
          insert: this.checked ? " " : "x",
        },
        userEvent: "input",
      });
    });
    return input;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

const HORIZONTAL_RULE_WIDGET = new HorizontalRuleWidget();

function childNamed(node: SyntaxNode, name: string): SyntaxNode | null {
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name === name) return child;
  }
  return null;
}

function childrenNamed(node: SyntaxNode, name: string): SyntaxNode[] {
  const result: SyntaxNode[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name === name) result.push(child);
  }
  return result;
}

function ancestorNamed(node: SyntaxNode, name: string): SyntaxNode | null {
  let parent = node.parent;
  while (parent) {
    if (parent.name === name) return parent;
    parent = parent.parent;
  }
  return null;
}

function findTaskNode(listItem: SyntaxNode): SyntaxNode | null {
  return childNamed(listItem, "Task");
}

function normalizeLinkUrl(raw: string): string | null {
  let url = raw.trim();
  if (url.startsWith("<") && url.endsWith(">")) {
    url = url.slice(1, -1).trim();
  }
  url = url.replace(/\\([\\`*_{}\[\]()#+\-.!<>])/g, "$1");
  if (!url) return null;

  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(url);
  if (scheme) {
    const name = scheme[1].toLowerCase();
    if (name !== "http" && name !== "https" && name !== "mailto") {
      return null;
    }
    return url;
  }
  if (/^www\./i.test(url)) return `https://${url}`;
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(url)) return `mailto:${url}`;
  return url;
}

function linkUrlAt(state: EditorState, pos: number): string | null {
  const tree =
    ensureSyntaxTree(state, Math.min(state.doc.length, pos + 1), 50) ??
    syntaxTree(state);
  let node: SyntaxNode | null = tree.resolveInner(pos, -1);
  while (node) {
    if (node.name === "Link" || node.name === "Image") {
      const urlNode = childNamed(node, "URL");
      if (!urlNode) return null;
      return normalizeLinkUrl(state.doc.sliceString(urlNode.from, urlNode.to));
    }
    if (node.name === "Autolink") {
      const urlNode = childNamed(node, "URL");
      if (urlNode) {
        return normalizeLinkUrl(
          state.doc.sliceString(urlNode.from, urlNode.to),
        );
      }
      return normalizeLinkUrl(state.doc.sliceString(node.from, node.to));
    }
    if (node.name === "URL") {
      const parent = node.parent;
      if (
        !parent ||
        (parent.name !== "Link" &&
          parent.name !== "Image" &&
          parent.name !== "Autolink")
      ) {
        if (parent?.name === "LinkReference") return null;
        return normalizeLinkUrl(
          state.doc.sliceString(node.from, node.to),
        );
      }
    }
    node = node.parent;
  }
  return null;
}

/** Checkbox plus its right margin (h-4 w-4 mr-2). */
const CHECKBOX_WIDTH = 24;

function columnCount(text: string): number {
  let columns = 0;
  for (const char of text) columns += char === "\t" ? 4 : 1;
  return columns;
}

interface LineInfo {
  classes: Set<string>;
  indentCh: number | null;
  indentPx: number;
  quote: boolean;
}

export function buildLivePreview(
  state: EditorState,
  ranges: readonly { from: number; to: number }[],
  focused: boolean,
): DecorationSet {
  const doc = state.doc;
  const inDoc = ranges
    .map((range) => {
      const from = Math.max(0, Math.min(range.from, doc.length));
      const to = Math.max(0, Math.min(range.to, doc.length));
      return { from, to };
    })
    .filter((range) => range.to >= range.from);

  if (inDoc.length === 0) return Decoration.none;

  const upto = inDoc.reduce((max, range) => Math.max(max, range.to), 0);
  const tree = ensureSyntaxTree(state, upto, 50) ?? syntaxTree(state);
  const decorations: Range<Decoration>[] = [];
  const lineInfo = new Map<number, LineInfo>();
  const seen = new Set<string>();
  const skipped = new Set<string>();

  function isVisible(from: number, to: number): boolean {
    return inDoc.some(
      (range) => range.from <= to && range.to >= from,
    );
  }

  function touches(from: number, to: number): boolean {
    for (const selection of state.selection.ranges) {
      if (selection.from <= to && selection.to >= from) return true;
    }
    return false;
  }

  function lineActive(line: Line): boolean {
    return focused && touches(line.from, line.to);
  }

  function addMark(from: number, to: number, className: string): void {
    if (from >= to) return;
    decorations.push(Decoration.mark({ class: className }).range(from, to));
  }

  function addReplace(from: number, to: number, widget?: WidgetType): void {
    if (from >= to) return;
    const text = doc.sliceString(from, to);
    if (text.includes("\n") || text.includes("\r")) return;
    const spec = widget ? { widget } : {};
    decorations.push(Decoration.replace(spec).range(from, to));
  }

  function addHide(from: number, to: number): void {
    if (from >= to) return;
    let line = doc.lineAt(from);
    let pos = from;
    while (pos < to && line.number <= doc.lines) {
      const end = Math.min(to, line.to);
      if (end > pos && !lineActive(line)) {
        addReplace(pos, end);
      }
      if (end >= to || line.number >= doc.lines) break;
      line = doc.line(line.number + 1);
      pos = line.from;
    }
  }

  function getLineInfo(lineFrom: number): LineInfo {
    let info = lineInfo.get(lineFrom);
    if (!info) {
      info = { classes: new Set(), indentCh: null, indentPx: 0, quote: false };
      lineInfo.set(lineFrom, info);
    }
    return info;
  }

  function addLineClass(lineFrom: number, classNames: string): void {
    const info = getLineInfo(lineFrom);
    for (const token of classNames.split(/\s+/)) {
      if (token) info.classes.add(token);
    }
  }

  function lastLineOf(from: number, to: number): Line {
    const end = Math.max(from, Math.min(doc.length, to > from ? to - 1 : from));
    return doc.lineAt(end);
  }

  function skipBlanks(from: number, to: number): number {
    let pos = from;
    while (pos < to && /[ \t]/.test(doc.sliceString(pos, pos + 1))) pos += 1;
    return pos;
  }

  function hideQuoteMark(mark: SyntaxNode): void {
    const line = doc.lineAt(mark.from);
    let end = mark.to;
    if (end < line.to) {
      const next = doc.sliceString(end, end + 1);
      if (next === " " || next === "\t") end += 1;
    }
    addHide(mark.from, end);
  }

  function hideQuoteMarksInside(node: SyntaxNode): void {
    for (const mark of childrenNamed(node, "QuoteMark")) {
      hideQuoteMark(mark);
    }
  }

  function styleBlockLines(
    from: number,
    to: number,
    className: string,
    extraFirst = "",
    extraLast = "",
  ): void {
    if (doc.length === 0) return;
    const start = doc.lineAt(Math.min(from, doc.length));
    const end = lastLineOf(from, to);
    for (let n = start.number; n <= end.number; n += 1) {
      const line = doc.line(n);
      if (!isVisible(line.from, line.to)) continue;
      addLineClass(line.from, className);
      if (extraFirst && n === start.number) {
        addLineClass(line.from, extraFirst);
      }
      if (extraLast && n === end.number) {
        addLineClass(line.from, extraLast);
      }
    }
  }

  function visit(node: SyntaxNode): boolean | void {
    const name = node.name;

    if (name === "ATXHeading1" || name === "ATXHeading2" || name === "ATXHeading3" ||
        name === "ATXHeading4" || name === "ATXHeading5" || name === "ATXHeading6") {
      const level = Number(name.slice("ATXHeading".length));
      const line = doc.lineAt(node.from);
      if (isVisible(line.from, line.to)) {
        addLineClass(line.from, HEADING_CLASSES[level] ?? HEADING_CLASSES[4]);
      }
      const marks = childrenNamed(node, "HeaderMark");
      if (marks.length > 0) {
        const open = marks[0];
        let openEnd = open.to;
        if (openEnd < line.to) {
          const next = doc.sliceString(openEnd, openEnd + 1);
          if (next === " " || next === "\t") openEnd += 1;
        }
        addHide(open.from, openEnd);
        if (marks.length > 1) {
          const close = marks[marks.length - 1];
          if (close.from >= openEnd) addHide(close.from, node.to);
        }
      }
      return undefined;
    }

    if (name === "SetextHeading1" || name === "SetextHeading2") {
      const level = name === "SetextHeading1" ? 1 : 2;
      const line = doc.lineAt(node.from);
      if (isVisible(line.from, line.to)) {
        addLineClass(line.from, HEADING_CLASSES[level]);
      }
      const underline = childNamed(node, "HeaderMark");
      if (underline && isVisible(underline.from, underline.to)) {
        addMark(underline.from, underline.to, UNDERLINE_CLASS);
        addLineClass(doc.lineAt(underline.from).from, UNDERLINE_CLASS);
      }
      return undefined;
    }

    if (name === "StrongEmphasis" || name === "Emphasis") {
      const marks = childrenNamed(node, "EmphasisMark");
      const className =
        name === "StrongEmphasis" ? STRONG_CLASS : EMPHASIS_CLASS;
      if (marks.length >= 2) {
        const open = marks[0];
        const close = marks[marks.length - 1];
        addMark(open.to, close.from, className);
        addHide(open.from, open.to);
        addHide(close.from, close.to);
      } else {
        addMark(node.from, node.to, className);
      }
      return undefined;
    }

    if (name === "Strikethrough") {
      const marks = childrenNamed(node, "StrikethroughMark");
      if (marks.length >= 2) {
        const open = marks[0];
        const close = marks[marks.length - 1];
        addMark(open.to, close.from, STRIKETHROUGH_CLASS);
        addHide(open.from, open.to);
        addHide(close.from, close.to);
      } else {
        addMark(node.from, node.to, STRIKETHROUGH_CLASS);
      }
      return undefined;
    }

    if (name === "InlineCode") {
      const marks = childrenNamed(node, "CodeMark");
      if (marks.length >= 2) {
        addMark(marks[0].to, marks[marks.length - 1].from, INLINE_CODE_CLASS);
        for (const mark of marks) addHide(mark.from, mark.to);
      } else {
        addMark(node.from, node.to, INLINE_CODE_CLASS);
      }
      return false;
    }

    if (name === "Link" || name === "Image") {
      const urlNode = childNamed(node, "URL");
      const marks = childrenNamed(node, "LinkMark");
      if (!urlNode && marks.length < 4) return false;
      if (marks.length >= 2) {
        const open = marks[0];
        const closeLabel = marks[1];
        addMark(open.to, closeLabel.from, LINK_CLASS);
        addHide(open.from, open.to);
        addHide(closeLabel.from, node.to);
      } else {
        addMark(node.from, node.to, LINK_CLASS);
      }
      return undefined;
    }

    if (name === "Autolink") {
      const urlNode = childNamed(node, "URL");
      const marks = childrenNamed(node, "LinkMark");
      if (urlNode) {
        addMark(urlNode.from, urlNode.to, LINK_CLASS);
      } else if (marks.length >= 2) {
        addMark(marks[0].to, marks[marks.length - 1].from, LINK_CLASS);
      }
      for (const mark of marks) addHide(mark.from, mark.to);
      return false;
    }

    if (name === "URL") {
      const parent = node.parent;
      if (
        parent &&
        (parent.name === "Link" ||
          parent.name === "Image" ||
          parent.name === "Autolink")
      ) {
        return false;
      }
      if (parent?.name === "LinkReference") return false;
      addMark(node.from, node.to, LINK_CLASS);
      return false;
    }

    if (name === "LinkReference") {
      return false;
    }

    if (name === "ListItem") {
      const listMark = childNamed(node, "ListMark");
      if (listMark) {
        const line = doc.lineAt(listMark.from);
        if (isVisible(line.from, line.to)) {
          const before = doc.sliceString(line.from, listMark.from);
          const quoteLength = /^(?:[ \t]*>[ \t]?)*/.exec(before)?.[0].length ?? 0;
          const lead = before.slice(quoteLength);
          const boxFrom =
            lead.trim() === "" ? line.from + quoteLength : listMark.from;
          const hasTask = findTaskNode(node) !== null;
          const markEnd = skipBlanks(listMark.to, line.to);
          const marker = doc.sliceString(listMark.from, listMark.to);
          // A checkbox or bullet widget covers the marker itself.
          const hasWidget =
            hasTask || (/^[-*+]$/.test(marker) && !lineActive(line));
          const boxTo = hasWidget ? listMark.from : markEnd;
          const boxWidth = columnCount(doc.sliceString(boxFrom, boxTo));
          const width = hasTask
            ? boxWidth
            : columnCount(doc.sliceString(boxFrom, markEnd));
          if (boxTo > boxFrom) {
            // A fixed width keeps wrapped lines aligned with the item text.
            decorations.push(
              Decoration.mark({
                class: "inline-block whitespace-pre indent-0",
                attributes: { style: `width: ${boxWidth}ch` },
              }).range(boxFrom, boxTo),
            );
          }
          const info = getLineInfo(line.from);
          info.indentCh = (info.indentCh ?? 0) + width;
          if (hasTask) info.indentPx += CHECKBOX_WIDTH;
          addLineClass(line.from, "leading-6");
        }
      }
      return undefined;
    }

    if (name === "ListMark") {
      const parent = node.parent;
      const listItem = parent?.name === "ListItem" ? parent : null;
      const task = listItem ? findTaskNode(listItem) : null;
      if (!task) {
        const marker = doc.sliceString(node.from, node.to);
        if (/^[-*+]$/.test(marker)) {
          const line = doc.lineAt(node.from);
          if (!lineActive(line)) {
            const end = skipBlanks(node.to, line.to);
            const columns = columnCount(doc.sliceString(node.from, end));
            addReplace(node.from, end, new BulletWidget(columns));
          }
        } else {
          addMark(node.from, node.to, ORDERED_MARK_CLASS);
        }
      }
      return false;
    }

    if (name === "Task") {
      const listItem = ancestorNamed(node, "ListItem");
      const listMark = listItem ? childNamed(listItem, "ListMark") : null;
      const taskMarker = childNamed(node, "TaskMarker");
      if (listItem && listMark && taskMarker) {
        const line = doc.lineAt(taskMarker.from);
        const markerTouched =
          focused &&
          state.selection.ranges.some(
            (selection) =>
              selection.from < taskMarker.to &&
              selection.to > listMark.from,
          );
        if (
          !markerTouched &&
          listMark.from >= line.from &&
          taskMarker.to <= line.to &&
          listMark.from < taskMarker.to
        ) {
          const markerChar = doc.sliceString(
            taskMarker.from + 1,
            taskMarker.from + 2,
          );
          const checked = markerChar !== " " && markerChar !== "";
          addReplace(
            listMark.from,
            skipBlanks(taskMarker.to, line.to),
            new CheckboxWidget(taskMarker.from + 1, checked),
          );
        }
      }
      return undefined;
    }

    if (name === "QuoteMark") {
      hideQuoteMark(node);
      return false;
    }

    if (name === "Blockquote") {
      if (doc.length > 0) {
        const start = doc.lineAt(Math.min(node.from, doc.length));
        const end = lastLineOf(node.from, node.to);
        for (let n = start.number; n <= end.number; n += 1) {
          const line = doc.line(n);
          if (!isVisible(line.from, line.to)) continue;
          addLineClass(line.from, QUOTE_CLASS);
          getLineInfo(line.from).quote = true;
        }
      }
      return undefined;
    }

    if (name === "FencedCode") {
      if (doc.length > 0) {
        const start = doc.lineAt(Math.min(node.from, doc.length));
        const end = lastLineOf(node.from, node.to);
        const blockActive = focused && touches(start.from, end.to);
        const fenceStarts = new Map<number, number>();
        for (const mark of childrenNamed(node, "CodeMark")) {
          const lineFrom = doc.lineAt(mark.from).from;
          if (!fenceStarts.has(lineFrom)) fenceStarts.set(lineFrom, mark.from);
        }
        for (let n = start.number; n <= end.number; n += 1) {
          const line = doc.line(n);
          if (!isVisible(line.from, line.to)) continue;
          addLineClass(line.from, CODE_LINE_CLASS);
          if (n === start.number) addLineClass(line.from, "rounded-t-xl");
          if (n === end.number) addLineClass(line.from, "rounded-b-xl");
          const fenceStart = fenceStarts.get(line.from);
          if (
            !blockActive &&
            fenceStart !== undefined &&
            fenceStart < line.to
          ) {
            addReplace(fenceStart, line.to);
          }
        }
        hideQuoteMarksInside(node);
      }
      return false;
    }

    if (name === "CodeBlock") {
      styleBlockLines(node.from, node.to, INDENTED_CODE_LINE_CLASS);
      hideQuoteMarksInside(node);
      return false;
    }

    if (name === "Table") {
      let end = node.to;
      for (let child = node.firstChild; child; child = child.nextSibling) {
        end = Math.max(end, child.to);
      }
      styleBlockLines(node.from, end, TABLE_LINE_CLASS);
      return false;
    }

    if (name === "HorizontalRule") {
      const line = doc.lineAt(node.from);
      if (!lineActive(line)) {
        addReplace(node.from, node.to, HORIZONTAL_RULE_WIDGET);
      }
      return false;
    }

    if (name === "Escape") {
      if (node.to > node.from) addHide(node.from, node.from + 1);
      return false;
    }

    return undefined;
  }

  for (const range of inDoc) {
    tree.iterate({
      from: range.from,
      to: range.to,
      enter(ref) {
        const node = ref.node;
        const key = `${node.type.id}:${node.from}:${node.to}`;
        if (seen.has(key)) {
          return skipped.has(key) ? false : undefined;
        }
        seen.add(key);
        const result = visit(node);
        if (result === false) skipped.add(key);
        return result;
      },
    });
  }

  for (const [lineFrom, info] of lineInfo) {
    const classes = [...info.classes].join(" ");
    let style: string | undefined;
    if (info.indentCh !== null) {
      const indent = `${info.indentCh}ch + ${info.indentPx}px`;
      const padding = info.quote ? `0.75rem + ${indent}` : indent;
      style = `padding-left: calc(${padding}); text-indent: calc(-1 * (${indent}));`;
    }
    if (!classes && !style) continue;
    const spec: { class?: string; attributes?: { style: string } } = {};
    if (classes) spec.class = classes;
    if (style) spec.attributes = { style };
    decorations.push(Decoration.line(spec).range(lineFrom));
  }

  return decorations.length > 0
    ? Decoration.set(decorations, true)
    : Decoration.none;
}

const livePreviewPlugin = ViewPlugin.define(
  (view) => {
    let lastTree = syntaxTree(view.state);
    const plugin = {
      decorations: buildLivePreview(
        view.state,
        view.visibleRanges,
        view.hasFocus,
      ),
      update(update: ViewUpdate) {
        const tree = syntaxTree(update.state);
        const treeChanged = tree !== lastTree;
        if (
          update.docChanged ||
          update.selectionSet ||
          update.viewportChanged ||
          update.focusChanged ||
          treeChanged
        ) {
          lastTree = tree;
          plugin.decorations = buildLivePreview(
            update.state,
            update.view.visibleRanges,
            update.view.hasFocus,
          );
        }
      },
    };
    return plugin;
  },
  {
    decorations: (plugin) => plugin.decorations,
    eventHandlers: {
      click(event, view) {
        if (!event.metaKey && !event.ctrlKey) return false;
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (pos == null) return false;
        const url = linkUrlAt(view.state, pos);
        if (!url) return false;
        event.preventDefault();
        window.open(url, "_blank", "noopener,noreferrer");
        return true;
      },
    },
  },
);

// CodeMirror's own line padding outranks utility classes, so these live in a theme.
const livePreviewTheme = EditorView.theme({
  ".cm-line.cm-md-quote": { paddingLeft: "0.75rem" },
  ".cm-line.cm-md-code": { paddingLeft: "0.75rem", paddingRight: "0.75rem" },
});

export function livePreview(): Extension {
  return [markdownLanguage, livePreviewPlugin, livePreviewTheme];
}
