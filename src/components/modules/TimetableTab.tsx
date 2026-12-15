"use client";

import { useState } from "react";
import clsx from "clsx";
import {
  CalendarClock,
  CalendarDays,
  Check,
  Clock,
  Ellipsis,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  Menu,
  useToast,
} from "@/components/ui";
import type { MenuItem } from "@/components/ui";
import type { NewRule } from "@/data/contract";
import { useData } from "@/data/provider";
import { templateById } from "@/lib/recurrence";
import type {
  AutomationRule,
  ClassSlot,
  Module,
  Semester,
} from "@/lib/types";
import { useApplyRule } from "@/components/automations/useApplyRule";
import {
  WEEKDAY_SHORT,
  formatWeeks,
  normalizeSortedWeeks,
} from "@/components/automations/format";
import { SlotEditor } from "./SlotEditor";

interface SlotSuggestion {
  templateId: string;
  label: string;
}

function suggestionForSlot(slot: ClassSlot): SlotSuggestion | null {
  switch (slot.lessonType) {
    case "Lecture":
      return {
        templateId: "lecture-recording",
        label: "Remind me to watch the recording each week",
      };
    case "Tutorial":
      return {
        templateId: "tutorial-prep",
        label: "Remind me to prepare tutorial each week",
      };
    case "Laboratory":
      return {
        templateId: "weekly-lab",
        label: "Remind me to prepare for lab each week",
      };
    case "Recitation":
    case "Sectional Teaching":
    case "Seminar-Style Module Class":
      return {
        templateId: "tutorial-prep",
        label: "Remind me to prepare each week",
      };
    default:
      return null;
  }
}

export interface TimetableTabProps {
  module: Module;
  semester: Semester;
  slots: ClassSlot[];
  rules: AutomationRule[];
  onViewAutomations?: () => void;
}

/**
 * A module's weekly classes, with add/edit/delete and a one-tap automation
 * suggestion under each class (e.g. "Remind me to watch the recording each week").
 */
export function TimetableTab({
  module,
  semester,
  slots,
  rules,
  onViewAutomations,
}: TimetableTabProps) {
  const { addRule, deleteSlot } = useData();
  const applyRule = useApplyRule();
  const { toast } = useToast();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<ClassSlot | null>(null);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);

  const openAdd = () => {
    setEditingSlot(null);
    setEditorOpen(true);
  };

  const openEdit = (slot: ClassSlot) => {
    setEditingSlot(slot);
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingSlot(null);
  };

  const handleDeleteSlot = async (slot: ClassSlot) => {
    try {
      await deleteSlot(slot.id);
      toast({
        title: "Class removed",
        description: `${slot.lessonType} · ${WEEKDAY_SHORT[slot.day]} ${slot.start}–${slot.end}`,
      });
    } catch {
      toast({ title: "Could not remove class", description: "Please try again." });
    }
  };

  const handleCreateFromSlot = async (
    slot: ClassSlot,
    label: string,
    built: Partial<AutomationRule>,
  ) => {
    setBusySlotId(slot.id);
    try {
      const input: NewRule = {
        semesterId: semester.id,
        moduleId: module.id,
        enabled: true,
        titleTemplate: built.titleTemplate ?? "{code} Task {week}",
        kind: built.kind ?? "todo",
        priority: built.priority ?? 3,
        notes: built.notes ?? "",
        weeks: built.weeks
          ? normalizeSortedWeeks(built.weeks)
          : normalizeSortedWeeks(slot.weeks),
        days: built.days ?? [slot.day],
        dueTime: built.dueTime ?? "23:59",
        classSlotId: built.classSlotId ?? slot.id,
        excludedKeys: built.excludedKeys ?? [],
      };
      const created = await addRule(input);
      const result = await applyRule(created);
      if (result.created + result.updated + result.deleted === 0) {
        toast({ title: "Automation added", description: label });
      }
    } catch {
      toast({ title: "Could not add automation", description: "Please try again." });
    } finally {
      setBusySlotId(null);
    }
  };

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[13px] text-text-muted">
          {slots.length === 0
            ? "No classes yet"
            : `${slots.length} weekly class${slots.length === 1 ? "" : "es"}`}
        </p>
        {slots.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            onClick={openAdd}
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          >
            Add class
          </Button>
        )}
      </div>

      {slots.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No classes yet"
          description="Add your weekly lectures and tutorials to keep your timetable here — we’ll suggest a one-tap reminder for each one."
          action={
            <Button onClick={openAdd} leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}>
              Add class slot
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          {slots.map((slot) => {
            const suggestion = suggestionForSlot(slot);
            const template = suggestion ? templateById(suggestion.templateId) : undefined;
            const built = suggestion && template ? template.build(module, slot) : null;
            const existingRule = built
              ? rules.find(
                  (rule) =>
                    rule.classSlotId === slot.id &&
                    rule.titleTemplate === built.titleTemplate,
                ) ?? null
              : null;
            const busy = busySlotId === slot.id;

            const menuItems: MenuItem[] = [
              {
                label: "Edit",
                icon: Pencil,
                onSelect: () => openEdit(slot),
              },
              {
                label: "Delete",
                icon: Trash2,
                danger: true,
                separatorBefore: true,
                onSelect: () => {
                  void handleDeleteSlot(slot);
                },
              },
            ];

            return (
              <div
                key={slot.id}
                className="rounded-2xl border border-border bg-surface p-3.5 sm:p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-sm font-semibold tracking-tight text-text">
                        {slot.lessonType}
                      </h3>
                      {slot.classNo && <Badge tone="neutral">Class {slot.classNo}</Badge>}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays
                          className="h-3.5 w-3.5 shrink-0 text-text-faint"
                          aria-hidden="true"
                        />
                        {WEEKDAY_SHORT[slot.day]}
                      </span>
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Clock
                          className="h-3.5 w-3.5 shrink-0 text-text-faint"
                          aria-hidden="true"
                        />
                        {slot.start}–{slot.end}
                      </span>
                      {slot.venue && (
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <MapPin
                            className="h-3.5 w-3.5 shrink-0 text-text-faint"
                            aria-hidden="true"
                          />
                          <span className="truncate">{slot.venue}</span>
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-xs text-text-faint">{formatWeeks(slot.weeks)}</p>
                  </div>

                  <Menu
                    trigger={<Ellipsis className="h-4 w-4" aria-hidden="true" />}
                    items={menuItems}
                    align="end"
                    ariaLabel={`Actions for ${slot.lessonType} on ${WEEKDAY_SHORT[slot.day]}`}
                  />
                </div>

                {suggestion && built && (
                  existingRule ? (
                    onViewAutomations ? (
                      <button
                        type="button"
                        onClick={onViewAutomations}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-accent transition-colors hover:text-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Automation added
                      </button>
                    ) : (
                      <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-accent">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Automation added
                      </p>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        void handleCreateFromSlot(slot, suggestion.label, built);
                      }}
                      className={clsx(
                        "mt-3 flex w-full items-center gap-2 rounded-xl border border-dashed border-border bg-surface-2/40 px-3 py-2.5 text-left text-[13px] font-medium leading-snug text-text-muted transition-colors",
                        "hover:border-accent/40 hover:bg-accent-soft hover:text-accent",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                        "disabled:cursor-not-allowed disabled:opacity-60",
                      )}
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        {busy ? "Adding…" : suggestion.label}
                      </span>
                      <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </button>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}

      <SlotEditor
        open={editorOpen}
        onClose={closeEditor}
        moduleId={module.id}
        slot={editingSlot}
      />
    </section>
  );
}

export default TimetableTab;
