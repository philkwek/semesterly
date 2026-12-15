"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { X } from "lucide-react";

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
 * Responsive modal: bottom sheet with drag handle on mobile (<640px),
 * centered dialog on desktop. Escape / backdrop closes, focus is trapped,
 * background scroll is locked.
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

  // Drag-to-dismiss (mobile handle only).
  const dragStartY = useRef<number | null>(null);
  const [dragY, setDragY] = useState(0);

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

  if (!mounted || !open) return null;

  const hasHeader = Boolean(title || description || !hideClose);

  const dialog = (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      {/* Backdrop */}
      <div
        onClick={close}
        aria-hidden="true"
        className="absolute inset-0 cursor-default bg-black/40 backdrop-blur-[2px] animate-fade-in"
      />

      {/* Panel */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={!title ? (ariaLabel ?? "Dialog") : undefined}
        tabIndex={-1}
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
        className={clsx(
          "relative z-10 flex max-h-[90dvh] w-full flex-col overflow-hidden border border-border bg-surface text-text shadow-2xl shadow-black/20 outline-none",
          "rounded-t-2xl animate-slide-up sm:max-w-lg sm:rounded-2xl sm:animate-scale-in",
          dragY === 0 && "sm:transition-transform",
          className,
        )}
      >
        {/* Drag handle (mobile only) */}
        <div
          className="flex shrink-0 touch-none justify-center pb-1 pt-2.5 sm:hidden"
          onTouchStart={(e) => {
            dragStartY.current = e.touches[0]?.clientY ?? null;
          }}
          onTouchMove={(e) => {
            if (dragStartY.current == null) return;
            const y = e.touches[0]?.clientY ?? dragStartY.current;
            setDragY(Math.max(0, y - dragStartY.current));
          }}
          onTouchEnd={() => {
            if (dragY > 90) {
              dragStartY.current = null;
              setDragY(0);
              close();
            } else {
              dragStartY.current = null;
              setDragY(0);
            }
          }}
          onTouchCancel={() => {
            dragStartY.current = null;
            setDragY(0);
          }}
        >
          <span className="h-1.5 w-10 rounded-full bg-border-strong" aria-hidden="true" />
        </div>

        {hasHeader && (
          <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-1 sm:pt-5">
            <div className="min-w-0">
              {title && (
                <h2 id={titleId} className="text-base font-semibold tracking-tight text-text">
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
                className="-mr-1.5 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:h-9 sm:w-9"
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
          <div className="shrink-0 border-t border-border bg-surface px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:pb-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(dialog, document.body);
}

function getFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true" && el.tabIndex !== -1,
  );
}

export default Sheet;
