"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AiClientError, aiErrorMessage, aiPost, isAbortError } from "@/lib/ai/client";
import { AI_LIMITS } from "@/lib/ai/contract";
import type { TranscribeRequest, TranscribeResponse } from "@/lib/ai/contract";
import { photoToJpeg } from "@/lib/ai/noteImage";
import { loadPdf } from "@/lib/ai/pdf";
import type { LoadedPdf } from "@/lib/ai/pdf";
import { formatShortDate } from "@/lib/dates";
import { newId } from "@/lib/id";
import type { Module } from "@/lib/types";
import { useCreateNote } from "./useCreateNote";

export type NoteScanStatus = "reading" | "done" | "failed";

export interface NoteScanPage {
  id: string;
  /** 1-based position in the list, in the order pages were added. */
  pageNumber: number;
  status: NoteScanStatus;
  /** Markdown returned for this page once it has been read. */
  markdown: string | null;
  /** JPEG data URL once prepared; also used for the thumbnail. */
  image: string | null;
  /** Why the page failed, when known. */
  error?: string;
}

type PageSource =
  | { kind: "photo"; file: File }
  | { kind: "pdf"; file: File; pdfPageNumber: number };

/** Pages ordered by the order they were added. */
export function orderScanPages<T extends { pageNumber: number }>(pages: readonly T[]): T[] {
  return [...pages].sort((a, b) => a.pageNumber - b.pageNumber);
}

/** How many incoming pages fit under the per-scan limit, and how many are skipped. */
export function fitPageLimit(
  existingCount: number,
  incomingCount: number,
  maxPages: number = AI_LIMITS.maxImagePages,
): { allowed: number; skipped: number } {
  const room = Math.max(0, maxPages - Math.max(0, existingCount));
  const allowed = Math.min(Math.max(0, incomingCount), room);
  return { allowed, skipped: Math.max(0, incomingCount - allowed) };
}

/** Whether there is at least one read page and no page is still being read. */
export function canCreateScanNote(
  pages: readonly Pick<NoteScanPage, "status" | "markdown">[],
): boolean {
  let hasReadPage = false;
  for (const page of pages) {
    if (page.status === "reading") return false;
    if (page.status === "done" && page.markdown !== null && page.markdown.trim() !== "") {
      hasReadPage = true;
    }
  }
  return hasReadPage;
}

/** Join the read pages' markdown in page order with a blank line between. */
export function joinScanMarkdown(
  pages: readonly Pick<NoteScanPage, "pageNumber" | "status" | "markdown">[],
): string {
  return orderScanPages(pages)
    .filter(
      (page) =>
        page.status === "done" && page.markdown !== null && page.markdown.trim() !== "",
    )
    .map((page) => page.markdown!.trim())
    .join("\n\n");
}

export interface UseNoteScanOptions {
  open: boolean;
  module: Module;
  onClose: () => void;
}

export interface UseNoteScanResult {
  pages: NoteScanPage[];
  pageMessage: string | null;
  error: string | null;
  /** Files are still being opened, so their pages may not be listed yet. */
  adding: boolean;
  canCreate: boolean;
  failedCount: number;
  pickFiles: (files: File[]) => void;
  removePage: (id: string) => void;
  retryPage: (id: string) => void;
  createNote: () => void;
}

const MAX_CONCURRENT_PAGES = 3;
const PAGE_LIMIT_MESSAGE = `You can scan up to ${AI_LIMITS.maxImagePages} pages at a time. Extra pages were skipped.`;

interface ActiveRequest {
  controller: AbortController;
  token: number;
}

/**
 * State for the "Scan notes" sheet: turn photos and PDF pages into JPEGs,
 * transcribe up to three pages at once, and create a note from the markdown.
 */
