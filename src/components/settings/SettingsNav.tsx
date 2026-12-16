"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import {
  BellRing,
  CalendarRange,
  Database,
  GraduationCap,
  Palette,
  RefreshCw,
  UserRound,
  type LucideIcon,
} from "lucide-react";

interface NavLink {
  id: string;
  label: string;
  icon: LucideIcon;
}

const LINKS: NavLink[] = [
  { id: "account", label: "Account", icon: UserRound },
  { id: "semester", label: "Semester", icon: GraduationCap },
  { id: "nusmods", label: "NUSMods", icon: CalendarRange },
  { id: "canvas", label: "Canvas", icon: RefreshCw },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "notifications", label: "Notifications", icon: BellRing },
  { id: "data", label: "Data", icon: Database },
];

function readHash(): string {
  if (typeof window === "undefined") return "account";
  const raw = window.location.hash.replace(/^#/, "");
  return LINKS.some((link) => link.id === raw) ? raw : "account";
}

/** Settings sub-navigation: sidebar on desktop, horizontal pill scroller on mobile. */
export function SettingsNav() {
  const [active, setActive] = useState<string>(() => readHash());

  useEffect(() => {
    const onHashChange = () => setActive(readHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  return (
    <nav
      aria-label="Settings sections"
      className="grid max-w-full grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1 sm:grid-cols-3 lg:flex lg:flex-col lg:gap-0.5 lg:overflow-visible lg:rounded-none lg:bg-transparent lg:p-0"
    >
      {LINKS.map((link) => {
        const Icon = link.icon;
        const isActive = active === link.id;
        return (
          <a
            key={link.id}
            href={`#${link.id}`}
            aria-current={isActive ? "location" : undefined}
            onClick={() => setActive(link.id)}
            className={clsx(
              "pressable inline-flex h-11 w-full min-w-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium transition-[color,background-color,box-shadow] duration-200 ease-[var(--ease-out)] lg:h-9 lg:w-full lg:justify-start lg:gap-2.5 lg:rounded-xl lg:px-3 lg:text-sm",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
              isActive
                ? "bg-surface text-text shadow-card"
                : "text-text-muted hover:bg-surface/60 hover:text-text lg:hover:bg-surface-2",
            )}
          >
            <Icon
              className={clsx(
                "h-4 w-4 shrink-0",
                isActive ? "text-accent" : "text-text-muted",
              )}
              strokeWidth={isActive ? 2.1 : 1.8}
              aria-hidden="true"
            />
            <span className="truncate">{link.label}</span>
          </a>
        );
      })}
    </nav>
  );
}

export default SettingsNav;
