"use client";

import { useRef } from "react";
import { CircleCheck, CircleX, FileText, LoaderCircle, Plus, Upload, X } from "lucide-react";
import { Button, Sheet, Skeleton } from "@/components/ui";
import type { Module } from "@/lib/types";
import { useNoteScan } from "./useNoteScan";
import type { NoteScanPage, NoteScanStatus } from "./useNoteScan";

export interface NoteScanSheetProps {
  open: boolean;
  module: Module;
  onClose: () => void;
}

function ScanStatusIndicator({ status }: { status: NoteScanStatus }) {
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
  return (
    <span title="Couldn't read page" className="inline-flex">
      <CircleX className="h-3.5 w-3.5 text-danger" aria-label="Couldn't read page" />
    </span>
  );
}

function PageCard({
  page,
  onRemove,
  onRetry,
}: {
  page: NoteScanPage;
  onRemove: () => void;
  onRetry: () => void;
}) {
  return (
    <div className="relative overflow-hidden rounded-xl bg-surface-2 ring-1 ring-hairline">
      <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden bg-white">
        {page.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- data URL thumbnail, no image loader needed.
          <img src={page.image} alt="" className="h-full w-full object-cover" />
        ) : page.status === "reading" ? (
          <Skeleton className="h-full w-full rounded-none" />
        ) : (
          <FileText className="h-5 w-5 text-text-faint" aria-hidden="true" />
        )}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove page ${page.pageNumber}`}
          className="pressable absolute right-1 top-1 inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface/90 text-text-muted transition-colors hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      <div className="flex items-center justify-between gap-1 px-1.5 py-1.5">
        <span className="num text-[11px] font-medium text-text-muted">Page {page.pageNumber}</span>
        <ScanStatusIndicator status={page.status} />
      </div>
      {page.status === "failed" && page.error && (
        <p className="px-1.5 pb-1.5 text-[11px] leading-snug text-danger">{page.error}</p>
      )}
      {page.status === "failed" && (
        <button
          type="button"
          onClick={onRetry}
          className="block w-full border-t-[0.5px] border-hairline py-1.5 text-[11px] font-medium text-accent transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          Try again
        </button>
      )}
    </div>
  );
}

/**
 * "Scan notes" sheet: add photos or PDF pages, read them with AI and create a
 * single note from the transcriptions.
 */
export function NoteScanSheet({ open, module, onClose }: NoteScanSheetProps) {
  const scan = useNoteScan({ open, module, onClose });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const footer = (
    <div className="flex items-center justify-between gap-3">
      <p className="min-w-0 text-xs leading-relaxed text-text-muted">
        {scan.failedCount > 0
          ? `${scan.failedCount} failed page${scan.failedCount === 1 ? "" : "s"} will be left out.`
          : null}
      </p>
      <Button
        size="md"
        onClick={scan.createNote}
        disabled={!scan.canCreate}
        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
      >
        Create note
      </Button>
    </div>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Scan notes"
      description={`${module.code} · ${module.name}`}
      className="sm:max-w-xl"
      footer={footer}
    >
      <div className="flex flex-col gap-3 pb-1 pt-1">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,application/pdf"
          className="hidden"
          aria-label="Add pages to scan"
          onChange={(event) => {
            const files = event.target.files ? Array.from(event.target.files) : [];
            event.target.value = "";
            if (files.length > 0) scan.pickFiles(files);
          }}
        />
        <Button
          variant="secondary"
          size="md"
          className="self-start"
          loading={scan.adding}
          onClick={() => fileInputRef.current?.click()}
          leftIcon={<Upload className="h-4 w-4" aria-hidden="true" />}
        >
          Add pages
        </Button>

        <p className="text-xs leading-relaxed text-text-faint">
          Photos are sent to the AI service to be read. Semesterly doesn&apos;t keep them.
        </p>

        {scan.error && (
          <p
            role="alert"
            className="rounded-xl bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger"
          >
            {scan.error}
          </p>
        )}

        {scan.pageMessage && (
          <p
            role="alert"
            className="rounded-xl bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning"
          >
            {scan.pageMessage}
          </p>
        )}

        {scan.pages.length > 0 && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {scan.pages.map((page) => (
              <PageCard
                key={page.id}
                page={page}
                onRemove={() => scan.removePage(page.id)}
                onRetry={() => scan.retryPage(page.id)}
              />
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}

export default NoteScanSheet;
