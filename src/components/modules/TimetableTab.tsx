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
  Card,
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
    case "Lab":
      return {
        templateId: "weekly-lab",
        label: "Remind me to prepare for lab each week",
      };
    case "Recitation":
    case "Sectional Teaching":
    case "Seminar":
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
      try {
        const result = await applyRule(created);
        if (result.created + result.updated + result.deleted === 0) {
          toast({ title: "Automation added", description: label });
        }
      } catch {
        // The rule is saved, so asking for another try would add it twice.
        toast({ title: "Automation added", description: "Its tasks could not be saved yet." });
      }
    } catch {
      toast({ title: "Could not add automation", description: "Please try again." });
    } finally {
      setBusySlotId(null);
    }
  };

  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-3 px-1">
        <p className="label-mono">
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
          description="Add your weekly classes to see them here. We'll suggest a reminder for each one."
          action={
            <Button onClick={openAdd} leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}>
              Add class slot
            </Button>
          }
        />
      ) : (
        <Card bare className="divide-hairline overflow-hidden">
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
              <div key={slot.id} className="px-4 py-3 sm:px-5 sm:py-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display text-[15px] text-text">
                        {slot.lessonType}
                      </h3>
                      {slot.classNo && (
                        <Badge tone="neutral">
                          Class <span className="num">{slot.classNo}</span>
                        </Badge>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
                      <span className="num inline-flex items-center gap-1.5">
                        <CalendarDays
                          className="h-3.5 w-3.5 shrink-0 text-text-faint"
                          aria-hidden="true"
                        />
                        {WEEKDAY_SHORT[slot.day]}
                      </span>
                      <span className="num inline-flex items-center gap-1.5">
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

                    <p className="num mt-1 text-xs text-text-faint">{formatWeeks(slot.weeks)}</p>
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
                        className="pressable mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-full text-xs font-medium text-success focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Automation added
                      </button>
                    ) : (
                      <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-success">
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
                        "pressable mt-3 flex min-h-11 w-full items-center gap-2 rounded-[10px] bg-surface-2 px-3 py-2.5 text-left text-[13px] font-medium leading-snug text-text-muted",
                        "hover:bg-border/50 hover:text-text",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                        "disabled:cursor-not-allowed disabled:opacity-60",
                      )}
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-text-faint" aria-hidden="true" />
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
        </Card>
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
