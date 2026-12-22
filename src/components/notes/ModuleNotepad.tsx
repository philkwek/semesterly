"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { ChevronDown, ChevronUp, Pencil, Plus } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { useData } from "@/data/provider";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { padId } from "@/lib/notes";
import type { Module } from "@/lib/types";
import { MarkdownEditor } from "./MarkdownEditor";
import { MarkdownView } from "./MarkdownView";
import { SaveStatus } from "./SaveStatus";
import { toggleTaskAtOffset } from "./markdownTasks";
import { useAutosave } from "./useAutosave";

export interface ModuleNotepadProps {
  module: Module;
}

const COLLAPSED_HEIGHT_MOBILE = 6 * 24;
const COLLAPSED_HEIGHT_SM = 10 * 24;

/**
 * The module's single always-visible notepad. Read mode renders markdown with
 * working checkboxes; edit mode autosaves the body. Keyed by module id by the
 * caller so drafts never leak between modules.
 */
export function ModuleNotepad({ module }: ModuleNotepadProps) {
  const { notes, savePad } = useData();
  const pad = notes.find(
    (note) => note.id === padId(module.id) && note.kind === "pad",
  );

  const onSave = useCallback(
    (value: string) => savePad(module.id, value),
    [savePad, module.id],
  );

  const { draft, setDraft, status, flush, retry } = useAutosave({
    value: pad?.body ?? "",
    onSave,
  });

  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const isSm = useMediaQuery("(min-width: 640px)");
  const collapsedMaxHeight = isSm ? COLLAPSED_HEIGHT_SM : COLLAPSED_HEIGHT_MOBILE;

  const contentRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (editing || draft.trim() === "") return;
    const element = innerRef.current;
    if (!element) return;

    const measure = () => {
      const next = element.scrollHeight > collapsedMaxHeight + 1;
      setOverflowing((previous) => (previous === next ? previous : next));
      if (!next) setExpanded(false);
    };

    const frame = window.requestAnimationFrame(measure);
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => {
        window.cancelAnimationFrame(frame);
        window.removeEventListener("resize", measure);
      };
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [editing, draft, collapsedMaxHeight]);

  const finishEditing = useCallback(() => {
    flush();
    setEditing(false);
  }, [flush]);

  const handleToggleTask = useCallback(
    (offset: number) => {
      const next = toggleTaskAtOffset(draft, offset);
      if (next === draft) return;
      setDraft(next);
      flush();
    },
    [draft, flush, setDraft],
  );

  const handleFocusCapture = (event: React.FocusEvent<HTMLDivElement>) => {
    if (expanded || !overflowing) return;
    const content = contentRef.current;
    const target = event.target;
    if (!content || !(target instanceof HTMLElement)) return;
    const contentRect = content.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    if (targetRect.bottom > contentRect.bottom + 1) {
      setExpanded(true);
    }
  };

  const handleEditorKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!editing || event.key !== "Escape") return;
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    finishEditing();
  };

  const isEmpty = draft.trim() === "";

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <h2 className="font-display text-[15px] text-text">Notepad</h2>
          <SaveStatus status={status} onRetry={retry} />
        </div>
        <Button
          size="sm"
          variant={editing ? "primary" : "secondary"}
          onClick={editing ? finishEditing : () => setEditing(true)}
          leftIcon={
            editing ? undefined : <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          }
        >
          {editing ? "Done" : "Edit"}
        </Button>
      </div>

      {editing ? (
        <div onKeyDown={handleEditorKeyDown}>
          <MarkdownEditor
            value={draft}
            onChange={setDraft}
            placeholder="Grading, contacts, exam details…"
            ariaLabel="Notepad"
            autoFocus={isEmpty}
            minRows={6}
            onBlur={flush}
          />
        </div>
      ) : isEmpty ? (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="pressable flex min-h-10 w-full items-center gap-2 rounded-xl border border-hairline bg-surface-2 px-3 py-2 text-left text-[13px] text-text-muted transition-colors hover:border-border-strong hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate">Add grading, contacts, exam details...</span>
        </button>
      ) : (
        <div>
          <div
            ref={contentRef}
            onFocusCapture={handleFocusCapture}
            className={clsx("relative", !expanded && overflowing && "overflow-hidden")}
            style={
              !expanded && overflowing
                ? { maxHeight: collapsedMaxHeight }
                : undefined
            }
          >
            <div ref={innerRef}>
              <MarkdownView source={draft} onToggleTask={handleToggleTask} />
            </div>
            {!expanded && overflowing && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-linear-to-t from-surface via-surface/80 to-transparent"
              />
            )}
          </div>
          {overflowing && (
            <div className="mt-2 flex justify-center">
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
                rightIcon={
                  expanded ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )
                }
              >
                {expanded ? "Show less" : "Show more"}
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export default ModuleNotepad;