export function useNoteScan({
  open,
  module,
  onClose,
}: UseNoteScanOptions): UseNoteScanResult {
  const { createNote: createNoteRecord } = useCreateNote(module);

  const [pages, setPages] = useState<NoteScanPage[]>([]);
  const [pageMessage, setPageMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingAdds, setPendingAdds] = useState(0);

  const pagesRef = useRef<NoteScanPage[]>([]);
  const sourcesRef = useRef<Map<string, PageSource>>(new Map());
  const requestsRef = useRef<Map<string, ActiveRequest>>(new Map());
  const nextTokenRef = useRef(0);
  const epochRef = useRef(0);
  const sessionControllerRef = useRef<AbortController | null>(null);
  const pdfRef = useRef<LoadedPdf | null>(null);
  const addChainRef = useRef<Promise<void>>(Promise.resolve());

  const queueRef = useRef<Array<() => Promise<void>>>([]);
  const activeJobsRef = useRef(0);
  const pumpRef = useRef<() => void>(() => undefined);

  const appendPages = useCallback((incoming: NoteScanPage[]) => {
    if (incoming.length === 0) return;
    const next = orderScanPages([...pagesRef.current, ...incoming]);
    pagesRef.current = next;
    setPages(next);
  }, []);

  const updatePage = useCallback(
    (id: string, updater: (page: NoteScanPage) => NoteScanPage) => {
      let changed = false;
      const next = pagesRef.current.map((page) => {
        if (page.id !== id) return page;
        const updated = updater(page);
        if (updated !== page) changed = true;
        return updated;
      });
      if (!changed) return;
      pagesRef.current = next;
      setPages(next);
    },
    [],
  );

  const abortRequest = useCallback((id: string) => {
    const active = requestsRef.current.get(id);
    if (!active) return;
    active.controller.abort();
    requestsRef.current.delete(id);
  }, []);

  const getSessionController = useCallback(() => {
    const existing = sessionControllerRef.current;
    if (existing && !existing.signal.aborted) return existing;
    const controller = new AbortController();
    sessionControllerRef.current = controller;
    return controller;
  }, []);

  /** Abort every request in the session, drop caches and destroy the open PDF. */
  const abortAndClear = useCallback(() => {
    epochRef.current += 1;
    const session = sessionControllerRef.current;
    sessionControllerRef.current = null;
    session?.abort();
    for (const request of requestsRef.current.values()) request.controller.abort();
    requestsRef.current.clear();
    sourcesRef.current.clear();
    const loaded = pdfRef.current;
    pdfRef.current = null;
    if (loaded) void loaded.destroy().catch(() => undefined);
  }, []);

  const resetSession = useCallback(() => {
    abortAndClear();
    pagesRef.current = [];
    setPages([]);
    setPageMessage(null);
    setError(null);
    setPendingAdds(0);
  }, [abortAndClear]);

  const prevOpenRef = useRef(open);
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      resetSession();
    } else if (!open && prevOpenRef.current) {
      abortAndClear();
    }
    prevOpenRef.current = open;
  }, [open, resetSession, abortAndClear]);

  useEffect(() => {
    return () => {
      abortAndClear();
    };
  }, [abortAndClear]);

  const pumpQueue = useCallback(() => {
    while (activeJobsRef.current < MAX_CONCURRENT_PAGES && queueRef.current.length > 0) {
      const job = queueRef.current.shift();
      if (!job) break;
      activeJobsRef.current += 1;
      void job()
        .catch(() => undefined)
        .finally(() => {
          activeJobsRef.current -= 1;
          pumpRef.current();
        });
    }
  }, []);

  useEffect(() => {
    pumpRef.current = pumpQueue;
  }, [pumpQueue]);

  const enqueue = useCallback(
    (job: () => Promise<void>) => {
      queueRef.current.push(job);
      pumpQueue();
    },
    [pumpQueue],
  );

  const queuePageJob = useCallback(
    (
      pageId: string,
      prepare: (signal: AbortSignal) => Promise<string>,
      onPrepared?: () => void,
    ) => {
      const existing = requestsRef.current.get(pageId);
      if (existing) existing.controller.abort();
      const controller = new AbortController();
      const token = nextTokenRef.current++;
      requestsRef.current.set(pageId, { controller, token });
      const epoch = epochRef.current;

      let preparedCalled = false;
      const markPrepared = () => {
        if (preparedCalled) return;
        preparedCalled = true;
        onPrepared?.();
      };

      const job = async () => {
        const isActive = () =>
          epochRef.current === epoch && requestsRef.current.get(pageId)?.token === token;
        try {
          if (!isActive()) return;
          const current = pagesRef.current.find((page) => page.id === pageId);
          if (!current) return;

          let image = current.image;
          if (image === null) {
            image = await prepare(controller.signal);
            if (!isActive()) return;
            if (!pagesRef.current.some((page) => page.id === pageId)) return;
            const prepared = image;
            updatePage(pageId, (page) =>
              page.id === pageId ? { ...page, image: prepared } : page,
            );
          }
          markPrepared();

          const page = pagesRef.current.find((candidate) => candidate.id === pageId);
          if (!page) return;
          const response = await aiPost<TranscribeRequest, TranscribeResponse>(
            "/api/ai/transcribe",
            { image, pageNumber: page.pageNumber, source: "handwriting" },
            { signal: controller.signal },
          );
          if (!isActive()) return;
          const markdown = typeof response.markdown === "string" ? response.markdown : "";
          if (markdown.trim() === "") {
            updatePage(pageId, (candidate) =>
              candidate.status === "reading"
                ? {
                    ...candidate,
                    status: "failed",
                    markdown: null,
                    error: "No writing found on this page.",
                  }
                : candidate,
            );
            return;
          }
          updatePage(pageId, (candidate) =>
            candidate.status === "reading"
              ? { ...candidate, status: "done", markdown }
              : candidate,
          );
        } catch (err) {
          markPrepared();
          if (!isActive() || isAbortError(err)) return;
          const reason =
            err instanceof Error && !(err instanceof AiClientError)
              ? err.message
              : aiErrorMessage(err);
          updatePage(pageId, (candidate) =>
            candidate.status === "reading"
              ? { ...candidate, status: "failed", markdown: null, error: reason }
              : candidate,
          );
        } finally {
          markPrepared();
          if (requestsRef.current.get(pageId)?.token === token) {
            requestsRef.current.delete(pageId);
          }
        }
      };

      enqueue(job);
    },
    [enqueue, updatePage],
  );

  const prepareFromSource = useCallback(
    async (source: PageSource, signal: AbortSignal): Promise<string> => {
      if (source.kind === "photo") {
        return photoToJpeg(source.file);
      }
      const loaded = await loadPdf(source.file, { signal });
      try {
        const { dataUrl } = await loaded.renderJpeg(
          source.pdfPageNumber,
          AI_LIMITS.noteImageMaxEdge,
        );
        return dataUrl;
      } finally {
        void loaded.destroy().catch(() => undefined);
      }
    },
    [],
  );

  const addPhoto = useCallback(
    (file: File) => {
      const { allowed } = fitPageLimit(pagesRef.current.length, 1);
      if (allowed === 0) {
        setPageMessage(PAGE_LIMIT_MESSAGE);
        return;
      }
      const id = newId();
      const pageNumber = pagesRef.current.length + 1;
      sourcesRef.current.set(id, { kind: "photo", file });
      appendPages([
        { id, pageNumber, status: "reading", markdown: null, image: null },
      ]);
      queuePageJob(id, () => photoToJpeg(file));
    },
    [appendPages, queuePageJob],
  );

  const addPdf = useCallback(
    async (file: File, epoch: number): Promise<void> => {
      if (pagesRef.current.length >= AI_LIMITS.maxImagePages) {
        setPageMessage(PAGE_LIMIT_MESSAGE);
        return;
      }
      let loaded: LoadedPdf;
      try {
        loaded = await loadPdf(file, { signal: getSessionController().signal });
      } catch (err) {
        if (epochRef.current !== epoch) return;
        if (isAbortError(err)) return;
        setError(
          err instanceof Error && err.message ? err.message : "Couldn't read this PDF",
        );
        return;
      }
      if (epochRef.current !== epoch) {
        void loaded.destroy().catch(() => undefined);
        return;
      }
      pdfRef.current = loaded;

      const preparedPromises: Promise<void>[] = [];
      try {
        const { allowed, skipped } = fitPageLimit(pagesRef.current.length, loaded.numPages);
        if (skipped > 0) setPageMessage(PAGE_LIMIT_MESSAGE);
        if (allowed === 0) return;

        const startNumber = pagesRef.current.length;
        const chosen = loaded.pages.slice(0, allowed);
        const entries = chosen.map((info, index) => {
          const id = newId();
          sourcesRef.current.set(id, {
            kind: "pdf",
            file,
            pdfPageNumber: info.pageNumber,
          });
          return {
            id,
            pdfPageNumber: info.pageNumber,
            page: {
              id,
              pageNumber: startNumber + index + 1,
              status: "reading" as const,
              markdown: null,
              image: null,
            },
          };
        });
        appendPages(entries.map((entry) => entry.page));

        for (const entry of entries) {
          let markReady: () => void = () => undefined;
          const ready = new Promise<void>((resolve) => {
            markReady = resolve;
          });
          preparedPromises.push(ready);
          queuePageJob(
            entry.id,
            () =>
              loaded
                .renderJpeg(entry.pdfPageNumber, AI_LIMITS.noteImageMaxEdge)
                .then(({ dataUrl }) => dataUrl),
            markReady,
          );
        }
        await Promise.all(preparedPromises);
      } finally {
        if (pdfRef.current === loaded) {
          pdfRef.current = null;
          void loaded.destroy().catch(() => undefined);
        }
      }
    },
    [appendPages, getSessionController, queuePageJob],
  );

  const pickFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      setError(null);
      setPageMessage(null);
      const epoch = epochRef.current;
      const run = async () => {
        try {
          for (const file of files) {
            if (epochRef.current !== epoch) return;
            const isPdf =
              file.type === "application/pdf" || /\.pdf$/i.test(file.name);
            if (isPdf) await addPdf(file, epoch);
            else addPhoto(file);
          }
        } finally {
          // A new session has already reset the count.
          if (epochRef.current === epoch) setPendingAdds((count) => count - 1);
        }
      };
      setPendingAdds((count) => count + 1);
      addChainRef.current = addChainRef.current.then(run, run);
    },
    [addPdf, addPhoto],
  );

  const removePage = useCallback(
    (id: string) => {
      abortRequest(id);
      sourcesRef.current.delete(id);
      const remaining = orderScanPages(
        pagesRef.current.filter((page) => page.id !== id),
      ).map((page, index) =>
        page.pageNumber === index + 1 ? page : { ...page, pageNumber: index + 1 },
      );
      pagesRef.current = remaining;
      setPages(remaining);
      setPageMessage(null);
    },
    [abortRequest],
  );

  const retryPage = useCallback(
    (id: string) => {
      const page = pagesRef.current.find((candidate) => candidate.id === id);
      const source = sourcesRef.current.get(id);
      if (!page || !source || page.status !== "failed") return;
      abortRequest(id);
      updatePage(id, (current) => ({
        ...current,
        status: "reading",
        markdown: null,
        error: undefined,
      }));
      queuePageJob(id, (signal) => prepareFromSource(source, signal));
    },
    [abortRequest, prepareFromSource, queuePageJob, updatePage],
  );

  const failedCount = pages.filter((page) => page.status === "failed").length;
  const adding = pendingAdds > 0;
  const canCreate = !adding && canCreateScanNote(pages);

  const createNote = () => {
    if (adding || !canCreateScanNote(pagesRef.current)) return;
    const body = joinScanMarkdown(pagesRef.current);
    const title = `Scanned notes · ${formatShortDate(new Date())}`;
    createNoteRecord({ title, body });
    onClose();
  };

  return {
    pages,
    pageMessage,
    error,
    adding,
    canCreate,
    failedCount,
    pickFiles,
    removePage,
    retryPage,
    createNote,
  };
}
