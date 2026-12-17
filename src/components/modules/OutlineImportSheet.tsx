"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import {
  CalendarDays,
  CircleCheck,
  CircleX,
  FileText,
  LoaderCircle,
  Plus,
  Sparkles,
  Upload,
} from "lucide-react";
import {
  Badge,
  Button,
  Checkbox,
  Collapse,
  Input,
  Sheet,
  Skeleton,
  Tabs,
  Textarea,
} from "@/components/ui";
import type { TabOption } from "@/components/ui";
import { useSemester } from "@/hooks/useSemester";
import { AI_LIMITS } from "@/lib/ai/contract";
import type { LoadedPdf, PdfPageInfo } from "@/lib/ai/pdf";
import { KIND_META } from "@/lib/colors";
import { formatDue } from "@/lib/dates";
import type { Module } from "@/lib/types";
import { useOutlineImport } from "./useOutlineImport";
import type { OutlineImportMode, ScanPageStatus } from "./useOutlineImport";

export interface OutlineImportSheetProps {
  open: boolean;
  module: Module;
  onClose: () => void;
}

function ScanStatusIndicator({ status }: { status: ScanPageStatus }) {
  if (status === "reading") {
    return (
      <span title="Reading page" className="inline-flex">
        <LoaderCircle className="h-3.5 w-3.5 animate-spin text-accent" aria-label="Reading page" />
      </span>
    );
  }
  if (status === "done") {
    return (
      <span title="Page read" className="inline-flex">
        <CircleCheck className="h-3.5 w-3.5 text-success" aria-label="Page read" />
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span title="Couldn't read page" className="inline-flex">
        <CircleX className="h-3.5 w-3.5 text-danger" aria-label="Couldn't read page" />
      </span>
    );
  }
  return null;
}

