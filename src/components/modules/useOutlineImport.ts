"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { useToast } from "@/components/ui";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { aiErrorMessage, aiPost } from "@/lib/ai/client";
import { AI_LIMITS } from "@/lib/ai/contract";
import type {
  OutlineRequest,
  OutlineResponse,
  TranscribeRequest,
  TranscribeResponse,
} from "@/lib/ai/contract";
import { toAiSemesterContext } from "@/lib/ai/dateRef";
import { buildOutlineDrafts, draftToNewTask } from "@/lib/ai/outlineDraft";
import type { OutlineDraft } from "@/lib/ai/outlineDraft";
import { loadPdf } from "@/lib/ai/pdf";
import type { LoadedPdf, PdfPageInfo } from "@/lib/ai/pdf";
import { joinPages } from "@/lib/ai/pdfText";
import { planSourcedTask } from "@/lib/ai/sourcedTask";
import { toISODate } from "@/lib/dates";
import type { Module } from "@/lib/types";

export type OutlineImportStep = "source" | "working" | "review";
export type OutlineImportMode = "paste" | "pdf";
export type ScanPageStatus = "idle" | "reading" | "done" | "failed";

type ActiveScanStatus = Exclude<ScanPageStatus, "idle">;

interface TranscriptionEntry {
  status: ActiveScanStatus;
  markdown: string | null;
  promise: Promise<void>;
}

export interface UseOutlineImportOptions {
  open: boolean;
  module: Module;
  onClose: () => void;
}

export interface UseOutlineImportResult {
  step: OutlineImportStep;
  mode: OutlineImportMode;
  setMode: Dispatch<SetStateAction<OutlineImportMode>>;

  pasteText: string;
  setPasteText: Dispatch<SetStateAction<string>>;
  pasteTooLong: boolean;
  pasteLong: boolean;

  pdf: LoadedPdf | null;
  pdfName: string | null;
  pdfLoading: boolean;
  pdfError: string | null;
  pickFile: (file: File) => Promise<void>;
  tickedPages: Set<number>;
  togglePage: (pageNumber: number) => void;
  pageStatuses: Record<number, ScanPageStatus>;
  pageMessage: string | null;

  canImport: boolean;
  runImport: () => Promise<void>;

  progress: string;
  error: string | null;
  warnings: string[];

  drafts: OutlineDraft[];
  toggleDraft: (key: string) => void;
  setDraftTitle: (key: string, title: string) => void;
  addSelected: () => Promise<void>;
  adding: boolean;
  selectedCount: number;
  backToSource: () => void;

  pdfText: string | null;

  reset: () => void;
}

/**
 * Default page ticks for a loaded PDF: likely-relevant pages, or all pages when
 * nothing looks relevant, always capped by the text/image page limits.
 */
export function defaultTickedPages(pages: PdfPageInfo[]): Set<number> {
  const relevant = pages.filter((page) => page.likelyRelevant);
  const candidates = relevant.length > 0 ? relevant : pages;
  const ticked = new Set<number>();
  let textCount = 0;
  let scanCount = 0;
  for (const page of candidates) {
    if (page.hasText) {
      if (textCount < AI_LIMITS.maxTextPages) {
        textCount += 1;
        ticked.add(page.pageNumber);
      }
    } else if (scanCount < AI_LIMITS.maxImagePages) {
      scanCount += 1;
      ticked.add(page.pageNumber);
    }
  }
  return ticked;
}

/**
 * State machine for the "Import from outline" sheet: source selection (paste
 * or PDF with eager scan-page transcription), AI extraction, and review.
 */
