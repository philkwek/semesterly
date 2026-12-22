import { EditorSelection, EditorState } from "@codemirror/state";
import type { DecorationSet, EditorView } from "@codemirror/view";
import { describe, expect, it, vi } from "vitest";
import {
  buildLivePreview,
  livePreview,
  markdownLanguage,
} from "./livePreview";

interface WidgetLike {
  constructor: { name: string };
  markerPos?: number;
  checked?: boolean;
  toDOM?: (view: EditorView) => FakeElement;
}

interface FakeEvent {
  preventDefault(): void;
  stopPropagation(): void;
}

interface FakeElement {
  type: string;
  checked: boolean;
  className: string;
  listeners: Map<string, (event: FakeEvent) => void>;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  addEventListener(name: string, handler: (event: FakeEvent) => void): void;
}

interface Deco {
  from: number;
  to: number;
  text: string;
  kind: "line" | "mark" | "replace";
  className?: string;
  style?: string;
  widget?: WidgetLike;
}

type SelectionInput =
  | number
  | { anchor: number; head?: number }
  | EditorSelection;

function collect(state: EditorState, set: DecorationSet): Deco[] {
  const out: Deco[] = [];
  set.between(0, state.doc.length, (from, to, value) => {
    const spec = value.spec as {
      class?: string;
      attributes?: Record<string, string>;
      widget?: WidgetLike;
    };
    const text = state.doc.sliceString(from, to);
    let kind: Deco["kind"];
    if (from === to) kind = "line";
    else if (spec.class) kind = "mark";
    else kind = "replace";
    out.push({
      from,
      to,
      text,
      kind,
      className: spec.class,
      style: spec.attributes?.style,
      widget: spec.widget,
    });
  });
  return out;
}

function render(
  doc: string,
  options: {
    selection?: SelectionInput;
    focused?: boolean;
    ranges?: readonly { from: number; to: number }[];
  } = {},
) {
  const selection =
    typeof options.selection === "number"
      ? { anchor: options.selection, head: options.selection }
      : options.selection ?? { anchor: doc.length };
  const state = EditorState.create({
    doc,
    selection,
    extensions: [markdownLanguage],
  });
  const ranges = options.ranges ?? [{ from: 0, to: state.doc.length }];
  const focused = options.focused ?? true;
  const set = buildLivePreview(state, ranges, focused);
  const decos = collect(state, set);
  for (const deco of decos) {
    if (deco.kind === "replace") {
      expect(deco.text).not.toMatch(/[\r\n]/);
    }
  }
  return { state, decos, set };
}

function lineDecos(decos: Deco[]): Deco[] {
  return decos.filter((deco) => deco.kind === "line");
}

function lineDecoAt(state: EditorState, decos: Deco[], pos: number): Deco | undefined {
  const from = state.doc.lineAt(pos).from;
  return decos.find((deco) => deco.kind === "line" && deco.from === from);
}

function marks(decos: Deco[]): Deco[] {
  return decos.filter((deco) => deco.kind === "mark");
}

function hidden(decos: Deco[]): Deco[] {
  return decos.filter((deco) => deco.kind === "replace" && !deco.widget);
}

function widgets(decos: Deco[]): Deco[] {
  return decos.filter((deco) => deco.kind === "replace" && deco.widget);
}

function fakeInputFactory() {
  const elements: FakeElement[] = [];
  const createElement = () => {
    const listeners = new Map<string, (event: FakeEvent) => void>();
    const attrs = new Map<string, string>();
    const element: FakeElement = {
      type: "",
      checked: false,
      className: "",
      listeners,
      getAttribute(name: string) {
        return attrs.get(name) ?? null;
      },
      setAttribute(name: string, value: string) {
        attrs.set(name, value);
      },
      addEventListener(name: string, handler: (event: FakeEvent) => void) {
        listeners.set(name, handler);
      },
    };
    elements.push(element);
    return element;
  };
  return { elements, createElement };
}

