"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Copy,
  Download,
  Ellipsis,
  Link2,
  Plus,
  ScanLine,
  Search,
  SearchX,
  StickyNote,
  Trash2,
} from "lucide-react";
import {
  Button,
  Card,
  Checkbox,
  EmptyState,
  Input,
  Menu,
  Select,
  useToast,
} from "@/components/ui";
import type { MenuItem, SelectOption } from "@/components/ui";
import { useData } from "@/data/provider";
import { useAiAvailable } from "@/hooks/useAiAvailable";
import { formatShortDate } from "@/lib/dates";
import { downloadBlob, downloadMarkdown, notesZip } from "@/lib/noteExport";
import { copyTitle, linkedTasks, noteTitle } from "@/lib/notes";
import type { Module, Note } from "@/lib/types";
import { NoteScanSheet } from "./NoteScanSheet";
import { noteExcerpt } from "./noteText";
import { useCreateNote } from "./useCreateNote";

export interface NotesListProps {
  module: Module;
  /** This module's notes with kind "note". */
  notes: Note[];
  className?: string;
}

type NoteSort = "updatedAt" | "createdAt";

const SORT_OPTIONS: SelectOption<NoteSort>[] = [
  { value: "updatedAt", label: "Recently edited" },
  { value: "createdAt", label: "Date created" },
];

const SORT_STORAGE_KEY = "semesterly:note-sort";

function loadSort(): NoteSort {
  try {
    return localStorage.getItem(SORT_STORAGE_KEY) === "createdAt" ? "createdAt" : "updatedAt";
  } catch {
    // No storage (server render, blocked storage): use the default.
    return "updatedAt";
  }
}

function noteTime(note: Note, key: NoteSort): number {
  const ms = Date.parse(note[key]);
  return Number.isFinite(ms) ? ms : 0;
}

