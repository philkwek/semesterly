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
  /** Fill the whole mobile viewport instead of floating inset from the edges. */
  fullScreenOnMobile?: boolean;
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
 * Installed iOS web apps with the default (opaque) status bar start the
 * viewport below the status bar, making the web viewport shorter than the
 * screen. Returns half that gap so dialogs can be centred on the physical
 * screen; always 0 in browsers, on Android, and outside standalone mode.
 */
function getStandaloneTopOffset(): number {
  if (typeof window === "undefined") return 0;
  const standalone =
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches) ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (!standalone) return 0;
  const gap = window.screen.height - window.innerHeight;
  // Ignore keyboard-sized or bogus gaps; status bars are <= ~120px.
  if (gap <= 0 || gap > 120) return 0;
  return Math.round(gap / 2);
}

function subscribeViewport(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("resize", onStoreChange);
  window.addEventListener("orientationchange", onStoreChange);
  window.visualViewport?.addEventListener("resize", onStoreChange);
  return () => {
    window.removeEventListener("resize", onStoreChange);
    window.removeEventListener("orientationchange", onStoreChange);
    window.visualViewport?.removeEventListener("resize", onStoreChange);
  };
}

function useStandaloneTopOffset(): number {
  return useSyncExternalStore(subscribeViewport, getStandaloneTopOffset, () => 0);
}

/**
 * Responsive floating modal: centered materialize dialog (scale + blur + fade)
 * on every viewport, inset from the screen edges on mobile. With
 * `fullScreenOnMobile`, fills the mobile viewport edge-to-edge instead.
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
  fullScreenOnMobile = false,
}: SheetProps) {
  const mounted = useMounted();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const standaloneOffset = useStandaloneTopOffset();
  const centerShift = fullScreenOnMobile ? 0 : standaloneOffset;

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
      // A popover opened from this sheet handles its own Escape.
      const popoverOpen = Boolean(
        panelRef.current?.querySelector('[aria-haspopup][aria-expanded="true"]'),
      );
      if (event.key === "Escape") {
        if (popoverOpen) return;
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      // The popover is portalled outside the panel; leave focus in it.
      const target = document.activeElement;
      if (popoverOpen && target?.closest("[data-popover]")) return;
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
        <div
          className={clsx(
            "fixed inset-0 z-50 flex justify-center",
            fullScreenOnMobile
              ? "items-stretch p-0 sm:items-center sm:p-4"
              : "items-center p-3 sm:p-4",
          )}
          style={
            centerShift
              ? ({ "--modal-shift": `${centerShift * 2}px` } as React.CSSProperties)
              : undefined
          }
        >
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
            style={centerShift ? { marginBottom: centerShift * 2 } : undefined}
            className={clsx(
              "relative z-10 flex w-full justify-center",
              fullScreenOnMobile ? "h-full max-w-none sm:h-auto sm:max-w-lg" : "max-w-lg",
            )}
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
                "relative flex w-full flex-col overflow-hidden bg-surface text-text shadow-float outline-none",
                fullScreenOnMobile
                  ? "h-full max-h-none rounded-none sm:h-auto sm:max-h-[90dvh] sm:rounded-[20px]"
                  : "max-h-[calc(100dvh-1.5rem-var(--modal-shift,0px))] rounded-[20px] sm:max-h-[90dvh]",
                className,
              )}
            >
              {hasHeader && (
                <div
                  className={clsx(
                    "flex shrink-0 items-start justify-between gap-3 px-5 pb-3",
                    fullScreenOnMobile
                      ? "pt-[max(1.25rem,env(safe-area-inset-top))] sm:pt-5"
                      : "pt-5",
                  )}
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

              <div
                className={clsx(
                  "min-h-0 flex-1 overflow-y-auto overscroll-contain px-5",
                  fullScreenOnMobile
                    ? "pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5"
                    : "pb-5",
                )}
              >
                {children}
              </div>

              {footer && (
                <div
                  className={clsx(
                    "shrink-0 border-t-[0.5px] border-hairline bg-surface px-5 pt-3",
                    fullScreenOnMobile
                      ? "pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3"
                      : "pb-3",
                  )}
                >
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
