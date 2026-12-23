"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/ui";
import { aiPost, isAbortError } from "@/lib/ai/client";
import { AI_LIMITS } from "@/lib/ai/contract";
import type { OrganiseRequest, OrganiseResponse } from "@/lib/ai/contract";

export interface UseOrganiseNoteOptions {
  title: string;
  body: string;
  setBody: (body: string) => void;
}

export interface UseOrganiseNoteResult {
  organise: () => Promise<void>;
  organising: boolean;
  canOrganise: boolean;
  undo: (() => void) | null;
}

interface OrganisedNote {
  previous: string;
  result: string;
}

/**
 * Organises a note with the AI route. The user can keep typing while the
 * request runs: if the body has changed by the time the result lands, nothing
 * is applied. Undo only restores the old body while the organised result is
 * still there.
 */
export function useOrganiseNote({
  title,
  body,
  setBody,
}: UseOrganiseNoteOptions): UseOrganiseNoteResult {
  const { toast } = useToast();
  const [organising, setOrganising] = useState(false);
  const [organised, setOrganised] = useState<OrganisedNote | null>(null);

  const latestRef = useRef({ title, body, setBody, toast });
  useEffect(() => {
    latestRef.current = { title, body, setBody, toast };
  }, [title, body, setBody, toast]);

  const runningRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      const controller = abortRef.current;
      abortRef.current = null;
      runningRef.current = false;
      controller?.abort();
      setOrganising(false);
    };
  }, []);

  const restore = useCallback((previous: string, result: string) => {
    const latest = latestRef.current;
    if (latest.body !== result) {
      latest.toast({
        title: "Your note has changed since, so it can't be undone",
      });
      return;
    }
    latestRef.current = { ...latest, body: previous };
    latest.setBody(previous);
    setOrganised((current) =>
      current !== null && current.result === result ? null : current,
    );
  }, []);

  const organise = useCallback(async () => {
    if (runningRef.current) return;
    if (body.trim() === "") return;
    if (body.length > AI_LIMITS.organiseMaxChars) {
      toast({ title: "This note is too long to organise" });
      return;
    }

    runningRef.current = true;
    setOrganising(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await aiPost<OrganiseRequest, OrganiseResponse>(
        "/api/ai/organise",
        { title, body },
        { signal: controller.signal },
      );
      if (controller.signal.aborted || abortRef.current !== controller) return;

      const latest = latestRef.current;
      if (latest.body !== body) {
        latest.toast({ title: "Your note changed, so it wasn't organised" });
        return;
      }

      const result = response.markdown;
      if (typeof result !== "string") {
        latest.toast({
          title: "Could not organise note",
          description: "Your note is unchanged. Please try again.",
        });
        return;
      }
      if (result === body) {
        latest.toast({ title: "This note is already organised" });
        return;
      }

      latestRef.current = { ...latest, body: result };
      setOrganised({ previous: body, result });
      latest.setBody(result);
      latest.toast({
        title: "Note organised",
        duration: 10000,
        action: {
          label: "Undo",
          onClick: () => restore(body, result),
        },
      });
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) return;
      latestRef.current.toast({
        title: "Could not organise note",
        description: "Your note is unchanged. Please try again.",
      });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        runningRef.current = false;
        setOrganising(false);
      }
    }
  }, [body, restore, title, toast]);

  const undo = useMemo(() => {
    if (organised === null || body !== organised.result) return null;
    return () => restore(organised.previous, organised.result);
  }, [body, organised, restore]);

  return {
    organise,
    organising,
    canOrganise: body.trim() !== "",
    undo,
  };
}
