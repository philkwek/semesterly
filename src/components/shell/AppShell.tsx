"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import clsx from "clsx";
import {
  CalendarDays,
  Layers,
  Plus,
  Repeat,
  Settings,
  SquareCheck,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import { Button } from "@/components/ui/Button";
import { SPRING_DEFAULT, SPRING_TACTILE } from "@/lib/motion";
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
  { href: "/schedule", label: "Schedule", icon: CalendarDays },
  { href: "/modules", label: "Modules", icon: Layers },
  { href: "/automations", label: "Automations", icon: Repeat, mobileHidden: true },
  { href: "/settings", label: "Settings", icon: Settings },
];

const MOBILE_NAV_ITEMS = NAV_ITEMS.filter((item) => !item.mobileHidden);

/** Pages that show the mobile floating "+" (Today and Tasks). */
const FLOATING_ADD_PATHS = ["/", "/tasks"];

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
  const router = useRouter();
  const { openQuickAdd } = useQuickAdd();
  const [pendingNav, setPendingNav] = useState<{
    href: string;
    fromPath: string | null;
  } | null>(null);
  const pressedHrefRef = useRef<string | null>(null);

  // Drop a pending highlight as soon as the pathname moves away from the route
  // it was started on, so it cannot come back after browser Back.
  if (pendingNav && pendingNav.fromPath !== pathname) setPendingNav(null);
  const highlightedPath =
    pendingNav && pendingNav.fromPath === pathname ? pendingNav.href : pathname;

  const isModifiedEvent = (event: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }) =>
    event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

  const navHandlers = (href: string) => ({
    onPointerDown: (event: React.PointerEvent<HTMLAnchorElement>) => {
      if (event.pointerType !== "touch" && event.button !== 0) return;
      if (isModifiedEvent(event)) return;
      if (isActivePath(pathname, href)) return;
      pressedHrefRef.current = href;
      setPendingNav({ href, fromPath: pathname });
    },
    onClick: (event: React.MouseEvent<HTMLAnchorElement>) => {
      pressedHrefRef.current = null;
      if (isModifiedEvent(event)) return;
      if (isActivePath(pathname, href)) return;
      setPendingNav({ href, fromPath: pathname });
    },
    onPointerCancel: () => {
      if (pressedHrefRef.current === href) pressedHrefRef.current = null;
      setPendingNav((current) =>
        current?.href === href && current.fromPath === pathname ? null : current,
      );
    },
    onPointerLeave: (event: React.PointerEvent<HTMLAnchorElement>) => {
      // Only clear when a mouse press is dragged off the link before click.
      // Touch fires pointerleave before click, and a touch scroll cancels instead.
      if (event.pointerType === "touch") return;
      if (pressedHrefRef.current !== href) return;
      pressedHrefRef.current = null;
      setPendingNav((current) =>
        current?.href === href && current.fromPath === pathname ? null : current,
      );
    },
  });

  // Prefetch every nav destination on mount, including routes that never show
  // up as a link in the mobile tab bar (e.g. Automations).
  useEffect(() => {
    const prefetchAll = () => {
      for (const item of NAV_ITEMS) router.prefetch(item.href);
    };
    prefetchAll();

    let hiddenAt: number | null =
      document.visibilityState === "hidden" ? Date.now() : null;
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (document.visibilityState === "visible") {
        if (hiddenAt !== null && Date.now() - hiddenAt > 4 * 60 * 1000) {
          prefetchAll();
        }
        hiddenAt = null;
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [router]);

  // Keyboard shortcut: "n" opens quick add (unless typing in a field).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== "n" && event.key !== "N") return;
      if (isTypingTarget(event.target)) return;
      if (event.repeat) return;
      if (document.querySelector('[aria-modal="true"]')) return;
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
      {/* layoutScroll on the fixed bars makes motion measure the highlight
          against the viewport, so page scroll doesn't count as movement. */}
      <motion.aside layoutScroll className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r-[0.5px] border-hairline bg-bg-subtle px-3 pb-4 pt-5 lg:flex">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          aria-label="Semesterly home"
        >
          <BrandMark />
          <span className="font-display text-[16px] text-text">semesterly</span>
        </Link>

        <div className="mt-6">
          <Button
            onClick={() => openQuickAdd()}
            className="w-full justify-between pl-4 pr-2"
            aria-label="New task"
          >
            <span className="flex items-center gap-2">
              <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
              New task
            </span>
            <kbd className="flex h-6 min-w-6 items-center justify-center rounded-full bg-ink-fg/15 px-1.5 font-mono text-[11px] font-medium leading-none text-ink-fg/85">
              N
            </kbd>
          </Button>
        </div>

        <LayoutGroup id="desktop-sidebar-nav">
          <nav aria-label="Primary" className="mt-6 flex flex-col gap-0.5">
            {NAV_ITEMS.map((item) => {
              const active = isActivePath(highlightedPath, item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  {...navHandlers(item.href)}
                  className={clsx(
                    "relative flex h-9 items-center gap-2.5 rounded-[10px] px-3 text-[14px] transition-[color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98]",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                    active
                      ? "font-medium text-text"
                      : "text-text-muted hover:bg-surface-2/70 hover:text-text",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="desktop-nav-active"
                      transition={SPRING_DEFAULT}
                      className="pointer-events-none absolute inset-0 rounded-[10px] bg-surface shadow-card"
                      aria-hidden="true"
                    />
                  )}
                  <Icon
                    className={clsx("relative z-10 h-[17px] w-[17px] shrink-0", active && "text-accent")}
                    strokeWidth={active ? 2.1 : 1.8}
                    aria-hidden="true"
                  />
                  <span className="relative z-10 truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </LayoutGroup>

        <div className="mt-auto border-t-[0.5px] border-hairline pt-4 empty:hidden">
          <ShellWeekLabel />
        </div>
      </motion.aside>

      {/* ---------- Content ---------- */}
      <div className="flex min-h-dvh flex-col lg:pl-60">
        <main
          id="main-content"
          className="mx-auto w-full max-w-5xl flex-1 px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-0 sm:px-6 sm:pt-8 lg:max-w-6xl lg:px-10 lg:pb-16 lg:pt-12"
        >
          <motion.div
            key={pathname}
            initial={{ opacity: 0.65, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* ---------- Mobile floating "+" ---------- */}
      {pathname && FLOATING_ADD_PATHS.includes(pathname) && (
        <motion.button
          type="button"
          data-mobile-chrome
          onClick={() => openQuickAdd()}
          aria-label="New task"
          whileTap={{ scale: 0.88 }}
          transition={SPRING_TACTILE}
          className={clsx(
            "fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full",
            "bg-ink text-ink-fg shadow-float",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg lg:hidden",
          )}
        >
          <Plus className="h-6 w-6" strokeWidth={2.25} aria-hidden="true" />
        </motion.button>
      )}

      {/* ---------- Mobile bottom tab bar ---------- */}
      <motion.nav
        layoutScroll
        data-mobile-chrome
        aria-label="Primary"
        className="material fixed inset-x-0 bottom-0 z-40 border-t-[0.5px] border-hairline pb-safe lg:hidden"
      >
        <LayoutGroup id="mobile-tab-bar">
          <div className="grid h-16 grid-cols-5">
            {MOBILE_NAV_ITEMS.map((item) => {
              const active = isActivePath(highlightedPath, item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  {...navHandlers(item.href)}
                  className={clsx(
                    "group relative flex min-h-[44px] flex-col items-center justify-center gap-1 text-[10px] font-medium leading-none transition-colors duration-150",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                    active ? "text-accent" : "text-text-faint active:text-text",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="mobile-nav-active"
                      transition={SPRING_DEFAULT}
                      className="pointer-events-none absolute top-0 h-[2px] w-7 rounded-full bg-accent"
                      aria-hidden="true"
                    />
                  )}
                  <motion.span
                    animate={{ scale: active ? 1.08 : 1 }}
                    whileTap={{ scale: 0.86 }}
                    transition={SPRING_TACTILE}
                    className="inline-flex"
                  >
                    <Icon
                      className="h-5 w-5"
                      strokeWidth={active ? 2.2 : 1.8}
                      aria-hidden="true"
                    />
                  </motion.span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </LayoutGroup>
      </motion.nav>
    </div>
  );
}

/** Brand mark: an ink tile with a slate-blue cursor bar. */
function BrandMark() {
  return (
    <span
      className="relative flex h-7 w-7 shrink-0 items-end justify-start rounded-[8px] bg-ink p-[6px]"
      aria-hidden="true"
    >
      <span className="h-[3px] w-[9px] rounded-full bg-accent" />
    </span>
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