describe("markdownLanguage", () => {
  it("parses GFM and marks the Document as the language root", () => {
    const state = EditorState.create({
      doc: "# Title\n\n~~gone~~",
      extensions: [markdownLanguage],
    });
    expect(markdownLanguage.data).toBeDefined();
    expect(markdownLanguage.name).toBe("markdown");
    expect(markdownLanguage.isActiveAt(state, 0)).toBe(true);
  });
});

describe("headings", () => {
  it("styles ATX headings and hides markers on inactive lines", () => {
    const doc = "# Title ##\n\nplain";
    const { state, decos } = render(doc);
    const line = state.doc.line(1);
    const deco = lineDecoAt(state, decos, 0);
    expect(deco?.className).toContain("font-note-display");
    expect(deco?.className).toContain("text-[19px]");
    expect(deco?.className).toContain("text-text");
    expect(hidden(decos).map((d) => d.text)).toEqual(["# ", "##"]);
    expect(deco?.from).toBe(line.from);
  });

  it("keeps the source visible on the active heading line", () => {
    const { decos } = render("# Title ##\n\nplain", { selection: 3 });
    expect(hidden(decos)).toHaveLength(0);
    const lineDeco = decos.find((d) => d.kind === "line");
    expect(lineDeco?.className).toContain("font-note-display");
  });

  it("styles heading levels 1-6 with h4 styling for 4-6", () => {
    const expected = [
      "text-[19px]",
      "text-[17px]",
      "text-[15px]",
      "text-[14px]",
      "text-[14px]",
      "text-[14px]",
    ];
    for (let level = 1; level <= 6; level += 1) {
      const doc = `${"#".repeat(level)} H${level}\n\nplain`;
      const { decos } = render(doc);
      const line = decos.find((d) => d.kind === "line");
      expect(line?.className).toContain(expected[level - 1]);
      if (level >= 4) {
        expect(line?.className).toContain("font-semibold");
      } else {
        expect(line?.className).toContain("font-note-display");
      }
      expect(hidden(decos).map((d) => d.text)[0]).toBe(
        `${"#".repeat(level)} `,
      );
    }
  });

  it("styles setext headings and keeps the underline muted", () => {
    const { state, decos } = render("Title\n===\n\nplain");
    const line = lineDecoAt(state, decos, 0);
    expect(line?.className).toContain("font-note-display");
    expect(line?.className).toContain("text-[19px]");
    const underline = marks(decos).find((d) => d.text === "===");
    expect(underline?.className).toContain("text-text-muted");
    expect(hidden(decos)).toHaveLength(0);
  });
});

describe("inline styling", () => {
  it("styles strong, emphasis, strikethrough and inline code and hides markers when inactive", () => {
    const doc = "**bold** *em* ~~del~~ `code`\n\nplain";
    const { decos } = render(doc);
    const byText = new Map(marks(decos).map((d) => [d.text, d.className]));
    expect(byText.get("bold")).toContain("font-semibold");
    expect(byText.get("em")).toContain("italic");
    expect(byText.get("del")).toContain("line-through");
    expect(byText.get("code")).toContain("font-mono");
    expect(byText.get("code")).toContain("bg-surface-2");
    expect(hidden(decos).map((d) => d.text)).toEqual([
      "**",
      "**",
      "*",
      "*",
      "~~",
      "~~",
      "`",
      "`",
    ]);
  });

  it("shows markers on the active line but keeps styling", () => {
    const doc = "**bold** *em* ~~del~~ `code`\n\nplain";
    const { decos } = render(doc, { selection: 3 });
    expect(hidden(decos)).toHaveLength(0);
    const byText = new Map(marks(decos).map((d) => [d.text, d.className]));
    expect(byText.get("bold")).toContain("font-semibold");
    expect(byText.get("code")).toContain("font-mono");
  });

  it("does not parse markdown inside inline code", () => {
    const doc = "`a **b**`\n\nplain";
    const { decos } = render(doc);
    const codeMarks = marks(decos);
    expect(codeMarks).toHaveLength(1);
    expect(codeMarks[0].text).toBe("a **b**");
    expect(codeMarks[0].className).toContain("font-mono");
    expect(codeMarks.some((d) => d.className?.includes("font-semibold"))).toBe(
      false,
    );
    expect(hidden(decos).map((d) => d.text)).toEqual(["`", "`"]);
  });

  it("hides backslashes for escapes on inactive lines", () => {
    const doc = "\\*not em\\*\n\nplain";
    const { decos } = render(doc);
    expect(hidden(decos).map((d) => d.text)).toEqual(["\\", "\\"]);
    expect(marks(decos)).toHaveLength(0);
    const active = render(doc, { selection: 0 });
    expect(hidden(active.decos)).toHaveLength(0);
  });
});

