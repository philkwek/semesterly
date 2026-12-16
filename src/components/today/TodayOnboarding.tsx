import Link from "next/link";
import { ArrowRight, CalendarDays, Cloud, Repeat, Sparkles, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui";

interface Feature {
  icon: LucideIcon;
  title: string;
  description: string;
}

const FEATURES: Feature[] = [
  {
    icon: CalendarDays,
    title: "NUSMods timetable import",
    description: "Paste your NUSMods share link to pull in classes, venues and weekly lessons.",
  },
  {
    icon: Cloud,
    title: "Canvas sync",
    description: "Import assignments and deadlines from your Canvas modules.",
  },
  {
    icon: Repeat,
    title: "Weekly automations",
    description: "Auto-create lecture, tutorial and problem set reminders for each teaching week.",
  },
];

export function TodayOnboarding() {
  return (
    <Card className="mx-auto max-w-2xl p-6 sm:p-8">
      <div className="flex flex-col items-center text-center">
        <span
          className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 ring-1 ring-hairline text-text-muted"
          aria-hidden="true"
        >
          <Sparkles className="h-5 w-5" strokeWidth={1.9} />
        </span>
        <h2 className="mt-4 font-display text-[17px] text-text">
          Set up your semester
        </h2>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-text-muted">
          Tell Semesterly which semester you’re in and it will combine your timetable,
          deadlines and weekly work in one place.
        </p>
      </div>

      <ul className="surface-card mt-6 divide-hairline overflow-hidden">
        {FEATURES.map((feature) => {
          const Icon = feature.icon;
          return (
            <li key={feature.title} className="flex items-start gap-3 px-4 py-3">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-surface-2 ring-1 ring-hairline text-text-muted"
                aria-hidden="true"
              >
                <Icon className="h-4 w-4" strokeWidth={1.9} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-text">{feature.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
                  {feature.description}
                </p>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-6 flex justify-center">
        <Link
          href="/settings?setup=1"
          className="pressable inline-flex h-11 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[15px] font-medium text-ink-fg transition-colors hover:bg-ink/88 active:bg-ink/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
        >
          Set up your semester
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </Card>
  );
}

export default TodayOnboarding;
