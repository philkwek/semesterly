"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import clsx from "clsx";
import {
  Copy,
  ArrowLeft,
  CalendarDays,
  Download,
  Ellipsis,
  FileText,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  Button,
  EmptyState,
  Menu,
  Select,
  Sheet,
  Skeleton,
  STATUS_LABEL,
  useToast,
} from "@/components/ui";
import type { MenuItem, SelectOption } from "@/components/ui";
import {
  MarkdownEditor,
  MarkdownView,
  SaveStatus,
  combineAutosaveStatus,
  useAutosave,
} from "@/components/notes";
import { useOrganiseNote } from "@/components/notes/useOrganiseNote";
import { TaskEditor } from "@/components/tasks";
import { useData } from "@/data/provider";
import { useAiAvailable } from "@/hooks/useAiAvailable";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useSemester } from "@/hooks/useSemester";
import { weekOptions } from "@/lib/academic";
import { formatShortDate, toLocalIsoDateTime } from "@/lib/dates";
import { useCreateNote } from "@/components/notes";
import { downloadMarkdown } from "@/lib/noteExport";
import { copyTitle, linkedTasks, linkTask, unlinkTask } from "@/lib/notes";
import type { ID, Module, Note, Semester, Task } from "@/lib/types";

function NotePageSkeleton() {
  return (
    <>
      <div className="mt-[max(0.875rem,env(safe-area-inset-top))] sm:mt-0 mb-3">
        <Skeleton className="h-4 w-20" />
      </div>
      <div className="mb-4 flex items-start justify-between gap-3">
        <Skeleton className="h-9 w-56 max-w-full" />
        <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
      </div>
      <div className="mb-5 flex items-center gap-3">
        <Skeleton className="h-9 w-24 rounded-full" />
        <Skeleton className="h-4 w-16" />
      </div>
      <Skeleton className="h-72 w-full rounded-[11px]" />
    </>
  );
}

const BACK_LINK_CLASS =
  "pressable mt-[max(0.875rem,env(safe-area-inset-top))] sm:mt-0 mb-3 inline-flex items-center gap-1.5 rounded-sm text-[13px] text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50";

const BACK_BUTTON_CLASS =
  "pressable inline-flex h-11 shrink-0 select-none items-center justify-center whitespace-nowrap rounded-full bg-ink px-5 text-[15px] font-medium text-ink-fg transition-colors hover:bg-ink/88 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg";

function linkedTaskDue(task: Task): string | null {
  if (!task.due) return null;
  const parsed = new Date(task.due);
  if (Number.isNaN(parsed.getTime())) return null;
  return formatShortDate(parsed);
}

function formatNoteDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "unknown";
  const time = toLocalIsoDateTime(parsed).slice(11, 16);
  return `${formatShortDate(parsed)} ${parsed.getFullYear()}, ${time}`;
}

export default function NotePage() {
  const routeParams = useParams<{ id: string; noteId: string }>();
  const rawId: string | string[] | undefined = routeParams?.id;
  const rawNoteId: string | string[] | undefined = routeParams?.noteId;
  const moduleId = Array.isArray(rawId) ? rawId[0] ?? "" : rawId ?? "";
  const noteId = Array.isArray(rawNoteId) ? rawNoteId[0] ?? "" : rawNoteId ?? "";

  const { ready, notes, semesters } = useData();
  const { semester, allModules } = useSemester();
  const [leaving, setLeaving] = useState(false);

  // Activity runs this cleanup when the page is hidden. Reset there so a
  // delete followed by Undo or reopening never sticks on the skeleton, while
  // the skeleton still covers the gap between delete and navigation.
  useEffect(() => {
    return () => {
      setLeaving(false);
    };
  }, [moduleId, noteId]);

  const mod = useMemo(
    () => allModules.find((candidate) => candidate.id === moduleId) ?? null,
    [allModules, moduleId],
  );
  const note = useMemo(
    () =>
      notes.find(
        (candidate) =>
          candidate.id === noteId &&
          candidate.kind === "note" &&
          candidate.moduleId === moduleId,
      ) ?? null,
    [moduleId, noteId, notes],
  );
  const moduleSemester = useMemo(
    () =>
      mod
        ? semesters.find((candidate) => candidate.id === mod.semesterId) ?? semester
        : semester,
    [mod, semester, semesters],
  );

  if (!ready || (leaving && !note)) return <NotePageSkeleton />;

  const backHref = mod ? `/modules/${moduleId}?tab=notes` : "/modules";

  if (!mod || !note || !moduleSemester) {
    return (
      <EmptyState
        icon={FileText}
        title="Note not found"
        description="It may have been deleted, or it belongs to another module."
        action={
          <Link href={backHref} className={BACK_BUTTON_CLASS}>
            {mod ? "Back to notes" : "Back to modules"}
          </Link>
        }
      />
    );
  }

  return (
    <NoteEditor
      key={note.id}
      note={note}
      module={mod}
      semester={moduleSemester}
      onLeaving={() => setLeaving(true)}
    />
  );
}

