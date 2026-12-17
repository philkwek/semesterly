"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { CalendarDays, Flag, Plus, SlidersHorizontal, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { SPRING_SNAPPY } from "@/lib/motion";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  ModuleBadge,
  Sheet,
  Skeleton,
  useToast,
} from "@/components/ui";
import { useQuickAdd } from "@/components/shell/QuickAddContext";
import type { QuickAddPrefill } from "@/components/shell/QuickAddContext";
import type { NewTask } from "@/data/contract";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { useAiAvailable } from "@/hooks/useAiAvailable";
import { KIND_META, PRIORITY_META } from "@/lib/colors";
import { combineDateTime, formatDue } from "@/lib/dates";
import { parseQuickAdd, type QuickAddResult } from "@/lib/quickadd";
import { aiErrorMessage, aiPost } from "@/lib/ai/client";
import type { QuickAddAiRequest, QuickAddAiResponse } from "@/lib/ai/contract";
import { toAiSemesterContext } from "@/lib/ai/dateRef";
import {
  aiResultToQuickAdd,
  shouldOfferAi,
  toAiRequestModules,
} from "@/lib/ai/quickaddAi";
import type { ID, ISODateTime, Priority, TaskKind } from "@/lib/types";
import { TaskEditor } from "./TaskEditor";
import type { TaskPrefill } from "./TaskEditor";

const DAY_MS = 86_400_000;

interface QuickDraft {
  title: string;
  moduleId: ID | null;
  kind: TaskKind;
  due: ISODateTime | null;
  allDay: boolean;
  priority: Priority;
}