describe("links", () => {
  const doc = [
    '[label](https://example.com "title")',
    "<https://auto.example>",
    "https://bare.example",
    "![alt](img.png)",
    "[ref][id]",
    "[id]: /target",
    "",
    "plain",
  ].join("\n");

  it("styles labels and URLs and hides link syntax on inactive lines", () => {
    const { state, decos } = render(doc);
    const linkMarks = marks(decos).filter((d) =>
      d.className?.includes("text-accent"),
    );
    expect(linkMarks.map((d) => d.text)).toEqual([
      "label",
      "https://auto.example",
      "https://bare.example",
      "alt",
    ]);
    expect(hidden(decos).map((d) => d.text)).toEqual([
      "[",
      '](https://example.com "title")',
      "<",
      ">",
      "![",
      "](img.png)",
    ]);
    const refLine = state.doc.line(5);
    const idLine = state.doc.line(6);
    expect(
      decos.some(
        (d) =>
          d.kind !== "line" &&
          d.from >= refLine.from &&
          d.to <= idLine.to &&
          (d.from >= refLine.from && d.to <= refLine.to),
      ),
    ).toBe(false);
  });

  it("shows link source on the active line while still styling the label", () => {
    const { decos } = render(doc, { selection: 2 });
    expect(
      hidden(decos).some(
        (d) => d.text === '](https://example.com "title")',
      ),
    ).toBe(false);
    expect(hidden(decos).some((d) => d.text === "[")).toBe(false);
    const linkMarks = marks(decos).filter((d) =>
      d.className?.includes("text-accent"),
    );
    expect(linkMarks[0].text).toBe("label");
  });
});

describe("lists", () => {
  it("replaces bullet markers with a bullet widget and mutes ordered markers", () => {
    const doc = "- item\n* star\n1. one\n  - nested\n\nplain";
    const { state, decos } = render(doc);
    const bulletWidgets = widgets(decos);
    expect(bulletWidgets.map((d) => d.widget?.constructor.name)).toEqual([
      "BulletWidget",
      "BulletWidget",
      "BulletWidget",
    ]);
    expect(bulletWidgets.map((d) => d.text)).toEqual(["- ", "* ", "- "]);
    const ordered = marks(decos).find((d) => d.text === "1.");
    expect(ordered?.className).toContain("text-text-muted");
    expect(lineDecoAt(state, decos, 0)?.style).toContain("padding-left: calc(2ch + 0px)");
    expect(lineDecoAt(state, decos, 0)?.style).toContain("text-indent: calc(-1 * (2ch + 0px))");
    expect(lineDecoAt(state, decos, doc.indexOf("1."))?.style).toContain(
      "padding-left: calc(3ch + 0px)",
    );
    expect(lineDecoAt(state, decos, doc.indexOf("nested"))?.style).toContain(
      "padding-left: calc(4ch + 0px)",
    );
  });

  it("shows bullet source on the active line and keeps ordered markers muted", () => {
    const doc = "- item\n* star\n1. one\n\nplain";
    const { state, decos } = render(doc, { selection: 2 });
    const bulletWidgets = widgets(decos);
    expect(bulletWidgets.map((d) => d.text)).toEqual(["* "]);
    const ordered = marks(decos).find((d) => d.text === "1.");
    expect(ordered?.className).toContain("text-text-muted");
    expect(lineDecoAt(state, decos, 0)?.style).toContain("padding-left: calc(2ch + 0px)");
  });
});

