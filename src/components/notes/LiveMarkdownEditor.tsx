"use client";

import { useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  Annotation,
  Compartment,
  EditorSelection,
  Prec,
  Transaction,
  type Extension,
  type StateEffect,
} from "@codemirror/state";
import {
  EditorView,
  keymap,
  placeholder,
  type KeyBinding,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { continueMarkdownList } from "./listContinuation";
import { livePreview } from "./livePreview";
import { minimalChange } from "./textChange";

interface EditResult {
  value: string;
  from: number;
  to: number;
}

type EditFn = (
  value: string,
  from: number,
  to: number,
) => EditResult | null;

interface Shortcut {
  key: string;
  run: EditFn;
}

export interface LiveMarkdownEditorHandle {
  focus(): void;
  edit(fn: EditFn): void;
}

export interface LiveMarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  minRows?: number;
  /** Style Markdown in place. When false, the raw text is shown. */
  preview?: boolean;
  onBlur?: (event: FocusEvent) => void;
  shortcuts?: readonly Shortcut[];
  className?: string;
  ref?: React.Ref<LiveMarkdownEditorHandle>;
}

interface LatestProps {
  value: string;
  onChange: (value: string) => void;
  onBlur?: (event: FocusEvent) => void;
  placeholder?: string;
  ariaLabel?: string;
  minRows: number;
  preview: boolean;
  shortcuts: readonly Shortcut[];
  autoFocus?: boolean;
}

interface AppliedParams {
  placeholder?: string;
  ariaLabel?: string;
  minRows: number;
  preview: boolean;
  shortcuts: readonly Shortcut[];
}

const NO_SHORTCUTS: readonly Shortcut[] = [];

// Marks document changes that came from the parent value, not the user.
const ExternalSync = Annotation.define<boolean>();

function normalizeNewlines(value: string): string {
  return value.replace(/\r\n?/g, "\n");
}

function buildContentAttributes(ariaLabel: string | undefined): Extension {
  const attrs: Record<string, string> = {
    "aria-multiline": "true",
    spellcheck: "true",
    autocorrect: "on",
    autocapitalize: "sentences",
  };
  if (ariaLabel !== undefined) attrs["aria-label"] = ariaLabel;
  return EditorView.contentAttributes.of(attrs);
}

function buildPlaceholderExtension(text: string | undefined): Extension {
  return text ? placeholder(text) : [];
}

function buildMinHeightTheme(minRows: number): Extension {
  return EditorView.theme({
    ".cm-content": {
      minHeight: `${Math.max(0, minRows) * 24}px`,
    },
  });
}

