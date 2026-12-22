"use client";

import { useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ExternalLink, FileText, MapPin, Plus } from "lucide-react";
import { formatWeeks } from "@/components/automations/format";
import { useCreateNote } from "@/components/notes/useCreateNote";
import { Button, ModuleBadge, Sheet } from "@/components/ui";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { getAcademicWeek } from "@/lib/academic";
import { buildCalendarItems } from "@/lib/calendarItems";
import { addDays, startOfDay } from "@/lib/dates";
import type { ClassSlot } from "@/lib/types";

export interface ClassTarget {
  slot: ClassSlot;
  /** Day of the class that was clicked. null = the weekly slot (timetable view). */
  date: Date | null;
}

export type OpenClass = (slot: ClassSlot, date: Date | null) => void;

/** State for the class modal. The last class is kept while the sheet animates out. */
export function useClassSheet() {
  const [target, setTarget] = useState<ClassTarget | null>(null);
  const [open, setOpen] = useState(false);
  return {
    openClass: ((slot, date) => {
      setTarget({ slot, date });
      setOpen(true);
    }) as OpenClass,
    sheetProps: { target, open, onClose: () => setOpen(false) },
  };
}

export interface ClassDetailsSheetProps {
  target: ClassTarget | null;
  open: boolean;
  onClose: () => void;
}

export function ClassDetailsSheet({ target, open, onClose }: ClassDetailsSheetProps) {
  const { semester, moduleById, now } = useSemester();
  const { notes } = useData();
  const slot = target?.slot ?? null;
  const mod = slot ? moduleById(slot.moduleId) : null;
  const { createNote } = useCreateNote(mod);

  // The timetable has no date, so use the next time this class meets.
  const date =
    target?.date ??
    (slot && semester
      ? (buildCalendarItems({
          tasks: [],
          slots: [slot],
          semester,
          from: startOfDay(now),
          to: addDays(now, 366),
        }).find((item) => (item.end ?? item.start) > now)?.start ?? null)
      : null);
  const academic = semester && date ? getAcademicWeek(semester, date) : null;
  const week = academic?.kind === "teaching" ? academic.week : null;

  const weekLabel = week !== null && `Week ${week}`;
  const toTitle = (parts: unknown[]) => parts.filter(Boolean).join(" ");
  const noteName = toTitle([mod?.code, weekLabel, slot?.lessonType, "Notes"]);
  // Notes made before the module code moved to the front still count.
  const oldNoteName = toTitle([weekLabel, mod?.code, slot?.lessonType, "Notes"]);
  const existingNote = notes.find(
    (note) =>
      note.kind === "note" &&
      note.moduleId === mod?.id &&
      (note.title === noteName || note.title === oldNoteName),
  );

  const venue = slot?.venue.trim() ?? "";
  const onNusmods = semester?.school === "NUS" && venue !== "";

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={slot ? `${mod ? `${mod.code} ` : ""}${slot.lessonType}` : "Class"}
      description={mod?.name}
    >
      {slot && (
        <div className="flex flex-col gap-4 py-1">
          <div className="surface-card flex flex-col gap-4 p-4 sm:p-5">
            {mod && (
              <div className="flex flex-wrap items-center gap-1.5">
                <ModuleBadge module={mod} />
                {slot.classNo && (
                  <span className="num text-xs text-text-muted">Class {slot.classNo}</span>
                )}
              </div>
            )}
            <div className="flex flex-col gap-1">
              <span className="label-mono">{target?.date ? "When" : "Next class"}</span>
              <p className="num text-sm leading-relaxed text-text">
                {week !== null && `Week ${week} · `}
                {date ? `${format(date, "EEE d MMM")} · ` : ""}
                {slot.start}–{slot.end}
              </p>
              <p className="num text-xs text-text-muted">Runs {formatWeeks(slot.weeks)}</p>
            </div>
            <div className="flex flex-col gap-1">
              <span className="label-mono">Location</span>
              {onNusmods ? (
                <a
                  href={`https://nusmods.com/venues/${encodeURIComponent(venue)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-sm text-sm font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {venue}
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="sr-only">(show on NUSMods, opens in a new tab)</span>
                </a>
              ) : (
                <p className="text-sm text-text">{venue || "Venue TBC"}</p>
              )}
            </div>
          </div>

          {mod && (
            <div className="flex flex-wrap items-center gap-2">
              {existingNote ? (
                <Link
                  href={`/modules/${mod.id}/notes/${existingNote.id}`}
                  prefetch
                  onClick={onClose}
                  className="pressable inline-flex h-11 min-w-0 items-center gap-2 rounded-full bg-ink px-5 text-[15px] font-medium text-ink-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Open {week !== null ? `Week ${week} ` : ""}note</span>
                </Link>
              ) : (
                <Button
                  onClick={() => {
                    createNote({ title: noteName, week });
                    onClose();
                  }}
                  leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                >
                  New {week !== null ? `Week ${week} ` : ""}note
                </Button>
              )}
              <Link
                href={`/modules/${mod.id}`}
                prefetch
                onClick={onClose}
                className="pressable inline-flex h-11 items-center rounded-full px-4 text-[15px] font-medium text-text-muted hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                Open module
              </Link>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