export function NotesList({ module, notes, className }: NotesListProps) {
  const { tasks, addNote, deleteNote, restoreNote } = useData();
  const { toast } = useToast();
  const ai = useAiAvailable();
  const { createNote } = useCreateNote(module);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<NoteSort>(loadSort);
  const [scanOpen, setScanOpen] = useState(false);
  /** Ids ticked in select mode; null when not selecting. */
  const [selection, setSelection] = useState<ReadonlySet<string> | null>(null);

  // Activity keeps state across navigations; close the sheet when this page is
  // hidden, because its requests are cancelled then.
  useEffect(() => {
    return () => {
      setScanOpen(false);
      setSelection(null);
    };
  }, []);

  const sortedNotes = useMemo(
    () => [...notes].sort((a, b) => noteTime(b, sort) - noteTime(a, sort)),
    [notes, sort],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const visibleNotes = useMemo(() => {
    if (normalizedQuery === "") return sortedNotes;
    return sortedNotes.filter(
      (note) =>
        note.title.toLowerCase().includes(normalizedQuery) ||
        note.body.toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery, sortedNotes]);

  const handleNewNote = () => {
    createNote();
  };

  // Only what's on screen counts, so a search never hides a note from view and
  // still deletes it.
  const selecting = selection !== null && notes.length > 0;
  const selectedNotes = selecting ? visibleNotes.filter((note) => selection.has(note.id)) : [];
  const allSelected = selectedNotes.length > 0 && selectedNotes.length === visibleNotes.length;

  const toggleSelected = (id: string) => {
    setSelection((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const handleDelete = (deleted: Note[]) => {
    const what = deleted.length === 1 ? noteTitle(deleted[0]) : `${deleted.length} notes`;
    const failed = (verb: string) => () => {
      toast({
        title: `Could not ${verb} ${deleted.length === 1 ? "note" : "notes"}`,
        description: "Please try again.",
      });
    };
    void Promise.all(deleted.map((note) => deleteNote(note.id))).catch(failed("delete"));
    toast({
      title: `Deleted · ${what}`,
      duration: deleted.length > 1 ? 8000 : undefined,
      action: {
        label: "Undo",
        onClick: () => {
          void Promise.all(deleted.map(restoreNote)).catch(failed("restore"));
        },
      },
    });
  };

  const handleDownload = (chosen: Note[]) => {
    if (chosen.length === 1) downloadMarkdown(chosen[0].title, chosen[0].body);
    else downloadBlob(notesZip(chosen), `${module.code} notes.zip`);
  };

  const handleDuplicate = (note: Note) => {
    void addNote({
      semesterId: note.semesterId,
      moduleId: note.moduleId,
      title: copyTitle(note.title),
      body: note.body,
      week: note.week,
      taskIds: note.taskIds,
    }).catch(() => {
      toast({ title: "Could not duplicate note", description: "Please try again." });
    });
    toast({ title: `Duplicated · ${noteTitle(note)}` });
  };

  return (
    <section className={className}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="label-mono">Notes</p>
        <div className="flex items-center gap-2">
          {ai.enabled && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setScanOpen(true)}
              leftIcon={<ScanLine className="h-4 w-4" aria-hidden="true" />}
            >
              Scan notes
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={handleNewNote}
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          >
            New note
          </Button>
        </div>
      </div>

      {notes.length > 0 && (
        <div className="mb-3 flex flex-col gap-2">
          <div className="relative w-full">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search notes…"
              aria-label="Search notes"
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelection(selecting ? null : new Set())}
            >
              {selecting ? "Done" : "Select"}
            </Button>
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="text-[13px] text-text-muted">
              Sort by:
            </span>
            <div className="w-44">
              <Select<NoteSort>
                ariaLabel="Sort notes by"
                className="text-sm"
                value={sort}
                onChange={(next) => {
                  setSort(next);
                  try {
                    localStorage.setItem(SORT_STORAGE_KEY, next);
                  } catch {
                    // Remembering the choice is best effort.
                  }
                }}
                options={SORT_OPTIONS}
              />
            </div>
          </div>
          </div>
          {selecting && (
            <div
              role="group"
              aria-label="Selected notes"
              className="flex flex-wrap items-center gap-2 px-1"
            >
              <span aria-live="polite" className="num mr-auto w-full text-[13px] text-text-muted sm:w-auto">
                {selectedNotes.length} selected
              </span>
              <Button
                size="sm"
                variant="ghost"
                disabled={visibleNotes.length === 0}
                onClick={() =>
                  setSelection(new Set(allSelected ? [] : visibleNotes.map((note) => note.id)))
                }
              >
                {allSelected ? "Clear" : "Select all"}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={selectedNotes.length === 0}
                onClick={() => handleDownload(selectedNotes)}
                leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
              >
                Download
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={selectedNotes.length === 0}
                onClick={() => {
                  handleDelete(selectedNotes);
                  setSelection(null);
                }}
                leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
              >
                Delete
              </Button>
            </div>
          )}
        </div>
      )}

      {sortedNotes.length === 0 ? (
        <EmptyState
          icon={StickyNote}
          title="No notes yet"
          description="Write down hints, checklists or exam details for this module."
        />
      ) : visibleNotes.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No notes match"
          description="Try another search."
        />
      ) : (
        <Card bare className="divide-hairline overflow-hidden">
          {visibleNotes.map((note) => {
            const title = noteTitle(note);
            const excerpt = noteExcerpt(note.body);
            const date = new Date(note[sort]);
            const hasDate = !Number.isNaN(date.getTime());
            const linkedTaskCount = linkedTasks(note, tasks).length;
            const linkedLabel = `${linkedTaskCount} linked ${
              linkedTaskCount === 1 ? "task" : "tasks"
            }`;
            const menuItems: MenuItem[] = [
              { label: "Duplicate", icon: Copy, onSelect: () => handleDuplicate(note) },
              {
                label: "Download as Markdown",
                icon: Download,
                onSelect: () => handleDownload([note]),
              },
              {
                label: "Delete",
                icon: Trash2,
                danger: true,
                onSelect: () => handleDelete([note]),
              },
            ];

            return (
              <div
                key={note.id}
                className="group relative flex min-h-[44px] items-center gap-2 px-4 py-3 transition-colors duration-150 ease-[var(--ease-out)] hover:bg-surface-2/60"
              >
                {selecting && (
                  <Checkbox
                    size="sm"
                    checked={selection.has(note.id)}
                    onChange={() => toggleSelected(note.id)}
                    ariaLabel={`Select ${title}`}
                    className="mr-1"
                  />
                )}
                <Link
                  href={`/modules/${module.id}/notes/${note.id}`}
                  prefetch
                  onClick={(event) => {
                    // In select mode the whole row ticks the note.
                    if (!selecting) return;
                    event.preventDefault();
                    toggleSelected(note.id);
                  }}
                  className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <span className="truncate text-[15px] font-medium leading-6 text-text">
                    {title}
                  </span>
                  {excerpt !== "" && (
                    <span className="truncate text-[13px] leading-5 text-text-muted">
                      {excerpt}
                    </span>
                  )}
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-muted">
                    {note.week != null && (
                      <span className="num">Week {note.week}</span>
                    )}
                    {note.week != null && hasDate && (
                      <span aria-hidden="true" className="text-text-faint">
                        ·
                      </span>
                    )}
                    {hasDate && (
                      <span>
                        {sort === "createdAt" ? "Created" : "Edited"}{" "}
                        <span className="num">{formatShortDate(date)}</span>
                      </span>
                    )}
                    {(note.week != null || hasDate) && linkedTaskCount > 0 && (
                      <span aria-hidden="true" className="text-text-faint">
                        ·
                      </span>
                    )}
                    {linkedTaskCount > 0 && (
                      <span
                        role="img"
                        aria-label={linkedLabel}
                        title={linkedLabel}
                        className="num inline-flex items-center gap-1"
                      >
                        <Link2 className="h-3 w-3" aria-hidden="true" />
                        {linkedTaskCount}
                      </span>
                    )}
                  </span>
                </Link>
                {!selecting && (
                  <Menu
                    trigger={<Ellipsis className="h-4 w-4" aria-hidden="true" />}
                    items={menuItems}
                    align="end"
                    ariaLabel={`Actions for ${title}`}
                  />
                )}
              </div>
            );
          })}
        </Card>
      )}

      <NoteScanSheet
        open={scanOpen}
        module={module}
        onClose={() => setScanOpen(false)}
      />
    </section>
  );
}

export default NotesList;
