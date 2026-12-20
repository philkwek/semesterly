"use client";

import { useCallback, useEffect, useId, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { FADE_FAST, SPRING_DEFAULT } from "@/lib/motion";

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

/**
 * Responsive floating modal: centered materialize dialog (scale + blur + fade)
 * on every viewport, inset from the screen edges on mobile.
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
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  const close = useCallback(() => {
    onCloseRef.current();
  }, []);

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

  if (!mounted) return null;

  const hasHeader = Boolean(title || description || !hideClose);

  const dialog = (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          {/* Backdrop */}
          <motion.div
            onClick={close}
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FADE_FAST}
            className="absolute inset-0 cursor-default bg-black/30"
          />

          {/* Outer transition wrapper */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, filter: "blur(6px)" }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            exit={{
              opacity: 0,
              scale: 0.96,
              filter: "blur(4px)",
              transition: { duration: 0.16, ease: [0.32, 0.72, 0, 1] },
            }}
            transition={SPRING_DEFAULT}
            className="relative z-10 flex w-full max-w-lg justify-center"
          >
            {/* Panel */}
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={title ? titleId : undefined}
              aria-label={!title ? (ariaLabel ?? "Dialog") : undefined}
              tabIndex={-1}
              className={clsx(
                "relative flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden bg-surface text-text shadow-float outline-none sm:max-h-[90dvh]",
                "rounded-[20px]",
                className,
              )}
            >
              {hasHeader && (
                <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-5">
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

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">
                {children}
              </div>

              {footer && (
                <div className="shrink-0 border-t-[0.5px] border-hairline bg-surface px-5 pb-3 pt-3">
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