interface NoteEditorProps {
  note: Note;
  module: Module;
  semester: Semester;
  onLeaving: () => void;
}

function NoteEditor({ note, module, semester, onLeaving }: NoteEditorProps) {
  const router = useRouter();
  const { tasks, updateNote, deleteNote, restoreNote } = useData();
  const { toast } = useToast();
  const ai = useAiAvailable();
  const { createNote } = useCreateNote(module);
  const [openedTask, setOpenedTask] = useState<Task | null>(null);
  const isSm = useMediaQuery("(min-width: 640px)");

  // Activity keeps refs and state across navigations; close the task sheet
  // when this note page is hidden so it cannot linger over another route.
  useEffect(() => {
    return () => {
      setOpenedTask(null);
    };
  }, []);

  const saveTitle = useCallback(
    (value: string) => updateNote(note.id, { title: value }),
    [note.id, updateNote],
  );
  const saveBody = useCallback(
    (value: string) => updateNote(note.id, { body: value }),
    [note.id, updateNote],
  );

  const {
    draft: titleDraft,
    setDraft: setTitleDraft,
    status: titleStatus,
    flush: flushTitle,
    retry: retryTitle,
  } = useAutosave({ value: note.title, onSave: saveTitle });
  const {
    draft: bodyDraft,
    setDraft: setBodyDraft,
    status: bodyStatus,
    flush: flushBody,
    retry: retryBody,
  } = useAutosave({ value: note.body, onSave: saveBody });

  const {
    organise,
    organising,
    canOrganise,
    preview,
    apply,
    discard,
    undo,
  } = useOrganiseNote({
    title: titleDraft,
    body: bodyDraft,
    setBody: setBodyDraft,
  });

  const combinedStatus = combineAutosaveStatus(titleStatus, bodyStatus);
  const retryBoth = useCallback(() => {
    retryTitle();
    retryBody();
  }, [retryBody, retryTitle]);

  const weekSelectOptions: SelectOption<string>[] = useMemo(
    () => [
      { value: "none", label: "None" },
      ...weekOptions(semester).map((option) => ({
        value: String(option.value),
        label: option.label,
      })),
    ],
    [semester],
  );

  const linkedTaskList = useMemo(() => linkedTasks(note, tasks), [note, tasks]);
  const candidateTaskOptions: SelectOption<string>[] = useMemo(() => {
    const moduleTasks = tasks.filter((task) => task.moduleId === module.id);
    const unlinked = moduleTasks.filter((task) => !note.taskIds.includes(task.id));
    const open = unlinked.filter((task) => task.status !== "done");
    const done = unlinked.filter((task) => task.status === "done");
    return [...open, ...done].map((task) => ({
      value: task.id,
      label: task.title,
    }));
  }, [module.id, note.taskIds, tasks]);

  const weekValue = note.week === null ? "none" : String(note.week);
  const initialMode = note.body.trim() === "" ? "write" : "preview";
  const isBlank =
    titleDraft.trim() === "" && bodyDraft.trim() === "";
  const hasLinkedTasks = linkedTaskList.length > 0;

  const handleWeekChange = (value: string) => {
    const nextWeek = value === "none" ? null : Number(value);
    void updateNote(note.id, { week: nextWeek }).catch(() => {
      toast({ title: "Could not save note", description: "Please try again." });
    });
  };

  const handleLinkTask = (taskId: string) => {
    void updateNote(note.id, {
      taskIds: linkTask(note.taskIds, taskId),
    }).catch(() => {
      toast({ title: "Could not link task", description: "Please try again." });
    });
  };

  const handleUnlinkTask = (taskId: ID) => {
    void updateNote(note.id, {
      taskIds: unlinkTask(note.taskIds, taskId),
    }).catch(() => {
      toast({ title: "Could not unlink task", description: "Please try again." });
    });
  };

  const closeOpenedTask = useCallback(() => {
    setOpenedTask(null);
  }, []);

  const handleDelete = () => {
    const title = titleDraft.trim() === "" ? "Untitled note" : titleDraft;
    const latestNote: Note = {
      ...note,
      title: titleDraft,
      body: bodyDraft,
      updatedAt: new Date().toISOString(),
    };
    onLeaving();
    void deleteNote(note.id).catch(() => {
      toast({ title: "Could not delete note", description: "Please try again." });
    });
    toast({
      title: `Deleted · ${title}`,
      action: {
        label: "Undo",
        onClick: () => {
          void restoreNote(latestNote).catch(() => {
            toast({ title: "Could not restore note", description: "Please try again." });
          });
        },
      },
    });
    router.push(`/modules/${module.id}?tab=notes`);
  };

  const handleBackClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    if (!isBlank || hasLinkedTasks) {
      flushTitle();
      flushBody();
      return;
    }
    event.preventDefault();
    onLeaving();
    void deleteNote(note.id).catch(() => {});
    router.push(`/modules/${module.id}?tab=notes`);
  };

  const handleDownload = () => downloadMarkdown(titleDraft, bodyDraft);

  const handleDuplicate = () => {
    flushTitle();
    flushBody();
    createNote({
      title: copyTitle(titleDraft),
      body: bodyDraft,
      week: note.week,
      taskIds: note.taskIds,
    });
  };

  const menuItems: MenuItem[] = [
    // Phones have no room for a second header button.
    ...(ai.enabled && !isSm
      ? [
          {
            label: "Organise",
            icon: Sparkles,
            disabled: organising || !canOrganise,
            onSelect: () => {
              void organise();
            },
          },
        ]
      : []),
    ...(undo !== null
      ? [{ label: "Undo organise", icon: RotateCcw, onSelect: undo }]
      : []),
    ...(isSm
      ? []
      : [{ label: "Download as Markdown", icon: Download, onSelect: handleDownload }]),
    { label: "Duplicate", icon: Copy, onSelect: handleDuplicate },
    {
      label: "Delete",
      icon: Trash2,
      danger: true,
      onSelect: handleDelete,
    },
  ];

  return (
    <div className="animate-note-in">
      <Link
        href={`/modules/${module.id}?tab=notes`}
        onClick={handleBackClick}
        prefetch
        className={BACK_LINK_CLASS}
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        All notes
      </Link>

      <div className="mb-2 flex items-start justify-between gap-2">
        {/* The hidden copy sizes the grid cell, so the textarea grows as the title wraps. */}
        {/* The padding centres the first line on the 44px buttons. */}
        <div className="grid min-w-0 flex-1 py-[calc((2.75rem-1lh)/2)] font-note-display text-[26px] sm:text-[32px]">
          <span
            aria-hidden="true"
            className="invisible whitespace-pre-wrap wrap-anywhere [grid-area:1/1]"
          >
            {titleDraft || "Untitled note"}{" "}
          </span>
          <textarea
            rows={1}
            value={titleDraft}
            onChange={(event) =>
              setTitleDraft(event.target.value.replace(/[\r\n]+/g, " "))
            }
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
            placeholder="Untitled note"
            aria-label="Note title"
            autoFocus={note.title.trim() === "" && note.body.trim() === ""}
            className="w-full min-w-0 resize-none overflow-hidden rounded-md border-0 bg-transparent p-0 wrap-anywhere text-text [grid-area:1/1] placeholder:text-text-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
          />
        </div>
        {isSm && (
          <>
            {ai.enabled && (
              <Button
                size="sm"
                variant="ghost"
                // 36px tall in a row of 44px buttons.
                className="mt-1"
                loading={organising}
                disabled={!canOrganise}
                onClick={() => {
                  void organise();
                }}
                leftIcon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
              >
                Organise
              </Button>
            )}
            <Button
              size="icon"
              variant="ghost"
              onClick={handleDownload}
              aria-label="Download as Markdown"
              title="Download as Markdown"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
            </Button>
          </>
        )}
        <Menu
          trigger={<Ellipsis className="h-4 w-4" aria-hidden="true" />}
          items={menuItems}
          align="end"
          ariaLabel={`Actions for ${titleDraft.trim() || "Untitled note"}`}
        />
      </div>

      <p className="mb-2 flex flex-wrap gap-x-3 text-xs text-text-muted">
        <span>
          Created <span className="num">{formatNoteDate(note.createdAt)}</span>
        </span>
        <span>
          Last edited <span className="num">{formatNoteDate(note.updatedAt)}</span>
        </span>
      </p>

      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 border-b-[0.5px] border-hairline pb-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <CalendarDays
            className="h-4 w-4 shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <Select<string>
            ariaLabel="Week"
            variant="ghost"
            searchable={false}
            value={weekValue}
            onChange={handleWeekChange}
            options={weekSelectOptions}
            className="min-w-0 max-w-full"
          />
        </div>
        <SaveStatus
          status={combinedStatus}
          onRetry={retryBoth}
          className="min-w-0"
        />
        {!isSm && ai.enabled && organising && (
          <span
            aria-live="polite"
            className="inline-flex min-h-5 items-center text-xs text-text-muted"
          >
            Organising…
          </span>
        )}
      </div>

      <div className="surface-card mb-5 flex flex-col gap-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="label-mono">Linked tasks</span>
          {candidateTaskOptions.length > 0 && (
            <Select<string>
              ariaLabel="Link task"
              variant="ghost"
              searchable
              placeholder="Link task"
              value=""
              onChange={handleLinkTask}
              options={candidateTaskOptions}
              className="h-9 min-w-0 max-w-full"
            />
          )}
        </div>
        {linkedTaskList.length === 0 ? (
          <p className="text-sm text-text-muted">No linked tasks</p>
        ) : (
          <ul className="flex flex-col divide-hairline">
            {linkedTaskList.map((task) => {
              const due = linkedTaskDue(task);
              return (
                <li
                  key={task.id}
                  className="flex min-h-[44px] items-center gap-2 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => setOpenedTask(task)}
                    className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-[8px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={clsx(
                          "h-2 w-2 shrink-0 rounded-full",
                          task.status === "done"
                            ? "bg-success"
                            : task.status === "doing"
                              ? "bg-warning"
                              : "border border-border-strong bg-transparent",
                        )}
                        aria-hidden="true"
                      />
                      <span
                        className={clsx(
                          "min-w-0 truncate text-sm font-medium",
                          task.status === "done"
                            ? "text-text-muted line-through"
                            : "text-text",
                        )}
                      >
                        {task.title}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-4 text-xs text-text-muted">
                      <span>{STATUS_LABEL[task.status]}</span>
                      {due !== null && (
                        <>
                          <span aria-hidden="true" className="text-text-faint">
                            ·
                          </span>
                          <span className="num">Due {due}</span>
                        </>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUnlinkTask(task.id)}
                    aria-label={`Unlink ${task.title}`}
                    className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-text-faint transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <MarkdownEditor
        key={note.id}
        value={bodyDraft}
        onChange={setBodyDraft}
        initialMode={initialMode}
        placeholder="Start writing…"
        ariaLabel="Note body"
        minRows={12}
      />

      <Sheet
        open={preview !== null}
        onClose={discard}
        title="Organised note"
        description="Your note stays as it is until you apply this."
        className="sm:max-w-xl"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={discard}>
              Cancel
            </Button>
            <Button onClick={apply}>Apply</Button>
          </div>
        }
      >
        <MarkdownView source={preview ?? ""} />
      </Sheet>

      <TaskEditor
        open={openedTask !== null}
        task={openedTask}
        onClose={closeOpenedTask}
      />
    </div>
  );
}