function PageThumbnail({
  pdf,
  page,
  ticked,
  status,
  onToggle,
}: {
  pdf: LoadedPdf;
  page: PdfPageInfo;
  ticked: boolean;
  status: ScanPageStatus;
  onToggle: () => void;
}) {
  const [thumb, setThumb] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const holderRef = useRef<HTMLDivElement>(null);

  // Render thumbnails progressively as each card scrolls near the viewport.
  useEffect(() => {
    let cancelled = false;
    let started = false;
    const load = () => {
      if (started || cancelled) return;
      started = true;
      pdf
        .renderThumbnail(page.pageNumber)
        .then((url) => {
          if (!cancelled) setThumb(url);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
    };

    if (typeof IntersectionObserver === "undefined") {
      load();
      return () => {
        cancelled = true;
      };
    }
    const el = holderRef.current;
    if (!el) {
      load();
      return () => {
        cancelled = true;
      };
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          load();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [pdf, page.pageNumber]);

  return (
    <div
      ref={holderRef}
      className={clsx(
        "relative overflow-hidden rounded-xl bg-surface-2 ring-1 transition-[box-shadow]",
        ticked ? "ring-2 ring-accent" : "ring-hairline",
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={ticked}
        aria-label={`Page ${page.pageNumber}${page.hasText ? "" : " (scan)"}`}
        className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
      >
        <div className="flex aspect-[3/4] items-center justify-center overflow-hidden bg-white">
          {thumb ? (
            // eslint-disable-next-line @next/next/no-img-element -- data URL thumbnail, no image loader needed.
            <img src={thumb} alt="" className="h-full w-full object-cover" />
          ) : failed ? (
            <FileText className="h-5 w-5 text-text-faint" aria-hidden="true" />
          ) : (
            <Skeleton className="h-full w-full rounded-none" />
          )}
        </div>
        <div className="flex items-center justify-between gap-1 px-1.5 py-1.5">
          <span className="num text-[11px] font-medium text-text-muted">{page.pageNumber}</span>
          {!page.hasText && (
            <Badge tone="warning" className="px-1.5 py-0 text-[10px] leading-4">
              Scan
            </Badge>
          )}
        </div>
      </button>
      <div className="absolute left-1 top-1 z-10">
        <Checkbox
          checked={ticked}
          onChange={onToggle}
          size="sm"
          ariaLabel={`Include page ${page.pageNumber}`}
          className="bg-surface/90"
        />
      </div>
      {!page.hasText && status !== "idle" && (
        <span className="pointer-events-none absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-surface/90">
          <ScanStatusIndicator status={status} />
        </span>
      )}
    </div>
  );
}

/**
 * "Import from outline" sheet: paste text or pick a PDF, let AI find graded
 * deliverables and key dates, then review and add the selected tasks.
 */
export function OutlineImportSheet({ open, module, onClose }: OutlineImportSheetProps) {
  const imp = useOutlineImport({ open, module, onClose });
  const { now } = useSemester();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showPdfText, setShowPdfText] = useState(false);

  const handleClose = () => {
    setShowPdfText(false);
    onClose();
  };

  const handleBack = () => {
    setShowPdfText(false);
    imp.backToSource();
  };

  const pdf = imp.pdf;

  let tickedTextCount = 0;
  let tickedScanCount = 0;
  if (pdf) {
    for (const page of pdf.pages) {
      if (!imp.tickedPages.has(page.pageNumber)) continue;
      if (page.hasText) tickedTextCount += 1;
      else tickedScanCount += 1;
    }
  }

  const modeOptions: TabOption<OutlineImportMode>[] = [
    { value: "paste", label: "Paste" },
    { value: "pdf", label: "PDF", icon: FileText },
  ];

  let footer: React.ReactNode;
  if (imp.step === "source") {
    footer = (
      <div className="flex items-center justify-end gap-2">
        <Button
          size="md"
          onClick={() => {
            void imp.runImport();
          }}
          disabled={!imp.canImport}
          leftIcon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
        >
          Find deadlines
        </Button>
      </div>
    );
  } else if (imp.step === "review") {
    footer = (
      <div className="flex items-center justify-between gap-2">
        <Button variant="secondary" size="md" onClick={handleBack} disabled={imp.adding}>
          Back
        </Button>
        <Button
          size="md"
          loading={imp.adding}
          disabled={imp.selectedCount === 0}
          onClick={() => {
            void imp.addSelected();
          }}
          leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
        >
          Add {imp.selectedCount} task{imp.selectedCount === 1 ? "" : "s"}
        </Button>
      </div>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={handleClose}
      title="Import from outline"
      description={`${module.code} · ${module.name}`}
      className="sm:max-w-xl"
      footer={footer}
    >
      {imp.step === "source" && (
        <div className="flex flex-col gap-3 pb-1">
          <Tabs<OutlineImportMode>
            options={modeOptions}
            value={imp.mode}
            onChange={imp.setMode}
            ariaLabel="Outline source"
            className="self-start"
          />

          {imp.mode === "paste" ? (
            <div className="flex flex-col gap-2">
              <Textarea
                value={imp.pasteText}
                onChange={(event) => imp.setPasteText(event.target.value)}
                rows={10}
                placeholder="Paste your module outline here — assessment weights, deadlines, exam dates…"
                aria-label="Outline text"
                invalid={imp.pasteTooLong}
                className="min-h-[220px] font-mono text-[13px] leading-relaxed"
              />
              <p
                className={clsx(
                  "num text-xs",
                  imp.pasteTooLong ? "text-danger" : "text-text-faint",
                )}
              >
                {imp.pasteText.length.toLocaleString()} /{" "}
                {AI_LIMITS.outlineMaxChars.toLocaleString()} characters
              </p>
              {imp.pasteTooLong ? (
                <p role="alert" className="text-xs leading-relaxed text-danger">
                  That’s over the {AI_LIMITS.outlineMaxChars.toLocaleString()}-character limit.
                  Trim it down to import.
                </p>
              ) : imp.pasteLong ? (
                <p className="text-xs leading-relaxed text-warning">
                  Long outlines take longer. For faster results, paste just the assessment section.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                aria-label="Choose PDF file"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void imp.pickFile(file);
                }}
              />
              <Button
                variant="secondary"
                size="md"
                className="self-start"
                loading={imp.pdfLoading}
                onClick={() => fileInputRef.current?.click()}
                leftIcon={<Upload className="h-4 w-4" aria-hidden="true" />}
              >
                {pdf ? "Choose another PDF" : "Choose PDF"}
              </Button>

              {imp.pdfError && (
                <p
                  role="alert"
                  className="rounded-xl bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger"
                >
                  {imp.pdfError}
                </p>
              )}

              {pdf && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <p className="min-w-0 truncate text-[13px] text-text-muted">
                      {imp.pdfName ?? "Outline.pdf"} ·{" "}
                      <span className="num">{pdf.numPages}</span> page
                      {pdf.numPages === 1 ? "" : "s"}
                    </p>
                    <p className="num text-xs text-text-faint">
                      {tickedTextCount}/{AI_LIMITS.maxTextPages} text · {tickedScanCount}/
                      {AI_LIMITS.maxImagePages} scan
                    </p>
                  </div>

                  {imp.pageMessage && (
                    <p role="alert" className="text-xs leading-relaxed text-warning">
                      {imp.pageMessage}
                    </p>
                  )}

                  <p className="text-xs leading-relaxed text-text-faint">
                    Tick the pages that hold your assessment info. Scanned pages are read as soon as
                    they’re ticked.
                  </p>

                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {pdf.pages.map((page) => (
                      <PageThumbnail
                        key={page.pageNumber}
                        pdf={pdf}
                        page={page}
                        ticked={imp.tickedPages.has(page.pageNumber)}
                        status={imp.pageStatuses[page.pageNumber] ?? "idle"}
                        onToggle={() => imp.togglePage(page.pageNumber)}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {imp.step === "working" && (
        <div className="flex flex-col gap-3 py-2">
          {imp.error ? (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-2xl bg-danger-soft p-4 ring-1 ring-danger/20"
            >
              <p className="text-sm leading-relaxed text-danger">{imp.error}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    void imp.runImport();
                  }}
                  leftIcon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Try again
                </Button>
                <Button size="sm" variant="ghost" onClick={handleBack}>
                  Back
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3" aria-live="polite">
              <div className="flex items-center gap-2.5">
                <LoaderCircle
                  className="h-4 w-4 shrink-0 animate-spin text-accent"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-text">
                  {imp.progress || "Reading outline…"}
                </p>
              </div>
              <div className="flex flex-col gap-2 rounded-2xl bg-surface-2 p-4 ring-1 ring-hairline">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            </div>
          )}
        </div>
      )}

      {imp.step === "review" && (
        <div className="flex flex-col gap-3 pb-1">
          {imp.warnings.length > 0 && (
            <div className="rounded-xl bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning">
              {imp.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
          )}

          {imp.drafts.length === 0 ? (
            <div className="rounded-2xl bg-surface-2 px-4 py-6 text-center ring-1 ring-hairline">
              <p className="text-sm font-medium text-text">No deadlines found</p>
              <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
                We couldn’t spot any dated deliverables in that outline. Try pasting a clearer
                assessment section.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {imp.drafts.map((draft) => {
                const kindMeta = KIND_META[draft.kind];
                const KindIcon = kindMeta.icon;
                return (
                  <li
                    key={draft.key}
                    className={clsx(
                      "rounded-2xl bg-surface-2 p-3 ring-1 transition-colors",
                      draft.selected ? "ring-accent/40" : "ring-hairline",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <Checkbox
                        checked={draft.selected}
                        onChange={() => imp.toggleDraft(draft.key)}
                        ariaLabel={`Include ${draft.title || "task"}`}
                        className="mt-2"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <Input
                          value={draft.title}
                          onChange={(event) => imp.setDraftTitle(draft.key, event.target.value)}
                          aria-label="Task title"
                          className="h-10 font-medium"
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="neutral">
                            <KindIcon className="h-3 w-3" aria-hidden="true" />
                            {kindMeta.label}
                          </Badge>
                          {draft.due ? (
                            <Badge tone="neutral">
                              <CalendarDays className="h-3 w-3" aria-hidden="true" />
                              <span className="num">{formatDue(draft.due, now)}</span>
                            </Badge>
                          ) : (
                            <span className="text-xs text-text-faint">No date found</span>
                          )}
                          {draft.weightPercent != null && (
                            <Badge tone="accent">
                              <span className="num">{draft.weightPercent}%</span>
                            </Badge>
                          )}
                          {draft.duplicateOfTaskId && (
                            <span className="text-[11px] font-medium text-text-muted">
                              Already in your tasks
                            </span>
                          )}
                        </div>
                        {draft.sourceQuote && (
                          <p className="text-xs italic leading-relaxed text-text-muted">
                            “{draft.sourceQuote}”
                          </p>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {imp.pdfText !== null && (
            <div className="rounded-2xl bg-surface-2 ring-1 ring-hairline">
              <button
                type="button"
                aria-expanded={showPdfText}
                onClick={() => setShowPdfText((value) => !value)}
                className="flex w-full items-center justify-between gap-2 rounded-2xl px-3.5 py-3 text-left text-[13px] font-medium text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <span>Text read from PDF</span>
                <span className="text-xs font-normal text-text-faint">
                  {showPdfText ? "Hide" : "Show"}
                </span>
              </button>
              <Collapse open={showPdfText}>
                <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words border-t-[0.5px] border-hairline px-3.5 py-3 font-mono text-[11px] leading-relaxed text-text-muted">
                  {imp.pdfText}
                </pre>
              </Collapse>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}

export default OutlineImportSheet;
