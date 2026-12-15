"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import {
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
  { id: "data", label: "Data", icon: Database },
];

function readHash(): string {
  if (typeof window === "undefined") return "account";
  const raw = window.location.hash.replace(/^#/, "");
  return LINKS.some((link) => link.id === raw) ? raw : "account";
}

/** Desktop-only sticky sub-navigation for the settings sections. */
export function SettingsNav() {
  const [active, setActive] = useState<string>(() => readHash());

  useEffect(() => {
    const onHashChange = () => setActive(readHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  return (
    <nav aria-label="Settings sections" className="flex flex-col gap-0.5">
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
              "flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors duration-150",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
              isActive
                ? "bg-accent-soft font-medium text-accent"
                : "text-text-muted hover:bg-surface-2 hover:text-text",
            )}
          >
            <Icon
              className="h-4 w-4 shrink-0"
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
