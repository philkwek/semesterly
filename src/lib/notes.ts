import type { ID, Note, Task } from "@/lib/types";

/** Deterministic id of a module's single notepad, so two devices never create two. */
export function padId(moduleId: ID): ID {
  return `pad-${moduleId}`;
}

/** Row title for a note, falling back when the title is blank. */
export function noteTitle(note: Pick<Note, "title">): string {
  const trimmed = note.title.trim();
  return trimmed === "" ? "Untitled note" : note.title;
}

/** Title of a duplicated note. A blank title stays blank. */
export function copyTitle(title: string): string {
  return title.trim() === "" ? "" : `${title.trim()} (copy)`;
}

/** Download filename for a note, safe on Windows, macOS and phones. */
export function noteFileName(title: string): string {
  const cleaned = title
    .replace(/[\u0000-\u001f\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+/, "");
  // By code point, so an emoji is never cut in half.
  const name = Array.from(cleaned).slice(0, 100).join("").trim();
  return `${name || "Untitled note"}.md`;
}

type IdRef = ID | { id: ID };

function resolveId(ref: IdRef): ID {
  return typeof ref === "string" ? ref : ref.id;
}

/** Adds a task link without duplicates, keeping existing link order. */
export function linkTask(taskIds: readonly ID[], task: IdRef): ID[] {
  const taskId = resolveId(task);
  const unique: ID[] = [];
  const seen = new Set<ID>();
  for (const id of taskIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
  }
  if (!seen.has(taskId)) unique.push(taskId);
  return unique;
}

/** Removes a task link, keeping the order of the remaining links. */
export function unlinkTask(taskIds: readonly ID[], task: IdRef): ID[] {
  const taskId = resolveId(task);
  return taskIds.filter((id) => id !== taskId);
}

/** Every note (kind "note") linked to the given task. */
export function notesForTask(notes: readonly Note[], task: IdRef): Note[] {
  const taskId = resolveId(task);
  return notes.filter(
    (note) => note.kind === "note" && note.taskIds.includes(taskId),
  );
}

/**
 * Tasks linked by a note, in link order. Ids that no longer match a task are
 * skipped but stay in storage so a task deletion can be undone.
 */
export function linkedTasks(
  noteOrTaskIds: Pick<Note, "taskIds"> | readonly ID[],
  tasks: readonly Task[],
): Task[] {
  const taskIds: readonly ID[] = Array.isArray(noteOrTaskIds)
    ? noteOrTaskIds
    : (noteOrTaskIds as Pick<Note, "taskIds">).taskIds;
  const byId = new Map<ID, Task>();
  for (const task of tasks) byId.set(task.id, task);

  const result: Task[] = [];
  const seen = new Set<ID>();
  for (const id of taskIds) {
    if (seen.has(id)) continue;
    const task = byId.get(id);
    if (!task) continue;
    seen.add(id);
    result.push(task);
  }
  return result;
}
