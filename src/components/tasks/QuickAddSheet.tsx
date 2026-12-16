"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { CalendarDays, Flag, Plus, SlidersHorizontal } from "lucide-react";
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
import { KIND_META, PRIORITY_META } from "@/lib/colors";
import { combineDateTime, formatDue } from "@/lib/dates";
import { parseQuickAdd } from "@/lib/quickadd";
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

  const [text, setText] = useState("");
  const [mode, setMode] = useState<"quick" | "full">("quick");
  const [fullPrefill, setFullPrefill] = useState<TaskPrefill | undefined>(undefined);
  const prevOpenRef = useRef(false);

  // Reset form state when opening (not on close) so the exit animation preserves content.
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setText("");
      setMode("quick");
      setFullPrefill(undefined);
    }
    prevOpenRef.current = open;
  }, [open]);

  const parsed = useMemo(() => parseQuickAdd(text, modules, now), [text, modules, now]);
  const prefillDue = useMemo(() => normalizePrefillDue(prefill?.due), [prefill?.due]);

  const draft = useMemo<QuickDraft>(() => {
    const prefillModuleId =
      prefill?.moduleId && modules.some((mod) => mod.id === prefill.moduleId)
        ? prefill.moduleId
        : null;
    return {
      title: parsed.title,
      moduleId: parsed.moduleId ?? prefillModuleId,
      kind: parsed.kind,
      due: parsed.due ?? prefillDue.due,
      allDay: parsed.due ? parsed.allDay : prefillDue.allDay,
      priority: parsed.priority,
    };
  }, [modules, parsed, prefill?.moduleId, prefillDue]);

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
      gradeWeight: null,
      focusDate: null,
      subtasks: [],
      url: null,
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
            onChange={(event) => setText(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="CS2040S PS3 due fri 2359 !2"
            aria-label="Quick add task"
            className="h-12 text-base"
          />

          <div className="rounded-2xl bg-bg-subtle p-4">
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
