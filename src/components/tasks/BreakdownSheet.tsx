"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { LoaderCircle, Plus, Sparkles } from "lucide-react";
import { Button, Checkbox, Input, Sheet, Skeleton } from "@/components/ui";
import { useSemester } from "@/hooks/useSemester";
import { aiErrorMessage, aiPost } from "@/lib/ai/client";
import { AI_LIMITS } from "@/lib/ai/contract";
import type { BreakdownRequest, BreakdownResponse } from "@/lib/ai/contract";
import { scheduleBreakdown, toSubtasks } from "@/lib/ai/breakdownSchedule";
import type { ScheduledStep } from "@/lib/ai/breakdownSchedule";
import { newId } from "@/lib/id";
import type { ClassSlot, ISODateTime, Semester, Subtask, Task } from "@/lib/types";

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

export interface BreakdownSheetProps {
  open: boolean;
  task: Task;
  onClose: () => void;
  onAccept: (subtasks: Subtask[]) => void;
}

interface ReviewStep {
  key: string;
  step: ScheduledStep;
  title: string;
  checked: boolean;
}

/**
 * "Break down" sheet: asks AI for dated steps, schedules them in code, then
 * lets the user edit/untick each step before appending them as subtasks.
 */
export function BreakdownSheet({ open, ...rest }: BreakdownSheetProps) {
  if (!open) return null;
  return <BreakdownSheetInner key={rest.task.id} {...rest} />;
}

function BreakdownSheetInner({ task, onClose, onAccept }: Omit<BreakdownSheetProps, "open">) {
  const { semester, slots, moduleById } = useSemester();
  // Capture scheduling context once on open so the parent's 1-minute clock
  // re-renders do not restart the request.
  const [context] = useState<{
    semester: Semester | null;
    slots: ClassSlot[];
    moduleCode: string | null;
    existingSteps: string[];
  }>(() => ({
    semester,
    slots,
    moduleCode: moduleById(task.moduleId)?.code ?? null,
    existingSteps: task.subtasks.map((subtask) => subtask.title),
  }));

  const [status, setStatus] = useState<"loading" | "review" | "error">(() =>
    task.due ? "loading" : "error",
  );
  const [error, setError] = useState<string | null>(() =>
    task.due ? null : "This task has no due date.",
  );
  const [steps, setSteps] = useState<ReviewStep[]>([]);
  const [attempt, setAttempt] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);

  const { semester: capturedSemester, slots: capturedSlots, moduleCode, existingSteps } = context;
  const { title, notes, kind, due } = task;

  useEffect(() => {
    if (!due) return;
    const controller = new AbortController();
    controllerRef.current = controller;

    void (async () => {
      try {
        const requestNow = new Date();
        const response = await aiPost<BreakdownRequest, BreakdownResponse>(
          "/api/ai/breakdown",
          {
            title,
            notes: notes.slice(0, AI_LIMITS.breakdownNotesMaxChars),
            kind,
            moduleCode,
            due,
            now: toLocalIsoDateTime(requestNow),
            existingSteps,
          },
          { signal: controller.signal },
        );
        if (controller.signal.aborted || controllerRef.current !== controller) return;
        const scheduled = scheduleBreakdown(response.steps, {
          due,
          now: requestNow,
          semester: capturedSemester,
          slots: capturedSlots,
        });
        setSteps(
          scheduled.map((step, index) => ({
            key: `${index}-${step.byDate}`,
            step,
            title: step.title,
            checked: true,
          })),
        );
        setStatus("review");
      } catch (err) {
        if (controller.signal.aborted || controllerRef.current !== controller) return;
        if (isAbortError(err)) return;
        setError(aiErrorMessage(err));
        setStatus("error");
      } finally {
        if (controllerRef.current === controller) {
          controllerRef.current = null;
        }
      }
    })();

    // Closing unmounts the inner sheet; abort the in-flight request.
    return () => {
      controller.abort();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [attempt, title, notes, kind, due, moduleCode, capturedSemester, capturedSlots, existingSteps]);

  const retry = () => {
    if (!due) return;
    setError(null);
    setSteps([]);
    setStatus("loading");
    setAttempt((value) => value + 1);
  };

  const toggleStep = (key: string, checked: boolean) => {
    setSteps((prev) => prev.map((item) => (item.key === key ? { ...item, checked } : item)));
  };

  const setStepTitle = (key: string, value: string) => {
    setSteps((prev) => prev.map((item) => (item.key === key ? { ...item, title: value } : item)));
  };

  const selectedCount = steps.filter((item) => item.checked && item.title.trim() !== "").length;

  const handleAdd = () => {
    const chosen: ScheduledStep[] = steps
      .filter((item) => item.checked && item.title.trim() !== "")
      .map((item) => {
        const cleanTitle = item.title.trim();
        return {
          ...item.step,
          title: cleanTitle,
          subtaskTitle: `${cleanTitle} · by ${item.step.label}`,
        };
      });
    if (chosen.length === 0) return;
    onAccept(toSubtasks(chosen, newId));
    onClose();
  };

  const footer = (
    <div className="flex items-center justify-between gap-2">
      <Button variant="secondary" size="md" onClick={onClose}>
        Cancel
      </Button>
      <Button
        size="md"
        onClick={handleAdd}
        disabled={selectedCount === 0}
        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
      >
        Add {selectedCount} step{selectedCount === 1 ? "" : "s"}
      </Button>
    </div>
  );

  return (
    <Sheet
      open
      onClose={onClose}
      title="Break down task"
      description={task.title}
      className="sm:max-w-xl"
      footer={footer}
    >
      {status === "loading" && (
        <div className="flex flex-col gap-3 py-2" aria-live="polite">
          <div className="flex items-center gap-2.5">
            <LoaderCircle
              className="h-4 w-4 shrink-0 animate-spin text-accent"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-text">Planning steps…</p>
          </div>
          <div className="flex flex-col gap-2 rounded-2xl bg-surface-2 p-4 ring-1 ring-hairline">
            <Skeleton className="h-10 w-full rounded-xl" />
            <Skeleton className="h-10 w-full rounded-xl" />
            <Skeleton className="h-10 w-5/6 rounded-xl" />
          </div>
        </div>
      )}

      {status === "error" && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl bg-danger-soft p-4 ring-1 ring-danger/20"
        >
          <p className="text-sm leading-relaxed text-danger">{error}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={retry}
              leftIcon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Try again
            </Button>
          </div>
        </div>
      )}

      {status === "review" && (
        <div className="flex flex-col gap-3 pb-1">
          {steps.length === 0 ? (
            <div className="rounded-2xl bg-surface-2 px-4 py-6 text-center ring-1 ring-hairline">
              <p className="text-sm font-medium text-text">No steps suggested</p>
              <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
                Try again, or add subtasks yourself.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {steps.map((item) => (
                <li
                  key={item.key}
                  className={clsx(
                    "rounded-2xl bg-surface-2 p-3 ring-1 transition-colors",
                    item.checked ? "ring-accent/40" : "ring-hairline",
                  )}
                >
                  <div className="flex items-start gap-3">
                    <Checkbox
                      checked={item.checked}
                      onChange={(checked) => toggleStep(item.key, checked)}
                      ariaLabel={`Include ${item.title || "step"}`}
                      className="mt-2"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <Input
                        value={item.title}
                        onChange={(event) => setStepTitle(item.key, event.target.value)}
                        aria-label="Step title"
                        className="h-10 font-medium"
                      />
                      <span className="text-xs text-text-muted">by {item.step.label}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Sheet>
  );
}

export default BreakdownSheet;