const editorTheme = EditorView.theme({
  "&": {
    backgroundColor: "transparent",
    outline: "none",
    fontFamily: "inherit",
    lineHeight: "24px",
    color: "inherit",
  },
  "&.cm-focused": {
    outline: "none",
  },
  ".cm-scroller": {
    overflow: "visible",
    fontFamily: "inherit",
    lineHeight: "inherit",
  },
  ".cm-content": {
    padding: "0",
    caretColor: "var(--text)",
    fontSize: "16px",
    lineHeight: "inherit",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
  ".cm-line": {
    padding: "0",
  },
  ".cm-placeholder": {
    color: "var(--text-faint)",
  },
  "@media (min-width: 640px)": {
    ".cm-content": {
      fontSize: "15px",
    },
  },
});

function applyEditResult(view: EditorView, result: EditResult): void {
  const current = view.state.doc.toString();
  const change = minimalChange(current, result.value);
  const length = result.value.length;
  const from = Math.max(0, Math.min(length, result.from));
  const to = Math.max(0, Math.min(length, result.to));
  const selection = EditorSelection.single(from, to);

  view.dispatch({
    ...(change ? { changes: change } : {}),
    selection,
    effects: EditorView.scrollIntoView(selection.main, { y: "nearest" }),
    userEvent: "input.format",
  });
  view.focus();
}

function runEdit(view: EditorView, fn: EditFn): boolean {
  const value = view.state.doc.toString();
  const main = view.state.selection.main;
  const result = fn(value, main.from, main.to);
  if (result === null) return false;
  applyEditResult(view, result);
  return true;
}

function buildBehaviorBindings(shortcuts: readonly Shortcut[]): KeyBinding[] {
  const bindings: KeyBinding[] = shortcuts.map((shortcut) => ({
    key: shortcut.key,
    preventDefault: true,
    run: (view) => runEdit(view, shortcut.run),
  }));
  bindings.push({
    key: "Enter",
    run: (view) => {
      if (view.composing || view.compositionStarted) return false;
      return runEdit(view, (value, from, to) => {
        const continued = continueMarkdownList(value, from, to);
        if (!continued) return null;
        return {
          value: continued.value,
          from: continued.caret,
          to: continued.caret,
        };
      });
    },
  });
  return bindings;
}

export function LiveMarkdownEditor({
  value,
  onChange,
  placeholder: placeholderText,
  ariaLabel,
  autoFocus,
  minRows = 6,
  preview = true,
  onBlur,
  shortcuts = NO_SHORTCUTS,
  className,
  ref,
}: LiveMarkdownEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const appliedRef = useRef<AppliedParams | null>(null);
  const latestRef = useRef<LatestProps>({
    value,
    onChange,
    onBlur,
    placeholder: placeholderText,
    ariaLabel,
    minRows,
    preview,
    shortcuts,
    autoFocus,
  });

  const [compartments] = useState(() => ({
    placeholder: new Compartment(),
    ariaLabel: new Compartment(),
    minHeight: new Compartment(),
    preview: new Compartment(),
    shortcuts: new Compartment(),
  }));

  // Keep the latest callbacks and props available to the long-lived view.
  useEffect(() => {
    latestRef.current = {
      value,
      onChange,
      onBlur,
      placeholder: placeholderText,
      ariaLabel,
      minRows,
      preview,
      shortcuts,
      autoFocus,
    };
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const latest = latestRef.current;

    const view = new EditorView({
      parent: host,
      doc: normalizeNewlines(latest.value),
      extensions: [
        history(),
        keymap.of(historyKeymap),
        compartments.shortcuts.of(
          Prec.high(keymap.of(buildBehaviorBindings(latest.shortcuts))),
        ),
        keymap.of(defaultKeymap),
        EditorView.lineWrapping,
        // Keeps the caret clear of the sticky toolbar and the mobile tab bar.
        EditorView.scrollMargins.of(() => ({ top: 56, bottom: 80 })),
        compartments.placeholder.of(
          buildPlaceholderExtension(latest.placeholder),
        ),
        compartments.ariaLabel.of(buildContentAttributes(latest.ariaLabel)),
        editorTheme,
        compartments.minHeight.of(buildMinHeightTheme(latest.minRows)),
        compartments.preview.of(latest.preview ? livePreview() : []),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return;
          const external = update.transactions.some(
            (transaction) => transaction.annotation(ExternalSync) === true,
          );
          if (external) return;
          latestRef.current.onChange(update.state.doc.toString());
        }),
      ],
    });

    viewRef.current = view;
    appliedRef.current = {
      placeholder: latest.placeholder,
      ariaLabel: latest.ariaLabel,
      minRows: latest.minRows,
      preview: latest.preview,
      shortcuts: latest.shortcuts,
    };

    const handleBlur = (event: FocusEvent) => {
      latestRef.current.onBlur?.(event);
    };
    view.contentDOM.addEventListener("blur", handleBlur);

    if (latest.autoFocus) view.focus();

    return () => {
      view.contentDOM.removeEventListener("blur", handleBlur);
      view.destroy();
      if (viewRef.current === view) viewRef.current = null;
    };
  }, [compartments]);

  // Push parent value changes into the document without echoing onChange.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const next = normalizeNewlines(value);
    const current = view.state.doc.toString();
    if (next === current) return;
    const change = minimalChange(current, next);
    if (!change) return;
    const changes = view.state.changes(change);
    view.dispatch({
      changes,
      selection: view.state.selection.map(changes),
      annotations: [
        ExternalSync.of(true),
        Transaction.addToHistory.of(false),
      ],
    });
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    const applied = appliedRef.current;
    if (!view || !applied) return;
    const effects: StateEffect<unknown>[] = [];
    if (applied.placeholder !== placeholderText) {
      effects.push(
        compartments.placeholder.reconfigure(
          buildPlaceholderExtension(placeholderText),
        ),
      );
    }
    if (applied.ariaLabel !== ariaLabel) {
      effects.push(
        compartments.ariaLabel.reconfigure(buildContentAttributes(ariaLabel)),
      );
    }
    if (applied.minRows !== minRows) {
      effects.push(
        compartments.minHeight.reconfigure(buildMinHeightTheme(minRows)),
      );
    }
    if (applied.preview !== preview) {
      effects.push(
        compartments.preview.reconfigure(preview ? livePreview() : []),
      );
    }
    if (applied.shortcuts !== shortcuts) {
      effects.push(
        compartments.shortcuts.reconfigure(
          Prec.high(keymap.of(buildBehaviorBindings(shortcuts))),
        ),
      );
    }
    if (effects.length === 0) return;

    view.dispatch({
      effects,
      annotations: Transaction.addToHistory.of(false),
    });
    appliedRef.current = {
      placeholder: placeholderText,
      ariaLabel,
      minRows,
      preview,
      shortcuts,
    };
  }, [placeholderText, ariaLabel, minRows, preview, shortcuts, compartments]);

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        viewRef.current?.focus();
      },
      edit(fn) {
        const view = viewRef.current;
        if (view) runEdit(view, fn);
      },
    }),
    [],
  );

  return <div ref={hostRef} className={className} />;
}