describe("tasks", () => {
  const doc = "- [ ] buy milk\n- [x] done\n\nplain";

  it("replaces task markers with checkbox widgets and does not restyle checked text", () => {
    const { state, decos } = render(doc);
    const boxes = widgets(decos);
    expect(boxes.map((d) => d.widget?.constructor.name)).toEqual([
      "CheckboxWidget",
      "CheckboxWidget",
    ]);
    expect(boxes.map((d) => d.text)).toEqual(["- [ ] ", "- [x] "]);
    const first = boxes[0].widget as WidgetLike;
    const second = boxes[1].widget as WidgetLike;
    expect(first.checked).toBe(false);
    expect(second.checked).toBe(true);
    expect(state.doc.sliceString(first.markerPos!, first.markerPos! + 1)).toBe(
      " ",
    );
    expect(state.doc.sliceString(second.markerPos!, second.markerPos! + 1)).toBe(
      "x",
    );
    const doneLine = state.doc.line(2);
    expect(
      decos.some(
        (d) =>
          d.kind === "mark" &&
          d.from >= doneLine.from &&
          d.to <= doneLine.to &&
          d.className?.includes("line-through"),
      ),
    ).toBe(false);
    expect(doneLine.text).toContain("done");
  });

  it("keeps the checkbox rendered on the active line when the marker is not touched", () => {
    const pos = doc.indexOf("buy") + 1;
    const { decos } = render(doc, { selection: pos });
    expect(widgets(decos).map((d) => d.text)).toEqual(["- [ ] ", "- [x] "]);
  });

  it("shows the task marker source when the selection touches the marker", () => {
    const { decos } = render(doc, { selection: 2 });
    expect(widgets(decos).map((d) => d.text)).toEqual(["- [x] "]);
    expect(hidden(decos)).toHaveLength(0);
  });

  it("toggles only the marker character through input dispatch without moving focus", () => {
    const { decos } = render(doc);
    const boxes = widgets(decos);
    const fake = fakeInputFactory();
    vi.stubGlobal("document", { createElement: fake.createElement });
    try {
      const dispatches: unknown[] = [];
      const fakeView = {
        dispatch(spec: unknown) {
          dispatches.push(spec);
        },
      } as unknown as EditorView;
      const uncheckedDom = boxes[0].widget!.toDOM!(fakeView);
      expect(uncheckedDom.type).toBe("checkbox");
      expect(uncheckedDom.checked).toBe(false);
      expect(uncheckedDom.getAttribute("aria-label")).toBe("Mark as done");
      expect(uncheckedDom.className).toContain("h-4 w-4");
      expect(uncheckedDom.className).toContain("cursor-pointer");

      const uncheckedWidget = boxes[0].widget!;
      const fakeEvent = (): FakeEvent & {
        prevented: boolean;
        stopped: boolean;
      } => {
        const event = {
          prevented: false,
          stopped: false,
          preventDefault() {
            event.prevented = true;
          },
          stopPropagation() {
            event.stopped = true;
          },
        };
        return event;
      };

      const down = fakeEvent();
      uncheckedDom.listeners.get("mousedown")?.(down);
      expect(down.prevented).toBe(true);
      expect(down.stopped).toBe(true);

      const click = fakeEvent();
      uncheckedDom.listeners.get("click")?.(click);
      expect(click.prevented).toBe(true);
      expect(click.stopped).toBe(true);
      expect(dispatches).toEqual([
        {
          changes: {
            from: uncheckedWidget.markerPos,
            to: uncheckedWidget.markerPos! + 1,
            insert: "x",
          },
          userEvent: "input",
        },
      ]);

      const checkedBox = boxes[1].widget!;
      const checkedDom = checkedBox.toDOM!(fakeView);
      expect(checkedDom.checked).toBe(true);
      expect(checkedDom.getAttribute("aria-label")).toBe(
        "Mark as not done",
      );
      dispatches.length = 0;
      const checkedClick = fakeEvent();
      checkedDom.listeners.get("click")?.(checkedClick);
      expect(dispatches).toEqual([
        {
          changes: {
            from: checkedBox.markerPos,
            to: checkedBox.markerPos! + 1,
            insert: " ",
          },
          userEvent: "input",
        },
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("blockquotes", () => {
  const doc = "> quote\n> > nested\n\nplain";

  it("styles lines and hides all quote markers on inactive lines", () => {
    const { state, decos } = render(doc);
    const first = lineDecoAt(state, decos, 0);
    const second = lineDecoAt(state, decos, doc.indexOf("> >"));
    expect(first?.className).toContain("border-l-2");
    expect(first?.className).toContain("border-border-strong");
    expect(first?.className).toContain("text-text-muted");
    expect(second?.className).toContain("border-l-2");
    expect(hidden(decos).map((d) => d.text)).toEqual(["> ", "> ", "> "]);
  });

  it("shows quote markers on active lines and hides them on other lines", () => {
    const { state, decos } = render(doc, { selection: 1 });
    expect(hidden(decos).map((d) => d.text)).toEqual(["> ", "> "]);
    expect(lineDecoAt(state, decos, 0)?.className).toContain("border-l-2");
    expect(lineDecoAt(state, decos, doc.indexOf("> >"))?.className).toContain(
      "border-l-2",
    );
  });

  it("keeps all lines active for a multi-line selection", () => {
    const { decos } = render(doc, { selection: { anchor: 1, head: 12 } });
    expect(hidden(decos)).toHaveLength(0);
  });
});

describe("code blocks", () => {
  const fenced = ["```js", "const a = **b**;", "```", "", "plain"].join("\n");

  it("styles fenced code lines and hides fence lines on inactive blocks", () => {
    const { state, decos } = render(fenced);
    for (const lineNumber of [1, 2, 3]) {
      const line = state.doc.line(lineNumber);
      const deco = lineDecoAt(state, decos, line.from);
      expect(deco?.className).toContain("font-mono");
      expect(deco?.className).toContain("bg-surface-2");
      expect(deco?.className).toContain("text-[13px]");
    }
    expect(lineDecoAt(state, decos, state.doc.line(1).from)?.className).toContain(
      "rounded-t-xl",
    );
    expect(lineDecoAt(state, decos, state.doc.line(3).from)?.className).toContain(
      "rounded-b-xl",
    );
    expect(hidden(decos).map((d) => d.text)).toEqual(["```js", "```"]);
    expect(
      marks(decos).some((d) => d.className?.includes("font-semibold")),
    ).toBe(false);
    expect(marks(decos)).toHaveLength(0);
  });

  it("keeps fence source visible and does not style markdown inside active fenced code", () => {
    const { state, decos } = render(fenced, {
      selection: fenced.indexOf("const") + 2,
    });
    expect(hidden(decos)).toHaveLength(0);
    expect(marks(decos)).toHaveLength(0);
    for (const lineNumber of [1, 2, 3]) {
      const line = state.doc.line(lineNumber);
      expect(lineDecoAt(state, decos, line.from)?.className).toContain(
        "font-mono",
      );
    }
  });

  it("styles indented code with mono only", () => {
    const doc = "    code **x**\n\nplain";
    const { state, decos } = render(doc);
    const deco = lineDecoAt(state, decos, 0);
    expect(deco?.className).toContain("font-mono");
    expect(deco?.className).not.toContain("bg-surface-2");
    expect(marks(decos)).toHaveLength(0);
    expect(hidden(decos)).toHaveLength(0);
    expect(deco?.from).toBe(state.doc.line(1).from);
  });
});

describe("horizontal rules and tables", () => {
  it("draws a hairline widget for inactive horizontal rules and shows source when active", () => {
    const doc = "---\n\nplain";
    const inactive = render(doc);
    const ruleWidgets = widgets(inactive.decos);
    expect(ruleWidgets).toHaveLength(1);
    expect(ruleWidgets[0].widget?.constructor.name).toBe(
      "HorizontalRuleWidget",
    );
    expect(ruleWidgets[0].text).toBe("---");
    expect(hidden(inactive.decos)).toHaveLength(0);

    const active = render(doc, { selection: 1 });
    expect(widgets(active.decos)).toHaveLength(0);
    expect(hidden(active.decos)).toHaveLength(0);
  });

  it("keeps table source visible in mono 13px", () => {
    const doc = [
      "| a | **b** |",
      "| --- | --- |",
      "| c | d |",
      "",
      "plain",
    ].join("\n");
    const { state, decos } = render(doc);
    for (const lineNumber of [1, 2, 3]) {
      const line = state.doc.line(lineNumber);
      const deco = lineDecoAt(state, decos, line.from);
      expect(deco?.className).toContain("font-mono");
      expect(deco?.className).toContain("text-[13px]");
    }
    expect(marks(decos)).toHaveLength(0);
    expect(hidden(decos)).toHaveLength(0);
    expect(widgets(decos)).toHaveLength(0);
  });
});

describe("link clicks", () => {
  interface PluginRuntime {
    domEventHandlers?: {
      click?: (event: MouseEvent, view: EditorView) => boolean;
    };
  }

  function clickHandler() {
    const extension = livePreview() as unknown as [unknown, PluginRuntime];
    return extension[1].domEventHandlers?.click;
  }

  function runClick(
    doc: string,
    pos: number,
    modifiers: { metaKey?: boolean; ctrlKey?: boolean } = {},
  ) {
    const state = EditorState.create({
      doc,
      extensions: [markdownLanguage],
    });
    const open = vi.fn();
    vi.stubGlobal("window", { open });
    try {
      let prevented = false;
      const event = {
        metaKey: modifiers.metaKey ?? false,
        ctrlKey: modifiers.ctrlKey ?? false,
        clientX: 0,
        clientY: 0,
        preventDefault() {
          prevented = true;
        },
      } as unknown as MouseEvent;
      const view = {
        state,
        posAtCoords: () => pos,
      } as unknown as EditorView;
      const handler = clickHandler();
      const handled = handler ? handler(event, view) : false;
      return { handled, prevented, open };
    } finally {
      vi.unstubAllGlobals();
    }
  }

  it("opens http, https, mailto and relative links with ctrl or cmd click", () => {
    const link = runClick("[label](https://example.com)\n\nplain", 2, {
      ctrlKey: true,
    });
    expect(link.handled).toBe(true);
    expect(link.prevented).toBe(true);
    expect(link.open).toHaveBeenCalledWith(
      "https://example.com",
      "_blank",
      "noopener,noreferrer",
    );

    const meta = runClick("<https://auto.example>\n\nplain", 3, {
      metaKey: true,
    });
    expect(meta.handled).toBe(true);
    expect(meta.open).toHaveBeenCalledWith(
      "https://auto.example",
      "_blank",
      "noopener,noreferrer",
    );

    const mail = runClick("[mail](mailto:a@b.com)\n\nplain", 2, {
      metaKey: true,
    });
    expect(mail.handled).toBe(true);
    expect(mail.open).toHaveBeenCalledWith(
      "mailto:a@b.com",
      "_blank",
      "noopener,noreferrer",
    );

    const relative = runClick("[doc](notes/foo.md)\n\nplain", 2, {
      ctrlKey: true,
    });
    expect(relative.handled).toBe(true);
    expect(relative.open).toHaveBeenCalledWith(
      "notes/foo.md",
      "_blank",
      "noopener,noreferrer",
    );

    const image = runClick("![alt](https://img.example/a.png)\n\nplain", 3, {
      metaKey: true,
    });
    expect(image.handled).toBe(true);
    expect(image.open).toHaveBeenCalledWith(
      "https://img.example/a.png",
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("places the caret on a plain click without opening anything", () => {
    const plain = runClick("[label](https://example.com)\n\nplain", 2);
    expect(plain.handled).toBe(false);
    expect(plain.prevented).toBe(false);
    expect(plain.open).not.toHaveBeenCalled();
  });

  it("refuses unsafe or unsupported schemes and reference links", () => {
    const urls = [
      "javascript:alert(1)",
      "data:text/html,hi",
      "ftp://example.com",
      "file:///etc/passwd",
      "tel:12345",
      "xmpp:a@b.com",
    ];
    for (const url of urls) {
      const result = runClick(`[x](${url})\n\nplain`, 1, {
        metaKey: true,
      });
      expect(result.handled).toBe(false);
      expect(result.prevented).toBe(false);
      expect(result.open).not.toHaveBeenCalled();
    }
    const refDoc = "[ref][id]\n\n[id]: https://ref.example";
    const ref = runClick(refDoc, 1, { metaKey: true });
    expect(ref.handled).toBe(false);
    expect(ref.open).not.toHaveBeenCalled();
  });
});

describe("nesting, focus and ranges", () => {
  it("supports bold in a link in a list item in a blockquote", () => {
    const doc = "> - [**bold**](https://example.com)\n\nplain";
    const { state, decos } = render(doc);
    const line = lineDecoAt(state, decos, 0);
    expect(line?.className).toContain("border-l-2");
    expect(line?.className).toContain("text-text-muted");
    expect(line?.style).toContain("padding-left");
    // The hidden "> " takes no width, so only "- " counts.
    expect(line?.style).toContain("calc(0.75rem + 2ch + 0px)");
    expect(hidden(decos).map((d) => d.text)).toEqual([
      "> ",
      "[",
      "**",
      "**",
      "](https://example.com)",
    ]);
    expect(widgets(decos)).toHaveLength(1);
    expect(widgets(decos)[0].text).toBe("- ");
    expect(widgets(decos)[0].widget?.constructor.name).toBe("BulletWidget");
    const linkMark = marks(decos).find(
      (d) =>
        d.className?.includes("text-accent") && d.text === "**bold**",
    );
    expect(linkMark).toBeDefined();
    const strongMark = marks(decos).find(
      (d) =>
        d.className?.includes("font-semibold") && d.text === "bold",
    );
    expect(strongMark).toBeDefined();
  });

  it("treats every touched line as active for a multi-line selection", () => {
    const doc = "# A\n# B\n# C\n\nplain";
    const { decos } = render(doc, { selection: { anchor: 5, head: 10 } });
    expect(hidden(decos).map((d) => d.text)).toEqual(["# "]);
    expect(lineDecos(decos).filter((d) => d.className?.includes("font-note-display"))).toHaveLength(3);
  });

  it("makes nothing active when the editor is not focused", () => {
    const doc = "# A\n\n**b**\n\nplain";
    const { decos } = render(doc, { selection: 1, focused: false });
    expect(hidden(decos).map((d) => d.text)).toEqual(["# ", "**", "**"]);
    expect(lineDecos(decos)[0]?.className).toContain("font-note-display");
    const focused = render(doc, { selection: 1, focused: true });
    expect(hidden(focused.decos).map((d) => d.text)).toEqual(["**", "**"]);
  });

  it("handles empty documents and the livePreview extension without a DOM", () => {
    const state = EditorState.create({
      doc: "",
      extensions: [markdownLanguage],
    });
    expect(buildLivePreview(state, [{ from: 0, to: 0 }], true).size).toBe(0);
    expect(buildLivePreview(state, [], true).size).toBe(0);
    expect(buildLivePreview(state, [{ from: 0, to: 0 }], false).size).toBe(0);

    const extension = livePreview();
    expect(Array.isArray(extension)).toBe(true);
    const liveState = EditorState.create({
      doc: "# hi\n\nplain",
      extensions: [extension],
    });
    const set = buildLivePreview(
      liveState,
      [{ from: 0, to: liveState.doc.length }],
      false,
    );
    const decos = collect(liveState, set);
    expect(hidden(decos).map((d) => d.text)).toEqual(["# "]);
    expect(decos.some((d) => d.className?.includes("font-note-display"))).toBe(true);
  });

  it("never emits a replace decoration across a line break", () => {
    const doc = [
      "> ## Heading **bold**",
      "- [ ] [link](https://example.com)",
      "```",
      "code",
      "```",
      "",
      "plain",
    ].join("\n");
    const { decos } = render(doc);
    for (const deco of decos) {
      if (deco.kind === "replace") {
        expect(deco.text).not.toContain("\n");
        expect(deco.text).not.toContain("\r");
      }
    }
  });
});
