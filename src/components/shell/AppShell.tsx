"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import {
  CalendarDays,
  Check,
  Layers,
  Plus,
  Repeat,
  Settings,
  SquareCheck,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useQuickAdd } from "./QuickAddContext";
import { ShellWeekLabel } from "./ShellInfoContext";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Hidden from the mobile bottom tab bar (reachable elsewhere). */
  mobileHidden?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Today", icon: Sun },
  { href: "/tasks", label: "Tasks", icon: SquareCheck },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/modules", label: "Modules", icon: Layers },
  { href: "/automations", label: "Automations", icon: Repeat, mobileHidden: true },
  { href: "/settings", label: "Settings", icon: Settings },
];

const MOBILE_NAV_ITEMS = NAV_ITEMS.filter((item) => !item.mobileHidden);

function isActivePath(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  const role = target.getAttribute("role");
  return role === "textbox" || role === "combobox" || role === "searchbox";
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { openQuickAdd } = useQuickAdd();

  // Keyboard shortcut: "n" opens quick add (unless typing in a field).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== "n" && event.key !== "N") return;
      if (isTypingTarget(event.target)) return;
      if (event.repeat) return;
      event.preventDefault();
      openQuickAdd();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openQuickAdd]);

  return (
    <div className="min-h-dvh bg-bg text-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-xl focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-text focus:shadow-lg focus:ring-2 focus:ring-accent/50"
      >
        Skip to content
      </a>

      {/* ---------- Desktop sidebar ---------- */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-bg-subtle px-3 py-4 lg:flex">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          aria-label="Semesterly home"
        >
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-accent text-accent-fg shadow-sm shadow-accent/20"
            aria-hidden="true"
          >
            <Check className="h-[18px] w-[18px]" strokeWidth={3} />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-text">Semesterly</span>
        </Link>

        <div className="mt-5">
          <Button
            onClick={() => openQuickAdd()}
            className="w-full justify-between px-3"
            aria-label="New task"
          >
            <span className="flex items-center gap-2">
              <Plus className="h-4 w-4" aria-hidden="true" />
              New task
            </span>
            <kbd className="rounded-md border border-white/25 bg-white/10 px-1.5 py-0.5 font-sans text-[10px] font-medium leading-none text-accent-fg/90">
              N
            </kbd>
          </Button>
        </div>

        <nav aria-label="Primary" className="mt-5 flex flex-col gap-0.5">
          {NAV_ITEMS.map((item) => {
            const active = isActivePath(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm transition-colors duration-150",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                  active
                    ? "bg-accent-soft font-medium text-accent"
                    : "text-text-muted hover:bg-surface-2 hover:text-text",
                )}
              >
                <Icon
                  className="h-[18px] w-[18px] shrink-0"
                  strokeWidth={active ? 2.1 : 1.8}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-3 border-t border-border pt-3 empty:hidden">
          <ShellWeekLabel />
        </div>
      </aside>

      {/* ---------- Content ---------- */}
      <div className="flex min-h-dvh flex-col lg:pl-60">
        <main
          id="main-content"
          className="mx-auto w-full max-w-5xl flex-1 px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-0 sm:px-6 lg:max-w-6xl lg:px-8 lg:pb-12 lg:pt-8"
        >
          {children}
        </main>
      </div>

      {/* ---------- Mobile floating "+" ---------- */}
      <button
        type="button"
        onClick={() => openQuickAdd()}
        aria-label="New task"
        className={clsx(
          "fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full",
          "bg-accent text-accent-fg shadow-lg shadow-accent/25 transition-transform duration-150 active:scale-95",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg lg:hidden",
        )}
      >
        <Plus className="h-6 w-6" strokeWidth={2.25} aria-hidden="true" />
      </button>

      {/* ---------- Mobile bottom tab bar ---------- */}
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 pb-safe backdrop-blur-md lg:hidden"
      >
        <div className="grid h-16 grid-cols-5">
          {MOBILE_NAV_ITEMS.map((item) => {
            const active = isActivePath(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "flex min-h-[44px] flex-col items-center justify-center gap-1 text-[11px] font-medium leading-none transition-colors duration-150",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                  active ? "text-accent" : "text-text-muted active:text-text",
                )}
              >
                <Icon
                  className="h-5 w-5"
                  strokeWidth={active ? 2.2 : 1.8}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default AppShell;
export { QuickAddProvider, QuickAddContext, useQuickAdd } from "./QuickAddContext";
export type { QuickAddContextValue, QuickAddPrefill } from "./QuickAddContext";
export {
  ShellInfoProvider,
  ShellInfoContext,
  ShellWeekLabel,
  useShellInfo,
} from "./ShellInfoContext";
export type { ShellInfo, ShellInfoProviderProps } from "./ShellInfoContext";
