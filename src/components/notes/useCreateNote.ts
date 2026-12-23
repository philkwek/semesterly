"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { newId } from "@/lib/id";
import type { ID, Module } from "@/lib/types";

export interface CreateNoteInput {
  title?: string;
  /** Replaces the default body. */
  body?: string;
  taskIds?: ID[];
  /** Overrides the current teaching week (use null for no week). */
  week?: number | null;
}

export interface UseCreateNoteResult {
  createNote: (input?: CreateNoteInput) => ID | null;
}

/**
 * Creates a module note, navigates to it at once and toasts if the write is
 * rejected. The in-flight guard resets whenever the host view is shown again,
 * because Activity keeps refs alive across navigations.
 */
export function useCreateNote(
  module: Pick<Module, "id" | "semesterId"> | null,
): UseCreateNoteResult {
  const router = useRouter();
  const { addNote, settings } = useData();
  const { noteTitleHeading } = settings;
  const { week } = useSemester();
  const { toast } = useToast();
  const creatingRef = useRef(false);
  const moduleId = module?.id ?? null;
  const semesterId = module?.semesterId ?? null;
  const currentWeek = week?.kind === "teaching" ? week.week : null;

  useEffect(() => {
    creatingRef.current = false;
  }, []);

  const createNote = useCallback(
    (input?: CreateNoteInput) => {
      if (moduleId === null || semesterId === null || creatingRef.current) {
        return null;
      }
      creatingRef.current = true;
      const id = newId();
      const title = input?.title ?? "";
      const promise = addNote(
        {
          semesterId,
          moduleId,
          title,
          body: input?.body ?? (noteTitleHeading && title ? `# ${title}\n\n` : ""),
          week: input?.week !== undefined ? input.week : currentWeek,
          taskIds: input?.taskIds ?? [],
        },
        id,
      );
      router.push(`/modules/${moduleId}/notes/${id}`);
      void promise.catch(() => {
        creatingRef.current = false;
        toast({ title: "Could not create note", description: "Please try again." });
      });
      return id;
    },
    [addNote, currentWeek, moduleId, noteTitleHeading, router, semesterId, toast],
  );

  return { createNote };
}
