// Colour + icon metadata shared by every UI surface.
// Class names are written out as full literals so Tailwind can see them statically.

import {
  BookOpen,
  CalendarDays,
  CircleDot,
  FileText,
  FlaskConical,
  GraduationCap,
  ListChecks,
  Users,
  Video,
  type LucideIcon,
} from "lucide-react";
import type { ModuleColor, Priority, TaskKind } from "@/lib/types";

export interface ModuleColorClasses {
  /** Solid background for dots / small indicators. */
  dot: string;
  /** Translucent tinted background for chips, cards and strips. */
  soft: string;
  /** Readable text colour on light and dark surfaces. */
  text: string;
  /** Matching subtle border. */
  border: string;
}

export const MODULE_COLORS: ModuleColor[] = [
  "red",
  "orange",
  "amber",
  "green",
  "teal",
  "blue",
  "indigo",
  "violet",
  "pink",
  "slate",
];

export const MODULE_COLOR_CLASSES: Record<ModuleColor, ModuleColorClasses> = {
  red: {
    dot: "bg-red-500",
    soft: "bg-red-500/10",
    text: "text-red-700 dark:text-red-300",
    border: "border-red-500/30",
  },
  orange: {
    dot: "bg-orange-500",
    soft: "bg-orange-500/10",
    text: "text-orange-700 dark:text-orange-300",
    border: "border-orange-500/30",
  },
  amber: {
    dot: "bg-amber-500",
    soft: "bg-amber-500/10",
    text: "text-amber-700 dark:text-amber-300",
    border: "border-amber-500/30",
  },
  green: {
    dot: "bg-green-500",
    soft: "bg-green-500/10",
    text: "text-green-700 dark:text-green-300",
    border: "border-green-500/30",
  },
  teal: {
    dot: "bg-teal-500",
    soft: "bg-teal-500/10",
    text: "text-teal-700 dark:text-teal-300",
    border: "border-teal-500/30",
  },
  blue: {
    dot: "bg-blue-500",
    soft: "bg-blue-500/10",
    text: "text-blue-700 dark:text-blue-300",
    border: "border-blue-500/30",
  },
  indigo: {
    dot: "bg-indigo-500",
    soft: "bg-indigo-500/10",
    text: "text-indigo-700 dark:text-indigo-300",
    border: "border-indigo-500/30",
  },
  violet: {
    dot: "bg-violet-500",
    soft: "bg-violet-500/10",
    text: "text-violet-700 dark:text-violet-300",
    border: "border-violet-500/30",
  },
  pink: {
    dot: "bg-pink-500",
    soft: "bg-pink-500/10",
    text: "text-pink-700 dark:text-pink-300",
    border: "border-pink-500/30",
  },
  slate: {
    dot: "bg-slate-500",
    soft: "bg-slate-500/10",
    text: "text-slate-700 dark:text-slate-300",
    border: "border-slate-500/30",
  },
};

export function moduleColor(color: ModuleColor): ModuleColorClasses {
  return MODULE_COLOR_CLASSES[color] ?? MODULE_COLOR_CLASSES.slate;
}

export interface KindMeta {
  label: string;
  icon: LucideIcon;
}

export const KIND_META: Record<TaskKind, KindMeta> = {
  assignment: { label: "Assignment", icon: FileText },
  quiz: { label: "Quiz", icon: ListChecks },
  exam: { label: "Exam", icon: GraduationCap },
  lecture: { label: "Lecture", icon: Video },
  tutorial: { label: "Tutorial", icon: Users },
  lab: { label: "Lab", icon: FlaskConical },
  reading: { label: "Reading", icon: BookOpen },
  todo: { label: "To-do", icon: CircleDot },
  event: { label: "Event", icon: CalendarDays },
};

export interface PriorityMeta {
  label: string;
  className: string;
}

export const PRIORITY_META: Record<Priority, PriorityMeta> = {
  1: {
    label: "Urgent",
    className: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/25",
  },
  2: {
    label: "High",
    className: "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/25",
  },
  3: {
    label: "Normal",
    className: "bg-surface-2 text-text-muted border-border",
  },
  4: {
    label: "Low",
    className: "bg-transparent text-text-faint border-border",
  },
};
