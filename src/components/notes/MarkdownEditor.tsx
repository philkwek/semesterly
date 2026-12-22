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
      className={clsx("min-w-0 text-text", !bare && "px-4 py-2.5 sm:px-3.5")}
    />
  );

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {!bare && toolbar}
      {shownMode === "preview" ? (
        <div
          className={clsx(
            "min-h-[88px] min-w-0",
            !bare && "py-2.5 max-sm:-mx-4 max-sm:px-4 max-sm:border-t-[0.5px] max-sm:border-hairline sm:rounded-[11px] sm:border sm:border-border sm:bg-surface sm:px-3.5",
          )}
        >
          <MarkdownView source={value} onToggleTask={handleToggleTask} />
        </div>
      ) : bare ? (
        editor
      ) : (
        // Phones drop the box and run to the screen edges; -mx-4 cancels the page padding.
        <div className="min-w-0 max-sm:-mx-4 sm:rounded-[11px] sm:border sm:border-border sm:bg-surface sm:transition-[border-color,box-shadow] sm:duration-150 sm:focus-within:border-accent sm:focus-within:ring-4 sm:focus-within:ring-accent/15 sm:hover:border-border-strong">
          <FormatToolbar
            onFormat={handleFormat}
            className="sticky top-0 z-10 border-b-[0.5px] border-hairline bg-bg px-2 py-1 sm:rounded-t-[10px] sm:bg-surface"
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
