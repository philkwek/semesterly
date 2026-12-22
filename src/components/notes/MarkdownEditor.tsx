"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Tabs, type TabOption } from "@/components/ui";
import { FIELD_BASE } from "@/components/ui/Input";
import { MarkdownView } from "./MarkdownView";
import { continueMarkdownList } from "./listContinuation";
import { toggleTaskAtOffset } from "./markdownTasks";

type EditorMode = "write" | "preview";

const MODE_OPTIONS: TabOption<EditorMode>[] = [
  { value: "write", label: "Write" },
  { value: "preview", label: "Preview" },
];

export interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  minRows?: number;
  initialMode?: "write" | "preview";
  onBlur?: React.FocusEventHandler<HTMLTextAreaElement>;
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
  const [mode, setMode] = useState<EditorMode>(initialMode);
  const shownMode = hideToolbar ? "write" : mode;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pendingCaretRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (shownMode !== "write") return;
    const textarea = textareaRef.current;
    if (!textarea) return;

    if (pendingCaretRef.current !== null) {
      const caret = pendingCaretRef.current;
      pendingCaretRef.current = null;
      textarea.setSelectionRange(caret, caret);
    }

    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [value, shownMode, minRows]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter") return;
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;

    const textarea = event.currentTarget;
    const result = continueMarkdownList(
      textarea.value,
      textarea.selectionStart,
      textarea.selectionEnd,
    );
    if (!result) return;

    event.preventDefault();
    pendingCaretRef.current = result.caret;
    onChange(result.value);
  };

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

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {!bare && toolbar}
      {shownMode === "write" ? (
        <textarea
          ref={textareaRef}
          rows={minRows}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={onBlur}
          placeholder={placeholder}
          aria-label={ariaLabel}
          autoFocus={autoFocus}
          className={clsx(
            "resize-none overflow-y-hidden leading-relaxed",
            bare
              ? "block w-full bg-transparent text-sm text-text outline-none placeholder:text-text-muted"
              : [FIELD_BASE, "min-h-[88px] px-3.5 py-2.5"],
          )}
        />
      ) : (
        <div
          className={clsx(
            "min-h-[88px] min-w-0",
            !bare && "rounded-[11px] border border-border bg-surface px-3.5 py-2.5",
          )}
        >
          <MarkdownView source={value} onToggleTask={handleToggleTask} />
        </div>
      )}
      {bare && toolbar}
    </div>
  );
}
