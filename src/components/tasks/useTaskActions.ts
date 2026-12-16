"use client";

import { useCallback, useMemo } from "react";
import { useToast } from "@/components/ui";
import { useData } from "@/data/provider";
import { toISODate } from "@/lib/dates";
import { newId } from "@/lib/id";
import type { Task, TaskStatus } from "@/lib/types";

export interface TaskActions {
  /** Set a task's status (restoring the previous status on Undo when completing). */
  setStatus(task: Task, status: TaskStatus): Promise<void>;
  /** Pin/unpin a task to today's focus. */
  setFocus(task: Task, on: boolean): Promise<void>;
  /** Delete a task with an Undo toast that re-inserts the same task. */
  remove(task: Task): Promise<void>;
  /** Create a fresh, open copy of a task. */
  duplicate(task: Task): Promise<void>;
}

export function useTaskActions(): TaskActions {
  const { addTask, updateTask, deleteTask, bulkUpsertTasks } = useData();
  const { toast } = useToast();

  const setStatus = useCallback(
    async (task: Task, nextStatus: TaskStatus) => {
      const prevStatus = task.status;
      await updateTask(task.id, { status: nextStatus });

      if (nextStatus === "done") {
        toast({
          title: `Completed · ${task.title}`,
          action: {
            label: "Undo",
            onClick: () => {
              void updateTask(task.id, { status: prevStatus });
            },
          },
        });
      }
    },
    [toast, updateTask],
  );

  const setFocus = useCallback(
    async (task: Task, on: boolean) => {
      const today = toISODate(new Date());
      await updateTask(task.id, { focusDate: on ? today : null });
    },
    [updateTask],
  );

  const remove = useCallback(
    async (task: Task) => {
      await deleteTask(task.id);
      toast({
        title: `Deleted · ${task.title}`,
        action: {
          label: "Undo",
          onClick: () => {
            void bulkUpsertTasks([task]);
          },
        },
      });
    },
    [bulkUpsertTasks, deleteTask, toast],
  );

  const duplicate = useCallback(
    async (task: Task) => {
      await addTask({
        semesterId: task.semesterId,
        moduleId: task.moduleId,
        title: `${task.title} (copy)`,
        notes: task.notes,
        kind: task.kind,
        status: "todo",
        priority: task.priority,
        due: task.due,
        allDay: task.allDay,
        start: task.start ?? null,
        gradeWeight: task.gradeWeight ?? null,
        focusDate: null,
        subtasks: task.subtasks.map((subtask) => ({
          id: newId(),
          title: subtask.title,
          done: false,
        })),
        url: task.url ?? null,
        source: "manual",
        sourceRef: null,
        completedAt: null,
      });
    },
    [addTask],
  );

  return useMemo(
    () => ({ setStatus, setFocus, remove, duplicate }),
    [setStatus, setFocus, remove, duplicate],
  );
}

export default useTaskActions;
