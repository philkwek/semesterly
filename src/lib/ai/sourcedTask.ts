import type { NewTask } from "@/data/contract";
import { idFromSourceRef } from "@/lib/id";
import type { ISODateTime, Task } from "@/lib/types";

/**
 * The task to save for an outline or announcement item, under an id taken from
 * its sourceRef so a retry cannot add it twice. A task already saved under that
 * id is returned untouched. Null means the id belongs to a task that now differs
 * (the user edited it), so the caller should add a separate one.
 */
export function planSourcedTask(input: NewTask, tasks: Task[], nowIso: ISODateTime): Task | null {
  if (!input.sourceRef) return null;
  const id = idFromSourceRef(input.sourceRef);
  const existing = tasks.find((task) => task.id === id);
  if (!existing) return { ...input, id, createdAt: nowIso, updatedAt: nowIso };
  const same =
    existing.semesterId === input.semesterId &&
    existing.moduleId === input.moduleId &&
    existing.title === input.title &&
    existing.due === input.due;
  return same ? existing : null;
}
