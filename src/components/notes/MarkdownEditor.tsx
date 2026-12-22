"use client";

import { useCallback, useRef, useState } from "react";
import clsx from "clsx";
import { Tabs, type TabOption } from "@/components/ui";
import { useData } from "@/data/provider";
import { FormatToolbar } from "./FormatToolbar";
import { LiveMarkdownEditor, type LiveMarkdownEditorHandle } from "./LiveMarkdownEditor";
import { MarkdownView } from "./MarkdownView";
import { applyFormat, type FormatAction } from "./markdownFormat";
import { toggleTaskAtOffset } from "./markdownTasks";

type EditorMode = "write" | "preview";

const MODE_OPTIONS: TabOption<EditorMode>[] = [
  { value: "write", label: "Write" },
  { value: "preview", label: "Preview" },
];

function formatShortcut(key: string, action: FormatAction) {
  return {
    key,
    run: (value: string, from: number, to: number) => applyFormat(value, from, to, action),
  };
}

const SHORTCUTS = [
  formatShortcut("Mod-b", "bold"),
  formatShortcut("Mod-i", "italic"),
  formatShortcut("Mod-k", "link"),
];

export interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  minRows?: number;
  initialMode?: "write" | "preview";
  onBlur?: () => void;
  /** No field chrome, for when the surrounding card is the input. Mode tabs sit below the text. */
  bare?: boolean;
  /** Write mode only, without the mode tabs or actions. */
  hideToolbar?: boolean;
  /** Shown at the right of the mode tabs. */
  actions?: React.ReactNode;
}

export function MarkdownEditor({
  value,
  onChange,
  placeholder,
  ariaLabel,
  autoFocus,
  minRows = 6,
  initialMode = "write",
  onBlur,
  bare,
  hideToolbar,
  actions,
}: MarkdownEditorProps) {
  const { settings } = useData();
  const [mode, setMode] = useState<EditorMode>(initialMode);
  const shownMode = hideToolbar ? "write" : mode;
  const editorRef = useRef<LiveMarkdownEditorHandle>(null);

  const handleFormat = useCallback((action: FormatAction) => {
    editorRef.current?.edit((text, from, to) => applyFormat(text, from, to, action));
  }, []);

  const handleToggleTask = useCallback(
    (offset: number) => {
      onChange(toggleTaskAtOffset(value, offset));
    },
    [onChange, value],
  );

  const toolbar = !hideToolbar && (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Tabs
        options={MODE_OPTIONS}
        value={mode}
        onChange={setMode}
        ariaLabel="Note mode"
        size="sm"
        className="self-start"
      />
      {actions}
    </div>
  );

  const editor = (
    <LiveMarkdownEditor
      ref={editorRef}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      placeholder={placeholder}
      ariaLabel={ariaLabel}
      autoFocus={autoFocus}
      minRows={minRows}
      preview={settings.noteEditingMode === "live"}
      shortcuts={SHORTCUTS}
      className={clsx("min-w-0 text-text", !bare && "px-3.5 py-2.5")}
    />
  );

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {!bare && toolbar}
      {shownMode === "preview" ? (
        <div
          className={clsx(
            "min-h-[88px] min-w-0",
            !bare && "rounded-[11px] border border-border bg-surface px-3.5 py-2.5",
          )}
        >
          <MarkdownView source={value} onToggleTask={handleToggleTask} />
        </div>
      ) : bare ? (
        editor
      ) : (
        <div className="min-w-0 rounded-[11px] border border-border bg-surface transition-[border-color,box-shadow] duration-150 focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15 hover:border-border-strong">
          <FormatToolbar
            onFormat={handleFormat}
            className="sticky top-0 z-10 rounded-t-[10px] border-b-[0.5px] border-hairline bg-surface px-2 py-1"
          />
          {editor}
        </div>
      )}
      {bare && !hideToolbar && shownMode === "write" && (
        <FormatToolbar onFormat={handleFormat} className="-mx-1.5" />
      )}
      {bare && toolbar}
    </div>
  );
}