function normalizePrefillDue(due: string | undefined): { due: ISODateTime | null; allDay: boolean } {
  if (!due) return { due: null, allDay: false };
  if (/^\d{4}-\d{2}-\d{2}$/.test(due)) {
    return { due: combineDateTime(due, "23:59"), allDay: true };
  }
  return { due, allDay: false };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Local datetime with the UTC offset, e.g. "2027-01-15T14:03:00+08:00". */
function toLocalIsoDateTime(d: Date): ISODateTime {
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const abs = Math.abs(offset);
  const date = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  return `${date}T${time}${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

/**
 * Global quick-add sheet. Mounted once (e.g. in the root layout); visibility
 * and prefill come from QuickAddContext.
 */
export function QuickAddSheet() {
  const { open, prefill, close } = useQuickAdd();
  return <QuickAddSheetInner open={open} prefill={prefill} onClose={close} />;
}

function QuickAddSheetInner({
  open,
  prefill,
  onClose,
}: {
  open: boolean;
  prefill?: QuickAddPrefill;
  onClose: () => void;
}) {
  const { ready, semester, modules, now } = useSemester();
  const { addTask } = useData();
  const { toast } = useToast();
  const ai = useAiAvailable();

  const [text, setText] = useState("");
  const [mode, setMode] = useState<"quick" | "full">("quick");
  const [fullPrefill, setFullPrefill] = useState<TaskPrefill | undefined>(undefined);
  const [aiResult, setAiResult] = useState<QuickAddResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const prevOpenRef = useRef(false);

  function clearAiState() {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setAiResult(null);
    setAiError(null);
    setAiLoading(false);
  }

  function handleTextChange(next: string) {
    setText(next);
    clearAiState();
  }

  // Reset form state when opening (not on close) so the exit animation preserves content.
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setText("");
      setMode("quick");
      setFullPrefill(undefined);
      aiAbortRef.current?.abort();
      aiAbortRef.current = null;
      setAiResult(null);
      setAiError(null);
      setAiLoading(false);
    }
    prevOpenRef.current = open;
  }, [open]);

  // Closing the sheet cancels any request; the next open resets AI state too.
  useEffect(() => {
    if (!open) {
      aiAbortRef.current?.abort();
      aiAbortRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    return () => {
      aiAbortRef.current?.abort();
    };
  }, []);

  const parsed = useMemo(() => parseQuickAdd(text, modules, now), [text, modules, now]);
  const prefillDue = useMemo(() => normalizePrefillDue(prefill?.due), [prefill?.due]);
  const activeAiResult = open ? aiResult : null;
  const suggested = activeAiResult ?? parsed;

  const draft = useMemo<QuickDraft>(() => {
    const prefillModuleId =
      prefill?.moduleId && modules.some((mod) => mod.id === prefill.moduleId)
        ? prefill.moduleId
        : null;
    return {
      title: suggested.title,
      moduleId: suggested.moduleId ?? prefillModuleId,
      kind: suggested.kind,
      due: suggested.due ?? prefillDue.due,
      allDay: suggested.due ? suggested.allDay : prefillDue.allDay,
      priority: suggested.priority,
    };
  }, [modules, suggested, prefill?.moduleId, prefillDue]);

  const draftModule = draft.moduleId
    ? modules.find((mod) => mod.id === draft.moduleId) ?? null
    : null;
  const kindMeta = KIND_META[draft.kind];
  const KindIcon = kindMeta.icon;

  let dueTone: "neutral" | "warning" | "danger" = "neutral";
  if (draft.due) {
    const dueMs = Date.parse(draft.due);
    if (Number.isFinite(dueMs)) {
      if (dueMs < now.getTime()) dueTone = "danger";
      else if (dueMs - now.getTime() <= DAY_MS) dueTone = "warning";
    }
  }

  const handleCreate = async () => {
    if (!semester || text.trim() === "") return;
    const input: NewTask = {
      semesterId: semester.id,
      moduleId: draft.moduleId,
      title: draft.title,
      notes: "",
      kind: draft.kind,
      status: "todo",
      priority: draft.priority,
      due: draft.due,
      allDay: draft.allDay,
      start: null,
      focusDate: null,
      subtasks: [],
      source: "manual",
      sourceRef: null,
      completedAt: null,
    };
    onClose();
    try {
      await addTask(input);
      toast({ title: `Added · ${draft.title}` });
    } catch {
      toast({ title: "Could not add task", description: "Please try again." });
    }
  };

  const handleMoreOptions = () => {
    setFullPrefill({
      title: text.trim() ? draft.title : "",
      moduleId: draft.moduleId,
      kind: draft.kind,
      priority: draft.priority,
      due: draft.due,
      allDay: draft.allDay,
    });
    setMode("full");
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void handleCreate();
    }
  };

  const handleParseWithAi = async () => {
    if (!ai.enabled) return;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    setAiLoading(true);
    setAiError(null);
    const requestNow = new Date();
    const semCtx = semester ? toAiSemesterContext(semester) : null;
    try {
      const response = await aiPost<QuickAddAiRequest, QuickAddAiResponse>(
        "/api/ai/quickadd",
        {
          text,
          modules: toAiRequestModules(modules),
          semester: semCtx,
          now: toLocalIsoDateTime(requestNow),
        },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setAiResult(
        aiResultToQuickAdd(response.result, {
          modules,
          semester: semCtx,
          now: requestNow,
        }),
      );
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) return;
      setAiError(aiErrorMessage(error));
    } finally {
      if (aiAbortRef.current === controller) {
        aiAbortRef.current = null;
        setAiLoading(false);
      }
    }
  };

  if (mode === "full") {
    return <TaskEditor open={open} task={null} prefill={fullPrefill} onClose={onClose} />;
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Quick add"
      className="sm:max-w-lg"
      footer={
        ready && semester ? (
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
            <Button
              variant="ghost"
              size="md"
              onClick={handleMoreOptions}
              leftIcon={<SlidersHorizontal className="h-4 w-4" aria-hidden="true" />}
            >
              More options
            </Button>
            <Button
              size="md"
              className="ml-auto"
              onClick={() => {
                void handleCreate();
              }}
              disabled={text.trim() === ""}
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            >
              Add task
            </Button>
          </div>
        ) : undefined
      }
    >
      {!ready ? (
        <div className="flex flex-col gap-3 py-1">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      ) : !semester ? (
        <EmptyState
          icon={CalendarDays}
          title="No active semester yet"
          description="Set up or pick a semester in Settings before adding tasks."
          action={
            <Link
              href="/settings"
              onClick={onClose}
              className="pressable inline-flex h-11 items-center justify-center rounded-full bg-ink px-5 text-[15px] font-medium text-ink-fg transition-colors ease-[var(--ease-out)] hover:bg-ink/88 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              Go to Settings
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-3 pb-1">
          <Input
            autoFocus
            value={text}
            onChange={(event) => handleTextChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="CS2040S PS3 due fri 2359 !2"
            aria-label="Quick add task"
            className="h-12 text-base"
          />

          {open && aiError && (
            <p role="alert" className="text-xs leading-relaxed text-text-muted">
              {aiError}
            </p>
          )}

          <div className="rounded-2xl bg-surface-2 p-4 ring-1 ring-hairline">
            <p
              className={clsx(
                "truncate text-[15px] font-medium",
                text.trim() ? "text-text" : "text-text-faint",
              )}
            >
              {text.trim() ? draft.title : "New task"}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <AnimatePresence mode="popLayout">
                {activeAiResult && (
                  <motion.span
                    key="ai-badge"
                    layout="position"
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    transition={SPRING_SNAPPY}
                    className="inline-flex"
                  >
                    <Badge tone="accent">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      AI
                    </Badge>
                  </motion.span>
                )}
                {draftModule && (
                  <motion.span
                    key={`mod-${draftModule.id}`}
                    layout="position"
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    transition={SPRING_SNAPPY}
                    className="inline-flex"
                  >
                    <ModuleBadge module={draftModule} />
                  </motion.span>
                )}
                <motion.span
                  key={`kind-${draft.kind}`}
                  layout="position"
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={SPRING_SNAPPY}
                  className="inline-flex"
                >
                  <Badge tone="neutral">
                    <KindIcon className="h-3 w-3" aria-hidden="true" />
                    {kindMeta.label}
                  </Badge>
                </motion.span>
                {draft.due && (
                  <motion.span
                    key={`due-${draft.due}-${draft.allDay}`}
                    layout="position"
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    transition={SPRING_SNAPPY}
                    className="inline-flex"
                  >
                    <Badge tone={dueTone}>
                      <CalendarDays className="h-3 w-3" aria-hidden="true" />
                      <span className="num">{formatDue(draft.due, now)}</span>
                      {draft.allDay ? " · All day" : ""}
                    </Badge>
                  </motion.span>
                )}
                <motion.span
                  key={`prio-${draft.priority}`}
                  layout="position"
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={SPRING_SNAPPY}
                  className={clsx(
                    "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4",
                    PRIORITY_META[draft.priority].className,
                  )}
                >
                  <Flag className="h-3 w-3" aria-hidden="true" />
                  {PRIORITY_META[draft.priority].label}
                </motion.span>
              </AnimatePresence>
            </div>
            {ai.enabled && !activeAiResult && shouldOfferAi(text, parsed) && (
              <div className="mt-3">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={aiLoading}
                  disabled={aiLoading}
                  leftIcon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => {
                    void handleParseWithAi();
                  }}
                >
                  {aiLoading ? "Creating…" : "Create with AI"}
                </Button>
              </div>
            )}
          </div>

          <p className="text-xs leading-relaxed text-text-faint">
            Try: CS2040S PS3 due fri 2359 !2
          </p>
        </div>
      )}
    </Sheet>
  );
}

export default QuickAddSheet;
