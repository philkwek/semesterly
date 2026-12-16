"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import clsx from "clsx";
import type { LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { SPRING_SNAPPY } from "@/lib/motion";

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  onSelect?: () => void;
  /** Render as a navigation link instead of a button. */
  href?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Draw a divider above this item. */
  separatorBefore?: boolean;
}

export interface MenuProps {
  /** Content inside the trigger button (icon or label). */
  trigger: React.ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
  ariaLabel?: string;
  triggerClassName?: string;
  className?: string;
}

interface MenuPosition {
  top: number;
  left: number;
  placement: "top" | "bottom";
}

/**
 * Minimal dropdown menu: trigger button + items, closes on outside click / Escape.
 * The popup is portalled to the document body with fixed positioning and scales
 * symmetrically from its trigger anchor.
 */
export function Menu({
  trigger,
  items,
  align = "end",
  ariaLabel = "Open menu",
  triggerClassName,
  className,
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback((restoreFocus = false) => {
    // Keep `position` intact so the exit animation stays anchored in place.
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  // Position the portalled menu next to its trigger, flipping/clamping to stay
  // inside the viewport.
  useLayoutEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const triggerEl = triggerRef.current;
      const menuEl = menuRef.current;
      if (!triggerEl || !menuEl) return;

      const triggerRect = triggerEl.getBoundingClientRect();
      // Layout size, not getBoundingClientRect: the open animation scales the
      // menu down, which would make it measure smaller and overflow the edge.
      const menuRect = { width: menuEl.offsetWidth, height: menuEl.offsetHeight };
      const margin = 8;
      const gap = 6;
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = window.innerHeight;

      const preferredLeft =
        align === "end" ? triggerRect.right - menuRect.width : triggerRect.left;
      const maxLeft = Math.max(margin, viewportWidth - menuRect.width - margin);
      const left = Math.min(Math.max(preferredLeft, margin), maxLeft);

      let top = triggerRect.bottom + gap;
      let placement: MenuPosition["placement"] = "bottom";
      if (
        top + menuRect.height > viewportHeight - margin &&
        triggerRect.top - gap - menuRect.height >= margin
      ) {
        top = triggerRect.top - gap - menuRect.height;
        placement = "top";
      }

      setPosition((previous) =>
        previous &&
        previous.top === top &&
        previous.left === left &&
        previous.placement === placement
          ? previous
          : { top, left, placement },
      );
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [align, open]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: Event) => {
      const target = event.target;
      if (
        target instanceof Node &&
        (containerRef.current?.contains(target) || menuRef.current?.contains(target))
      ) {
        return;
      }
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const menuEl = menuRef.current;
      if (!menuEl) return;
      const entries = Array.from(
        menuEl.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])'),
      );
      if (entries.length === 0) return;
      event.preventDefault();
      const current = entries.indexOf(document.activeElement as HTMLElement);
      let next: number;
      if (current === -1) {
        next = event.key === "ArrowDown" ? 0 : entries.length - 1;
      } else {
        next = (current + (event.key === "ArrowDown" ? 1 : -1) + entries.length) % entries.length;
      }
      entries[next]?.focus();
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  const itemClass = (item: MenuItem) =>
    clsx(
      "flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-sm transition-[background-color,transform] duration-100 ease-[var(--ease-out)] active:scale-[0.98]",
      "focus-visible:bg-surface-2 focus-visible:outline-none",
      item.danger
        ? "text-danger hover:bg-danger-soft focus-visible:bg-danger-soft"
        : "text-text hover:bg-surface-2",
      item.disabled && "pointer-events-none opacity-40",
    );

  const placementOffset = position?.placement === "top" ? 6 : -6;

  return (
    <div ref={containerRef} className={clsx("relative inline-block", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => {
          if (!open) setPosition(null);
          setOpen((v) => !v);
        }}
        className={clsx(
          "pressable inline-flex h-11 w-11 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
          open && "bg-surface-2 text-text",
          triggerClassName,
        )}
      >
        {trigger}
      </button>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={menuRef}
                role="menu"
                aria-orientation="vertical"
                initial={{ opacity: 0, scale: 0.92, y: placementOffset }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.92, y: placementOffset }}
                transition={SPRING_SNAPPY}
                style={{
                  top: position?.top ?? 0,
                  left: position?.left ?? 0,
                  visibility: position ? "visible" : "hidden",
                }}
                className={clsx(
                  "fixed z-50 min-w-[11rem] max-w-[min(18rem,calc(100vw-2rem))] rounded-[14px] bg-material-strong p-1 shadow-float backdrop-blur-xl backdrop-saturate-150",
                  position?.placement === "top"
                    ? align === "end"
                      ? "origin-bottom-right"
                      : "origin-bottom-left"
                    : align === "end"
                      ? "origin-top-right"
                      : "origin-top-left",
                )}
              >
                {items.map((item, index) => {
                  const Icon = item.icon;
                  const content = (
                    <>
                      {Icon && (
                        <Icon
                          className={clsx("h-4 w-4 shrink-0", item.danger ? "text-danger" : "text-text-muted")}
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">{item.label}</span>
                    </>
                  );
                  return (
                    <div key={`${item.label}-${index}`} role="none">
                      {item.separatorBefore && index > 0 && (
                        <div className="mx-2 my-1 h-[0.5px] bg-hairline" role="separator" />
                      )}
                      {item.href && !item.disabled ? (
                        <Link
                          href={item.href}
                          role="menuitem"
                          className={itemClass(item)}
                          onClick={() => close()}
                        >
                          {content}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          aria-disabled={item.disabled || undefined}
                          disabled={item.disabled}
                          className={itemClass(item)}
                          onClick={() => {
                            if (item.disabled) return;
                            close();
                            item.onSelect?.();
                          }}
                        >
                          {content}
                        </button>
                      )}
                    </div>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}

export default Menu;
