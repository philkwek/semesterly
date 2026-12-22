"use client";

import { useState } from "react";
import { CircleCheck, LoaderCircle, Plus } from "lucide-react";
import { Button, Card, Sheet, useToast } from "@/components/ui";
import { SectionEmpty } from "@/components/today/SectionEmpty";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { useSimilarCheckRunning } from "@/hooks/useSimilarTasks";
import type { CanvasPendingItem, ID } from "@/lib/types";
import { defaultSelected, type ReviewEntry } from "./canvasReview";
import { CanvasReviewRow, type CanvasPendingPatch } from "./CanvasReviewRow";
import { useCanvasReview } from "./useCanvasReview";

export interface CanvasReviewSheetProps {
  open: boolean;
  onClose: () => void;
}

/** Review sheet for pending Canvas items: add, link, dismiss or edit each one. */
export function CanvasReviewSheet({ open, onClose }: CanvasReviewSheetProps) {
  const data = useData();
  const {
    updateCanvasPending,
    addCanvasPending,
    linkCanvasPending,
    dismissCanvasPending,
    restoreCanvasPending,
  } = data;
  const { modules, moduleById, now } = useSemester();
  const { groups, total } = useCanvasReview();
  const similarRunning = useSimilarCheckRunning();
  const { toast } = useToast();

  const [overrides, setOverrides] = useState<Map<ID, boolean>>(() => new Map());
  const [busyKey, setBusyKey] = useState<string | null>(null);

  function findPending(id: ID): CanvasPendingItem | undefined {
    return data.canvasPending.find((item) => item.id === id);
  }

  function selectedEntry(entry: ReviewEntry): boolean {
    if (entry.similar.length > 0) return false;
    return overrides.get(entry.item.id) ?? defaultSelected(entry.item, now);
  }

  const selectedEntries = [...groups.upcoming, ...groups.past].filter(selectedEntry);
  const selectedCount = selectedEntries.length;
  const unflaggedCount = groups.upcoming.length + groups.past.length;

  function toggleGroup(entries: ReviewEntry[]): void {
    const allSelected = entries.every(selectedEntry);
    setOverrides((prev) => {
      const next = new Map(prev);
      for (const entry of entries) next.set(entry.item.id, !allSelected);
      return next;
    });
  }

  async function updateItem(id: ID, patch: CanvasPendingPatch): Promise<void> {
    try {
      await updateCanvasPending(id, patch);
    } catch {
      toast({ title: "Could not save changes", description: "Please try again." });
    }
  }

  async function addItems(ids: ID[], key: string): Promise<void> {
    if (busyKey !== null || ids.length === 0) return;
    const items = ids
      .map(findPending)
      .filter((item): item is CanvasPendingItem => item !== undefined);
    if (items.length === 0) return;
    setBusyKey(key);
    try {
      await addCanvasPending(items.map((item) => item.id));
      toast({
        title:
          items.length === 1
            ? `Added ${items[0].title}`
            : `Added ${items.length} tasks`,
      });
    } catch {
      toast({ title: "Could not add tasks", description: "Please try again." });
    } finally {
      setBusyKey(null);
    }
  }

  async function linkItem(id: ID, taskId: ID): Promise<void> {
    if (busyKey !== null) return;
    const item = findPending(id);
    if (!item) return;
    const task = data.tasks.find((entry) => entry.id === taskId);
    setBusyKey(`link:${id}`);
    try {
      await linkCanvasPending(id, taskId);
      toast({
        title: `Merged with ${task?.title ?? "your task"}`,
        action: {
          label: "Undo",
          onClick: () => {
            void restoreCanvasPending([item], task);
          },
        },
      });
    } catch {
      toast({ title: "Could not merge", description: "Please try again." });
    } finally {
      setBusyKey(null);
    }
  }

  async function dismissItems(ids: ID[], key: string): Promise<void> {
    if (busyKey !== null || ids.length === 0) return;
    const items = ids
      .map(findPending)
      .filter((item): item is CanvasPendingItem => item !== undefined);
    if (items.length === 0) return;
    setBusyKey(key);
    try {
      await dismissCanvasPending(items.map((item) => item.id));
      toast({
        title:
          items.length === 1
            ? `Dismissed ${items[0].title}`
            : `Dismissed ${items.length} items`,
        action: {
          label: "Undo",
          onClick: () => {
            void restoreCanvasPending(items);
          },
        },
      });
    } catch {
      toast({ title: "Could not dismiss", description: "Please try again." });
    } finally {
      setBusyKey(null);
    }
  }

  const sections: Array<{
    key: string;
    title: string;
    helper?: string;
    entries: ReviewEntry[];
    selectable: boolean;
  }> = [
    {
      key: "flagged",
      title: "Possible duplicates",
      helper: "Same work? Merge them. Your task keeps its details, gets any missing ones from Canvas, and is marked done when you submit.",
      entries: groups.flagged,
      selectable: false,
    },
    { key: "upcoming", title: "Upcoming", entries: groups.upcoming, selectable: true },
    { key: "past", title: "Past or submitted", entries: groups.past, selectable: true },
  ].filter((section) => section.entries.length > 0);

  const footer = unflaggedCount > 0 ? (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button
        variant="secondary"
        size="md"
        loading={busyKey === "bulk:dismiss"}
        disabled={busyKey !== null || selectedCount === 0}
        onClick={() => {
          void dismissItems(
            selectedEntries.map((entry) => entry.item.id),
            "bulk:dismiss",
          );
        }}
      >
        Dismiss {selectedCount}
      </Button>
      <Button
        size="md"
        loading={busyKey === "bulk:add"}
        disabled={busyKey !== null || selectedCount === 0}
        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
        onClick={() => {
          void addItems(
            selectedEntries.map((entry) => entry.item.id),
            "bulk:add",
          );
        }}
      >
        Add {selectedCount} task{selectedCount === 1 ? "" : "s"}
      </Button>
    </div>
  ) : undefined;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="New from Canvas"
      description="Nothing is added to your tasks until you choose."
      className="sm:max-w-xl"
      footer={footer}
      fullScreenOnMobile
    >
      <div className="flex flex-col gap-4 pb-1 pt-1">
        {similarRunning && (
          <div
            aria-live="polite"
            className="flex items-center gap-1.5 px-1 text-xs text-text-muted"
          >
            <LoaderCircle
              className="h-3.5 w-3.5 shrink-0 animate-spin"
              aria-hidden="true"
            />
            <span>Checking for similar tasks…</span>
          </div>
        )}

        {total === 0 ? (
          <Card bare className="overflow-hidden">
            <SectionEmpty
              icon={CircleCheck}
              title="All caught up"
              description="New Canvas items will show up here."
            />
          </Card>
        ) : (
          sections.map((section) => {
            const allSelected =
              section.entries.length > 0 && section.entries.every(selectedEntry);
            return (
              <section key={section.key} className="min-w-0">
                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                  <h3 className="label-mono">{section.title}</h3>
                  {section.selectable && (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => toggleGroup(section.entries)}
                      className="pressable -my-2 min-h-11 shrink-0 rounded-full px-3 py-1 text-xs sm:my-0 sm:min-h-0 font-medium text-text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:pointer-events-none disabled:opacity-50"
                    >
                      {allSelected ? "Clear" : "Select all"}
                    </button>
                  )}
                </div>
                {section.helper && (
                  <p className="mb-2 px-1 text-xs leading-relaxed text-text-muted">
                    {section.helper}
                  </p>
                )}
                <Card bare className="overflow-hidden">
                  <ul className="flex flex-col divide-hairline">
                    {section.entries.map((entry) => (
                      <CanvasReviewRow
                        key={entry.item.id}
                        entry={entry}
                        module={moduleById(entry.item.moduleId)}
                        modules={modules}
                        now={now}
                        selected={selectedEntry(entry)}
                        busyKey={busyKey}
                        onToggleSelected={() => {
                          setOverrides((prev) => {
                            const next = new Map(prev);
                            next.set(entry.item.id, !selectedEntry(entry));
                            return next;
                          });
                        }}
                        onUpdate={(patch) => updateItem(entry.item.id, patch)}
                        onAdd={() => addItems([entry.item.id], `add:${entry.item.id}`)}
                        onLink={(taskId) => linkItem(entry.item.id, taskId)}
                        onDismiss={() =>
                          dismissItems([entry.item.id], `dismiss:${entry.item.id}`)
                        }
                      />
                    ))}
                  </ul>
                </Card>
              </section>
            );
          })
        )}
      </div>
    </Sheet>
  );
}

export default CanvasReviewSheet;
