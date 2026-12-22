"use client";

import { useState } from "react";
import { Inbox } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import { CanvasReviewSheet } from "@/components/canvas/CanvasReviewSheet";
import { useCanvasReview } from "@/components/canvas/useCanvasReview";

/** Today card that opens the review sheet for new Canvas items. */
export function CanvasReviewCard() {
  const { total, flaggedCount } = useCanvasReview();
  const [open, setOpen] = useState(false);

  // Keep the sheet mounted while it is open, even after the last item is handled.
  if (total === 0 && !open) return null;

  return (
    <>
      {total > 0 && (
        <section className="min-w-0">
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <Inbox className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
              <h2 className="label-mono truncate">New from Canvas</h2>
              <Badge tone="neutral" className="num">
                {total}
              </Badge>
            </div>
          </div>

          <Card>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-text">
                  {total} item{total === 1 ? "" : "s"} to review
                </p>
                {flaggedCount > 0 && (
                  <p className="mt-0.5 text-[13px] text-text-muted">
                    {flaggedCount} may already be in your tasks
                  </p>
                )}
              </div>
              <Button size="sm" className="shrink-0" onClick={() => setOpen(true)}>
                Review
              </Button>
            </div>
          </Card>
        </section>
      )}

      <CanvasReviewSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export default CanvasReviewCard;
