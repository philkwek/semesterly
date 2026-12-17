"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { X } from "lucide-react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useTransform,
} from "motion/react";
import {
  FADE_FAST,
  SPRING_DEFAULT,
  SPRING_SHEET,
  project,
  rubberband,
} from "@/lib/motion";

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  /** Sticky footer content (usually action buttons). */
  footer?: React.ReactNode;
  /** Hide the top-right close button. */
  hideClose?: boolean;
  /** Extra classes for the dialog panel (e.g. sm:max-w-xl). */
  className?: string;
  /** Accessible label when no title is provided. */
  ariaLabel?: string;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

const noopSubscribe = () => () => {};

/** true only after hydration on the client (safe for portals). */
function useMounted(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return () => {};
      }
      const mql = window.matchMedia("(min-width: 640px)");
      mql.addEventListener("change", onStoreChange);
      return () => mql.removeEventListener("change", onStoreChange);
    },
    () =>
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(min-width: 640px)").matches
        : false,
    () => false,
  );
}

interface PointerSample {
  y: number;
  t: number;
}

/**
 * Responsive modal: iOS-physics bottom sheet with 1:1 pointer-events drag-to-dismiss,
 * rubber-banding, and velocity handoff on mobile (<640px); centered materialize dialog on desktop.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  hideClose = false,
  className,
  ariaLabel,
}: SheetProps) {
  const mounted = useMounted();
  const isDesktop = useIsDesktop();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // 1:1 Pointer Events drag-to-dismiss state (mobile).
  const dragY = useMotionValue(0);
  const backdropScaleOpacity = useTransform(dragY, [0, 320], [1, 0.15]);
  const dragSessionRef = useRef<{
    pointerId: number;
    startClientY: number;
    startDragY: number;
    samples: PointerSample[];
  } | null>(null);
  const [dismissedByDrag, setDismissedByDrag] = useState(false);

  const close = useCallback(() => {
    onCloseRef.current();
  }, []);

  // Reset drag offset whenever the sheet opens.
  useEffect(() => {
    if (open) {
      dragY.stop();
      dragY.set(0);
    }
  }, [open, dragY]);

  // Escape, focus trap and body scroll lock.
  useEffect(() => {
    if (!open || !mounted) return;

    const previouslyFocused =
      typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Move focus into the dialog (prefer the first field, otherwise the panel).
    const focusTimer = window.setTimeout(() => {
      const panelEl = panelRef.current;
      if (!panelEl) return;
      const firstField = panelEl.querySelector<HTMLElement>(
        "input:not([disabled]):not([type='hidden']), textarea:not([disabled]), select:not([disabled])",
      );
      (firstField ?? panelEl).focus({ preventScroll: true });
    }, 0);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const panelEl = panelRef.current;
      const focusables = getFocusable(panelEl);
      if (focusables.length === 0) {
        event.preventDefault();
        panelEl.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && panelEl.contains(active);

      if (event.shiftKey) {
        if (!inside || active === first || active === panelEl) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused && typeof previouslyFocused.focus === "function") {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [open, mounted]);

  const handleDragPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDesktop) return;
    // Ignore clicks on interactive controls (e.g. Close button) inside the header.
    if (
      e.target instanceof Element &&
      e.target.closest("button, a, input, select, textarea, [role='button']")
    ) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    // Interruptible: stop any in-flight spring and continue from the live presentation value.
    dragY.stop();
    const now = performance.now();
    dragSessionRef.current = {
      pointerId: e.pointerId,
      startClientY: e.clientY,
      startDragY: dragY.get(),
      samples: [{ y: e.clientY, t: now }],
    };
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;

    const now = performance.now();
    session.samples.push({ y: e.clientY, t: now });
    // Keep a rolling 100ms window for release velocity.
    while (session.samples.length > 2 && now - session.samples[0].t > 100) {
      session.samples.shift();
    }

    const rawY = session.startDragY + (e.clientY - session.startClientY);
    if (rawY >= 0) {
      dragY.set(rawY);
    } else {
      // Soft rubber-band resistance when pulling upward past the resting detent.
      dragY.set(rubberband(rawY, 180, 0.55));
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    dragSessionRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const currentY = dragY.get();
    const samples = session.samples;
    let velocity = 0;
    if (samples.length >= 2) {
      const first = samples[0];
      const last = samples[samples.length - 1];
      const dt = (last.t - first.t) / 1000;
      if (dt > 0.004) {
        velocity = (last.y - first.y) / dt;
      }
    }

    const panelHeight = panelRef.current?.offsetHeight ?? 400;
    const projectedY = currentY + project(velocity, 0.992);
    const shouldDismiss =
      currentY > 12 &&
      (projectedY > Math.min(panelHeight * 0.42, 160) || velocity > 650);

    if (shouldDismiss) {
      setDismissedByDrag(true);
      animate(dragY, panelHeight + 48, {
        type: "spring",
        visualDuration: 0.26,
        bounce: 0,
        velocity,
      });
      close();
    } else {
      animate(dragY, 0, {
        ...SPRING_SHEET,
        velocity,
      });
    }
  };

  if (!mounted) return null;

  const hasHeader = Boolean(title || description || !hideClose);

  const dialog = (
    <AnimatePresence onExitComplete={() => setDismissedByDrag(false)}>
      {open && (
        <div className="fixed inset-x-0 top-0 -bottom-40 z-50 flex items-end justify-center pb-40 sm:inset-0 sm:items-center sm:p-4">
          {/* Backdrop */}
          <motion.div
            onClick={close}
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FADE_FAST}
            style={!isDesktop ? { opacity: backdropScaleOpacity } : undefined}
            className="absolute inset-0 cursor-default bg-black/30"
          />

          {/* Outer transition wrapper (handles symmetric enter/exit without conflicting with dragY).
              The extra bottom padding on the overlay plus the wrapper's ::after overscan keep
              the modal flush with the keyboard on iOS, where the fixed layer can stop slightly
              short of the visible bottom and expose the page background. */}
          <motion.div
            initial={
              isDesktop
                ? { opacity: 0, scale: 0.95, filter: "blur(6px)" }
                : { y: "100%" }
            }
            animate={
              isDesktop
                ? { opacity: 1, scale: 1, filter: "blur(0px)" }
                : { y: 0 }
            }
            exit={
              isDesktop
                ? { opacity: 0, scale: 0.96, filter: "blur(4px)", transition: { duration: 0.16, ease: [0.32, 0.72, 0, 1] } }
                : dismissedByDrag
                  ? { opacity: 0, transition: { duration: 0.22 } }
                  : { y: "100%", transition: { duration: 0.26, ease: [0.32, 0.72, 0, 1] } }
            }
            transition={isDesktop ? SPRING_DEFAULT : SPRING_SHEET}
            className="relative z-10 flex w-full justify-center after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-40 after:bg-surface after:content-[''] sm:max-w-lg sm:after:hidden"
          >
            {/* Panel */}
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={title ? titleId : undefined}
              aria-label={!title ? (ariaLabel ?? "Dialog") : undefined}
              tabIndex={-1}
              style={!isDesktop ? { y: dragY } : undefined}
              className={clsx(
                "relative flex max-h-[90dvh] w-full flex-col overflow-hidden bg-surface text-text shadow-float outline-none",
                "rounded-t-[22px] sm:rounded-[20px]",
                className,
              )}
            >
              {/* Drag handle (mobile only) */}
              <div
                className="flex shrink-0 touch-none justify-center pb-1 pt-2.5 sm:hidden"
                onPointerDown={handleDragPointerDown}
                onPointerMove={handleDragPointerMove}
                onPointerUp={finishDrag}
                onPointerCancel={finishDrag}
              >
                <span className="h-[5px] w-9 rounded-full bg-border-strong" aria-hidden="true" />
              </div>

              {hasHeader && (
                <div
                  onPointerDown={handleDragPointerDown}
                  onPointerMove={handleDragPointerMove}
                  onPointerUp={finishDrag}
                  onPointerCancel={finishDrag}
                  className="flex shrink-0 touch-none items-start justify-between gap-3 px-5 pb-3 pt-1 sm:touch-auto sm:pt-5"
                >
                  <div className="min-w-0">
                    {title && (
                      <h2 id={titleId} className="font-display text-[17px] text-text">
                        {title}
                      </h2>
                    )}
                    {description && (
                      <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">{description}</p>
                    )}
                  </div>
                  {!hideClose && (
                    <button
                      type="button"
                      onClick={close}
                      aria-label="Close"
                      className="pressable -mr-1.5 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-muted transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:h-9 sm:w-9"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5">
                {children}
              </div>

              {footer && (
                <div className="shrink-0 border-t-[0.5px] border-hairline bg-surface px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:pb-3">
                  {footer}
                </div>
              )}
            </motion.div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  return createPortal(dialog, document.body);
}

function getFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true" && el.tabIndex !== -1,
  );
}

export default Sheet;
