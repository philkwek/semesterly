"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import type { LucideIcon } from "lucide-react";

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

/**
 * Minimal dropdown menu: trigger button + items, closes on outside click / Escape.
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
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && containerRef.current?.contains(target)) return;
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
      "flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-sm transition-colors",
      "focus-visible:bg-surface-2 focus-visible:outline-none",
      item.danger
        ? "text-danger hover:bg-danger-soft focus-visible:bg-danger-soft"
        : "text-text hover:bg-surface-2",
      item.disabled && "pointer-events-none opacity-40",
    );

  return (
    <div ref={containerRef} className={clsx("relative inline-block", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        className={clsx(
          "inline-flex h-11 w-11 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
          open && "bg-surface-2 text-text",
          triggerClassName,
        )}
      >
        {trigger}
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-orientation="vertical"
          className={clsx(
            "absolute z-50 mt-1.5 min-w-[11rem] max-w-[min(18rem,calc(100vw-2rem))] rounded-[14px] bg-material-strong p-1 shadow-float backdrop-blur-xl backdrop-saturate-150 animate-scale-in",
            align === "end" ? "right-0 origin-top-right" : "left-0 origin-top-left",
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
        </div>
      )}
    </div>
  );
}

export default Menu;
