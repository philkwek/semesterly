"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { SPRING_SNAPPY } from "@/lib/motion";

export interface PopoverProps {
  open: boolean;
  onClose: (reason: "outside" | "escape") => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  align?: "start" | "end";
  /** Match the popup width to its anchor (e.g. select fields). */
  matchWidth?: boolean;
  className?: string;
  children: React.ReactNode;
  ariaLabel?: string;
  role?: string;
}

interface PopoverPosition {
  top: number;
  left: number;
  placement: "top" | "bottom";
  width: number | null;
}

const POPOVER_MARGIN = 8;
const POPOVER_GAP = 6;

/**
 * Anchored popover portalled to document.body. Fixed positioned, flips above
 * when there is no room below, clamps inside the viewport, and closes on
 * outside pointer-down or Escape (returning focus to the anchor).
 */
export function Popover({
  open,
  onClose,
  anchorRef,
  align = "start",
  matchWidth = false,
  className,
  children,
  ariaLabel,
  role,
}: PopoverProps) {
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // Position next to the anchor, flipping/clamping into the viewport.
  useLayoutEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const anchorEl = anchorRef.current;
      const popoverEl = popoverRef.current;
      if (!anchorEl || !popoverEl) return;

      const anchorRect = anchorEl.getBoundingClientRect();
      if (matchWidth) {
        popoverEl.style.width = `${Math.round(anchorRect.width)}px`;
      } else {
        popoverEl.style.width = "";
      }

      // offsetWidth/Height ignore transforms, so the open animation's scale
      // can't make the popover look smaller than it is and slip past the edge.
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = window.innerHeight;
      const width = popoverEl.offsetWidth;
      const height = popoverEl.offsetHeight;

      const preferredLeft =
        align === "end" ? anchorRect.right - width : anchorRect.left;
      const maxLeft = Math.max(POPOVER_MARGIN, viewportWidth - width - POPOVER_MARGIN);
      const left = Math.min(Math.max(preferredLeft, POPOVER_MARGIN), maxLeft);

      let top = anchorRect.bottom + POPOVER_GAP;
      let placement: PopoverPosition["placement"] = "bottom";
      if (top + height > viewportHeight - POPOVER_MARGIN) {
        const above = anchorRect.top - POPOVER_GAP - height;
        if (above >= POPOVER_MARGIN) {
          top = above;
          placement = "top";
        } else {
          const maxTop = Math.max(POPOVER_MARGIN, viewportHeight - height - POPOVER_MARGIN);
          top = Math.min(Math.max(top, POPOVER_MARGIN), maxTop);
        }
      }

      const nextWidth = matchWidth ? Math.round(anchorRect.width) : null;
      setPosition((previous) =>
        previous &&
        previous.top === top &&
        previous.left === left &&
        previous.placement === placement &&
        previous.width === nextWidth
          ? previous
          : { top, left, placement, width: nextWidth },
      );
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(updatePosition) : null;
    if (observer && popoverRef.current) observer.observe(popoverRef.current);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      observer?.disconnect();
    };
  }, [align, anchorRef, matchWidth, open]);

  // Outside pointer-down and Escape close.
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (anchorRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      onCloseRef.current("outside");
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      anchorRef.current?.focus();
      onCloseRef.current("escape");
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [anchorRef, open]);

  const placementOffset = position?.placement === "top" ? 6 : -6;

  return (
    typeof document !== "undefined" &&
    createPortal(
      <AnimatePresence>
        {open && (
          <motion.div
            ref={popoverRef}
            data-popover
            role={role}
            aria-label={ariaLabel}
            initial={{ opacity: 0, scale: 0.92, y: placementOffset }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: placementOffset }}
            transition={SPRING_SNAPPY}
            style={{
              top: position?.top ?? 0,
              left: position?.left ?? 0,
              width: position?.width ?? undefined,
            }}
            className={clsx(
              "fixed z-50 max-w-[calc(100vw-2rem)] rounded-[14px] border border-hairline bg-surface shadow-float",
              position?.placement === "top"
                ? align === "end"
                  ? "origin-bottom-right"
                  : "origin-bottom-left"
                : align === "end"
                  ? "origin-top-right"
                  : "origin-top-left",
              className,
            )}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
    )
  );
}

export default Popover;
