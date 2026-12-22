"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Link2, Ellipsis, Plus, Search, SearchX, StickyNote, Trash2 } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  Input,
  Menu,
  useToast,
} from "@/components/ui";
import type { MenuItem } from "@/components/ui";
import { useData } from "@/data/provider";
import { formatShortDate } from "@/lib/dates";
import { linkedTasks, noteTitle } from "@/lib/notes";
import type { Module, Note } from "@/lib/types";
import { noteExcerpt } from "./noteText";
import { useCreateNote } from "./useCreateNote";

export interface NotesListProps {
  module: Module;
  /** This module's notes with kind "note". */
  notes: Note[];
  className?: string;
}

function updatedTime(note: Note): number {
  const ms = Date.parse(note.updatedAt);
  return Number.isFinite(ms) ? ms : 0;
}

export function NotesList({ module, notes, className }: NotesListProps) {
  const { tasks, deleteNote, restoreNote } = useData();
  const { toast } = useToast();
  const { createNote } = useCreateNote(module);
  const [query, setQuery] = useState("");

  const sortedNotes = useMemo(
    () => [...notes].sort((a, b) => updatedTime(b) - updatedTime(a)),
    [notes],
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

  const handleDelete = (note: Note) => {
    const title = noteTitle(note);
    void deleteNote(note.id).catch(() => {
      toast({ title: "Could not delete note", description: "Please try again." });
    });
    toast({
      title: `Deleted · ${title}`,
      action: {
        label: "Undo",
        onClick: () => {
          void restoreNote(note).catch(() => {
            toast({ title: "Could not restore note", description: "Please try again." });
          });
        },
      },
    });
  };

  return (
    <section className={className}>
      <div className="mb-3 flex items-center justify-between gap-3 px-1">
        <p className="label-mono">Notes</p>
        <Button
          size="sm"
          variant="secondary"
          onClick={handleNewNote}
          leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
        >
          New note
        </Button>
      </div>

      {notes.length > 0 && (
        <div className="relative mb-3">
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
            const edited = new Date(note.updatedAt);
            const hasDate = !Number.isNaN(edited.getTime());
            const linkedTaskCount = linkedTasks(note, tasks).length;
            const linkedLabel = `${linkedTaskCount} linked ${
              linkedTaskCount === 1 ? "task" : "tasks"
            }`;
            const menuItems: MenuItem[] = [
              {
                label: "Delete",
                icon: Trash2,
                danger: true,
                onSelect: () => handleDelete(note),
              },
            ];

            return (
              <div
                key={note.id}
                className="group relative flex min-h-[44px] items-center gap-2 px-4 py-3 transition-colors duration-150 ease-[var(--ease-out)] hover:bg-surface-2/60"
              >
                <Link
                  href={`/modules/${module.id}/notes/${note.id}`}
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
                        Edited{" "}
                        <span className="num">{formatShortDate(edited)}</span>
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
                <Menu
                  trigger={<Ellipsis className="h-4 w-4" aria-hidden="true" />}
                  items={menuItems}
                  align="end"
                  ariaLabel={`Actions for ${title}`}
                />
              </div>
            );
          })}
        </Card>
      )}
    </section>
  );
}

export default NotesList;