export function useOutlineImport({
  open,
  module,
  onClose,
}: UseOutlineImportOptions): UseOutlineImportResult {
  const { semester } = useSemester();
  const { tasks: allTasks, addTask, bulkUpsertTasks, getSnapshot } = useData();
  const { toast } = useToast();

  const [step, setStep] = useState<OutlineImportStep>("source");
  const [mode, setMode] = useState<OutlineImportMode>("paste");
  const [pasteText, setPasteText] = useState("");
  const [pdf, setPdf] = useState<LoadedPdf | null>(null);
  const [pdfName, setPdfName] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [tickedPages, setTickedPages] = useState<Set<number>>(() => new Set());
  const [pageStatuses, setPageStatuses] = useState<Record<number, ScanPageStatus>>({});
  const [pageMessage, setPageMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<OutlineDraft[]>([]);
  const [adding, setAdding] = useState(false);
  const [pdfText, setPdfText] = useState<string | null>(null);

  const pdfRef = useRef<LoadedPdf | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const epochRef = useRef(0);
  /** Epoch of the import in progress, so a double tap cannot start a second one. */
  const runningRef = useRef<number | null>(null);
  const transcribeRef = useRef<Map<number, TranscriptionEntry>>(new Map());

  const setPageStatus = useCallback((pageNumber: number, status: ScanPageStatus) => {
    setPageStatuses((prev) =>
      prev[pageNumber] === status ? prev : { ...prev, [pageNumber]: status },
    );
  }, []);

  /** Abort the session's requests, drop caches and destroy the open PDF. */
  const abortAndDestroy = useCallback(() => {
    epochRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    transcribeRef.current.clear();
    const loaded = pdfRef.current;
    pdfRef.current = null;
    if (loaded) {
      void loaded.destroy().catch(() => undefined);
    }
  }, []);

  const resetSession = useCallback(() => {
    abortAndDestroy();
    setStep("source");
    setMode("paste");
    setPasteText("");
    setPdf(null);
    setPdfName(null);
    setPdfLoading(false);
    setPdfError(null);
    setTickedPages(new Set());
    setPageStatuses({});
    setPageMessage(null);
    setProgress("");
    setError(null);
    setWarnings([]);
    setDrafts([]);
    setAdding(false);
    setPdfText(null);
  }, [abortAndDestroy]);

  const prevOpenRef = useRef(open);
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      resetSession();
    } else if (!open && prevOpenRef.current) {
      abortAndDestroy();
    }
    prevOpenRef.current = open;
  }, [open, resetSession, abortAndDestroy]);

  useEffect(() => {
    return () => {
      abortAndDestroy();
    };
  }, [abortAndDestroy]);

  const getController = (): AbortController => {
    const existing = controllerRef.current;
    if (existing && !existing.signal.aborted) return existing;
    const controller = new AbortController();
    controllerRef.current = controller;
    return controller;
  };

  /** Starts (or reuses) the transcription for one scan page; cached per page. */
  const startTranscription = (pageNumber: number): TranscriptionEntry => {
    const existing = transcribeRef.current.get(pageNumber);
    if (existing) {
      if (existing.status !== "reading") {
        setPageStatus(pageNumber, existing.status);
      }
      return existing;
    }

    const loaded = pdfRef.current;
    const epoch = epochRef.current;
    const controller = getController();
    const entry: TranscriptionEntry = {
      status: "reading",
      markdown: null,
      promise: Promise.resolve(),
    };
    transcribeRef.current.set(pageNumber, entry);
    setPageStatus(pageNumber, "reading");

    entry.promise = (async () => {
      try {
        if (!loaded) throw new Error("No PDF loaded");
        const { dataUrl } = await loaded.renderJpeg(pageNumber);
        if (epochRef.current !== epoch) return;
        const response = await aiPost<TranscribeRequest, TranscribeResponse>(
          "/api/ai/transcribe",
          { image: dataUrl, pageNumber },
          { signal: controller.signal },
        );
        if (epochRef.current !== epoch) return;
        entry.markdown = response.markdown;
        entry.status = "done";
        setPageStatus(pageNumber, "done");
      } catch {
        if (epochRef.current !== epoch) return;
        entry.status = "failed";
        setPageStatus(pageNumber, "failed");
      }
    })();

    return entry;
  };

  const pickFile = async (file: File): Promise<void> => {
    abortAndDestroy();
    setPdf(null);
    setPdfName(null);
    setPdfError(null);
    setPdfLoading(true);
    setTickedPages(new Set());
    setPageStatuses({});
    setPageMessage(null);
    setWarnings([]);
    setError(null);

    const epoch = epochRef.current;
    const controller = getController();
    try {
      const loaded = await loadPdf(file, { signal: controller.signal });
      if (epochRef.current !== epoch) {
        void loaded.destroy().catch(() => undefined);
        return;
      }
      pdfRef.current = loaded;
      setPdf(loaded);
      setPdfName(file.name);
      const defaultTicked = defaultTickedPages(loaded.pages);
      setTickedPages(defaultTicked);
      const scanQueue = loaded.pages
        .filter((page) => defaultTicked.has(page.pageNumber) && !page.hasText)
        .map((page) => page.pageNumber);
      if (scanQueue.length > 0) {
        let nextIdx = 0;
        const worker = async () => {
          while (nextIdx < scanQueue.length && epochRef.current === epoch) {
            const pageNumber = scanQueue[nextIdx++];
            await startTranscription(pageNumber).promise;
          }
        };
        const count = Math.min(3, scanQueue.length);
        void Promise.all(Array.from({ length: count }, () => worker()));
      }
    } catch (err) {
      if (epochRef.current !== epoch) return;
      if (err instanceof Error && err.name === "AbortError") return;
      setPdfError(err instanceof Error && err.message ? err.message : "Couldn't read this PDF");
    } finally {
      if (epochRef.current === epoch) setPdfLoading(false);
    }
  };

  const togglePage = (pageNumber: number): void => {
    const loaded = pdfRef.current;
    if (!loaded) return;
    const page = loaded.pages.find((candidate) => candidate.pageNumber === pageNumber);
    if (!page) return;
    setPageMessage(null);

    if (tickedPages.has(pageNumber)) {
      const next = new Set(tickedPages);
      next.delete(pageNumber);
      setTickedPages(next);
      return;
    }

    let textCount = 0;
    let scanCount = 0;
    for (const candidate of loaded.pages) {
      if (!tickedPages.has(candidate.pageNumber)) continue;
      if (candidate.hasText) textCount += 1;
      else scanCount += 1;
    }

    if (page.hasText) {
      if (textCount >= AI_LIMITS.maxTextPages) {
        setPageMessage(`You can import up to ${AI_LIMITS.maxTextPages} text pages at a time.`);
        return;
      }
    } else if (scanCount >= AI_LIMITS.maxImagePages) {
      setPageMessage(`You can include up to ${AI_LIMITS.maxImagePages} scanned pages at a time.`);
      return;
    }

    const next = new Set(tickedPages);
    next.add(pageNumber);
    setTickedPages(next);
    if (!page.hasText) startTranscription(pageNumber);
  };

  const trimmedPaste = pasteText.trim();
  const pasteTooLong = pasteText.length > AI_LIMITS.outlineMaxChars;
  const pasteLong = !pasteTooLong && pasteText.length > AI_LIMITS.outlineWarnChars;

  let tickedTextCount = 0;
  let tickedScanCount = 0;
  if (pdf) {
    for (const page of pdf.pages) {
      if (!tickedPages.has(page.pageNumber)) continue;
      if (page.hasText) {
        tickedTextCount += 1;
      } else {
        tickedScanCount += 1;
      }
    }
  }
  const hasTickedPages = tickedTextCount > 0 || tickedScanCount > 0;
  const canImport =
    mode === "paste"
      ? trimmedPaste.length > 0 && !pasteTooLong
      : pdf !== null && hasTickedPages;

  const runImport = async (): Promise<void> => {
    if (!semester || (step === "working" && !error)) return;
    if (mode === "paste") {
      if (trimmedPaste === "" || pasteTooLong) return;
    } else if (!pdfRef.current || tickedPages.size === 0) {
      return;
    }

    const epoch = epochRef.current;
    if (runningRef.current === epoch) return;
    runningRef.current = epoch;
    const controller = getController();
    setError(null);
    setWarnings([]);
    setProgress("");
    setStep("working");

    try {
      let text: string;
      if (mode === "paste") {
        text = trimmedPaste;
        setPdfText(null);
      } else {
        const loaded = pdfRef.current;
        if (!loaded) return;
        const ticked = loaded.pages
          .filter((page) => tickedPages.has(page.pageNumber))
          .sort((a, b) => a.pageNumber - b.pageNumber);
        const scanPages = ticked.filter((page) => !page.hasText);

        // Give previously failed pages another chance on an explicit import/retry.
        for (const page of scanPages) {
          const cached = transcribeRef.current.get(page.pageNumber);
          if (cached && cached.status === "failed") {
            transcribeRef.current.delete(page.pageNumber);
          }
        }

        const total = scanPages.length;
        if (total > 0) {
          let settled = 0;
          setProgress(`Reading pages 0/${total}…`);
          let nextIdx = 0;
          const worker = async () => {
            while (nextIdx < scanPages.length && epochRef.current === epoch) {
              const page = scanPages[nextIdx++];
              await startTranscription(page.pageNumber).promise;
              if (epochRef.current !== epoch) return;
              settled += 1;
              setProgress(`Reading pages ${Math.min(settled, total)}/${total}…`);
            }
          };
          const workerCount = Math.min(3, total);
          await Promise.all(Array.from({ length: workerCount }, () => worker()));
        }
        if (epochRef.current !== epoch) return;

        const pageTexts: { pageNumber: number; text: string }[] = [];
        const failedPages: number[] = [];
        for (const page of ticked) {
          if (page.hasText) {
            pageTexts.push({ pageNumber: page.pageNumber, text: page.text });
            continue;
          }
          const entry = transcribeRef.current.get(page.pageNumber);
          if (entry && entry.status === "done" && entry.markdown !== null) {
            pageTexts.push({ pageNumber: page.pageNumber, text: entry.markdown });
          } else {
            failedPages.push(page.pageNumber);
          }
        }
        const nextWarnings = failedPages.map((pageNumber) => `Couldn't read page ${pageNumber}`);
        const joined = joinPages(pageTexts, AI_LIMITS.outlineMaxChars);
        if (joined.truncated) {
          nextWarnings.push(
            `The outline is too long. Only the first ${AI_LIMITS.outlineMaxChars.toLocaleString()} characters were read.`,
          );
        }
        setWarnings(nextWarnings);
        text = joined.text;
        if (text.trim() === "") {
          setError(
            nextWarnings.length > 0
              ? `${nextWarnings.join(". ")}. Nothing was left to import.`
              : "There's no text to import from the selected pages.",
          );
          return;
        }
      }

      if (epochRef.current !== epoch) return;
      setProgress("Finding deadlines…");
      const response = await aiPost<OutlineRequest, OutlineResponse>(
        "/api/ai/outline",
        {
          moduleCode: module.code,
          moduleName: module.name,
          semester: toAiSemesterContext(semester),
          today: toISODate(new Date()),
          text,
        },
        { signal: controller.signal },
      );
      if (epochRef.current !== epoch) return;

      const built = buildOutlineDrafts(response.items, {
        semester: toAiSemesterContext(semester),
        module,
        tasks: allTasks,
        now: new Date(),
      });
      setPdfText(mode === "pdf" ? text : null);
      setDrafts(built);
      setStep("review");
    } catch (err) {
      if (epochRef.current !== epoch) return;
      setError(aiErrorMessage(err));
    } finally {
      if (runningRef.current === epoch) runningRef.current = null;
    }
  };

  const toggleDraft = (key: string): void => {
    setDrafts((prev) =>
      prev.map((draft) =>
        draft.key === key ? { ...draft, selected: !draft.selected } : draft,
      ),
    );
  };

  const setDraftTitle = (key: string, title: string): void => {
    setDrafts((prev) =>
      prev.map((draft) => (draft.key === key ? { ...draft, title } : draft)),
    );
  };

  const addSelected = async (): Promise<void> => {
    if (!semester || adding) return;
    const chosen = drafts.filter((draft) => draft.selected && draft.title.trim() !== "");
    if (chosen.length === 0) return;
    setAdding(true);
    try {
      for (const draft of chosen) {
        const input = draftToNewTask(
          { ...draft, title: draft.title.trim() },
          { semesterId: semester.id, moduleId: module.id },
        );
        const planned = planSourcedTask(input, getSnapshot().tasks, new Date().toISOString());
        if (planned) await bulkUpsertTasks([planned]);
        else await addTask(input);
        setDrafts((prev) =>
          prev.map((item) => (item.key === draft.key ? { ...item, selected: false } : item)),
        );
      }
      toast({
        title: `Added ${chosen.length} task${chosen.length === 1 ? "" : "s"} from outline`,
      });
      onClose();
    } catch {
      toast({ title: "Could not add tasks", description: "Please try again." });
    } finally {
      setAdding(false);
    }
  };

  const backToSource = (): void => {
    setError(null);
    setProgress("");
    setStep("source");
  };

  const selectedCount = drafts.filter((draft) => draft.selected && draft.title.trim() !== "").length;

  return {
    step,
    mode,
    setMode,
    pasteText,
    setPasteText,
    pasteTooLong,
    pasteLong,
    pdf,
    pdfName,
    pdfLoading,
    pdfError,
    pickFile,
    tickedPages,
    togglePage,
    pageStatuses,
    pageMessage,
    canImport,
    runImport,
    progress,
    error,
    warnings,
    drafts,
    toggleDraft,
    setDraftTitle,
    addSelected,
    adding,
    selectedCount,
    backToSource,
    pdfText,
    reset: resetSession,
  };
}
