"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import {
  BellRing,
  CalendarRange,
  Database,
  GraduationCap,
  Palette,
  RefreshCw,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import { SPRING_DEFAULT } from "@/lib/motion";
import { useAiAvailable } from "@/hooks/useAiAvailable";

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
  { id: "ai", label: "AI assist", icon: Sparkles },
  { id: "customisation", label: "Customisation", icon: Palette },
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
  const ai = useAiAvailable();
  const [active, setActive] = useState<string>(() => readHash());

  // A picked section stays highlighted until the user scrolls on their own, since
  // the last few sections can't reach the top of the viewport.
  const pinned = useRef(
    typeof window !== "undefined" && window.location.hash !== "",
  );

  useEffect(() => {
    const onHashChange = () => {
      pinned.current = true;
      setActive(readHash());
    };
    const onScroll = () => {
      if (pinned.current) return;
      const sections = LINKS.map((link) =>
        document.getElementById(link.id),
      ).filter((el) => el !== null);
      if (sections.length === 0) return;
      const { scrollHeight } = document.documentElement;
      const atBottom = window.innerHeight + window.scrollY >= scrollHeight - 2;
      const line = window.innerHeight * 0.3;
      const current = atBottom
        ? sections[sections.length - 1]
        : (sections.findLast((el) => el.getBoundingClientRect().top <= line) ??
          sections[0]);
      setActive(current.id);
    };
    const unpin = () => {
      pinned.current = false;
    };
    const userInput = ["wheel", "touchstart", "pointerdown", "keydown"];
    userInput.forEach((type) =>
      window.addEventListener(type, unpin, { passive: true }),
    );
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      userInput.forEach((type) => window.removeEventListener(type, unpin));
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const links = LINKS.filter((link) => link.id !== "ai" || ai.allowed);

  return (
    <LayoutGroup id="settings-nav">
      <nav
        aria-label="Settings sections"
        className="grid max-w-full grid-cols-2 gap-1 rounded-2xl bg-track p-1 sm:grid-cols-3 lg:flex lg:flex-col lg:gap-0.5 lg:overflow-visible lg:rounded-none lg:bg-transparent lg:p-0"
      >
        {links.map((link) => {
          const Icon = link.icon;
          const isActive = active === link.id;
          return (
            <a
              key={link.id}
              href={`#${link.id}`}
              aria-current={isActive ? "location" : undefined}
              onClick={() => {
                pinned.current = true;
                setActive(link.id);
              }}
              className={clsx(
                "pressable relative inline-flex h-11 w-full min-w-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium transition-colors duration-200 ease-[var(--ease-out)] lg:h-9 lg:w-full lg:justify-start lg:gap-2.5 lg:rounded-xl lg:px-3 lg:text-sm",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                isActive
                  ? "text-text"
                  : "text-text-muted hover:bg-surface/60 hover:text-text lg:hover:bg-surface-2",
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="settings-nav-active"
                  transition={SPRING_DEFAULT}
                  className="pointer-events-none absolute inset-0 rounded-full bg-surface shadow-card lg:rounded-xl"
                  aria-hidden="true"
                />
              )}
              <Icon
                className={clsx(
                  "relative z-10 h-4 w-4 shrink-0",
                  isActive ? "text-accent" : "text-text-muted",
                )}
                strokeWidth={isActive ? 2.1 : 1.8}
                aria-hidden="true"
              />
              <span className="relative z-10 truncate">{link.label}</span>
            </a>
          );
        })}
      </nav>
    </LayoutGroup>
  );
}

export default SettingsNav;
