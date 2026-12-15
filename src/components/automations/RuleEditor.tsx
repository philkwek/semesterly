"use client";

import { useId, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { CalendarDays, Check, Sparkles } from "lucide-react";
import {
  Button,
  Field,
  Input,
  Select,
  Sheet,
  Textarea,
  useToast,
} from "@/components/ui";
import type { NewRule } from "@/data/contract";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { KIND_META, PRIORITY_META } from "@/lib/colors";
import { formatShortDate } from "@/lib/dates";
import {
  RULE_TEMPLATES,
  renderTitle,
  templateById,
  type RuleTemplate,
} from "@/lib/recurrence";
import type {
  AutomationRule,
  ClassSlot,
  HHmm,
  ID,
  Module,
  Priority,
  TaskKind,
  Weekday,
} from "@/lib/types";
import { useApplyRule } from "./useApplyRule";
import { WeekPicker } from "./WeekPicker";
import {
  WEEKDAY_LETTER,
  WEEKDAY_LONG,
  WEEKDAY_ORDER,
  WEEKDAY_SHORT,
  allTeachingWeeks,
  buildOccurrences,
  normalizeSortedDays,
  normalizeSortedWeeks,
} from "./format";

const TASK_KINDS = Object.keys(KIND_META) as TaskKind[];
const PRIORITIES: Priority[] = [1, 2, 3, 4];
const TOKENS = ["{code}", "{week}", "{n}", "{date}"] as const;

export interface RulePrefill {
  moduleId?: ID | null;
  templateId?: string | null;
  titleTemplate?: string;
  kind?: TaskKind;
  priority?: Priority;
  notes?: string;
  weeks?: number[];
  days?: Weekday[];
  dueTime?: HHmm;
  classSlotId?: ID | null;
}

export interface RuleEditorProps {
  open: boolean;
  onClose: () => void;
  /** Existing rule to edit; omit or pass null to create a new one. */
  rule?: AutomationRule | null;
  /** Initial values for a new rule (module prefill, duplicate, template…). */
  prefill?: RulePrefill;
}

/** Prefill for "Duplicate" — copies the schedule and content, not exclusions. */
export function duplicateRulePrefill(rule: AutomationRule): RulePrefill {
  return {
    moduleId: rule.moduleId,
    titleTemplate: rule.titleTemplate,
    kind: rule.kind,
    priority: rule.priority,
    notes: rule.notes,
    weeks: rule.weeks,
    days: rule.days,
    dueTime: rule.dueTime,
    classSlotId: rule.classSlotId ?? null,
  };
}

function detectTemplateId(
  rule: AutomationRule,
  module: Module | null,
  slot: ClassSlot | null,
): string | null {
  for (const template of RULE_TEMPLATES) {
    const built = template.build(module, slot ?? undefined);
    if (built.titleTemplate === rule.titleTemplate && built.kind === rule.kind) {
      return template.id;
    }
  }
  return null;
}

interface InitialState {
  templateId: string | null;
  moduleId: ID | null;
  slotId: ID | null;
  titleTemplate: string;
  kind: TaskKind;
  priority: Priority;
  notes: string;
  dueTime: HHmm;
  days: Weekday[];
  weeks: number[];
}

/**
 * Sheet for creating or editing an automation rule: template → module/class →
 * title & live preview → schedule.
 */
export function RuleEditor({ open, ...rest }: RuleEditorProps) {
  if (!open) return null;
  const key = rest.rule?.id ?? "new";
  return <RuleEditorInner key={key} open={open} {...rest} />;
}

function RuleEditorInner({ open, onClose, rule, prefill }: RuleEditorProps) {
  const { semester, modules, slots, moduleById } = useSemester();
  const { addRule, updateRule } = useData();
  const applyRule = useApplyRule();
  const { toast } = useToast();

  const idPrefix = useId();
  const formId = `${idPrefix}-form`;
  const titleRef = useRef<HTMLInputElement>(null);
  const teachingWeeks = semester?.teachingWeeks ?? 13;

  const [initial] = useState<InitialState>(() => {
    const wantedModuleId = rule ? rule.moduleId : prefill?.moduleId ?? null;
    const moduleValue =
      wantedModuleId && moduleById(wantedModuleId) ? wantedModuleId : null;
    const mod = moduleValue ? moduleById(moduleValue) : null;
    const wantedSlotId = rule ? rule.classSlotId ?? null : prefill?.classSlotId ?? null;
    const slot = wantedSlotId
      ? slots.find(
          (candidate) =>
            candidate.id === wantedSlotId &&
            (moduleValue === null || candidate.moduleId === moduleValue),
        ) ?? null
      : null;

    const tpl = prefill?.templateId ? templateById(prefill.templateId) ?? null : null;
    const built = tpl ? tpl.build(mod, slot ?? undefined) : {};

    let templateId: string | null;
    if (prefill?.templateId !== undefined) templateId = prefill.templateId;
    else if (rule) templateId = detectTemplateId(rule, mod, slot);
    else templateId = null;

    const daysSource = rule?.days ?? prefill?.days ?? built.days ?? [1];
    const weeksSource =
      rule?.weeks ?? prefill?.weeks ?? built.weeks ?? allTeachingWeeks(teachingWeeks);

    return {
      templateId,
      moduleId: moduleValue,
      slotId: slot ? slot.id : null,
      titleTemplate:
        rule?.titleTemplate ?? prefill?.titleTemplate ?? built.titleTemplate ?? "",
      kind: rule?.kind ?? prefill?.kind ?? built.kind ?? "todo",
      priority: rule?.priority ?? prefill?.priority ?? built.priority ?? 3,
      notes: rule?.notes ?? prefill?.notes ?? built.notes ?? "",
      dueTime: rule?.dueTime ?? prefill?.dueTime ?? built.dueTime ?? "23:59",
      days: normalizeSortedDays(daysSource),
      weeks: normalizeSortedWeeks(weeksSource).filter((week) => week <= teachingWeeks),
    };
  });

  const [templateId, setTemplateId] = useState<string | null>(initial.templateId);
  const [moduleId, setModuleId] = useState<ID | null>(initial.moduleId);
  const [slotId, setSlotId] = useState<ID | null>(initial.slotId);
  const [titleTemplate, setTitleTemplate] = useState(initial.titleTemplate);
  const [kind, setKind] = useState<TaskKind>(initial.kind);
  const [priority, setPriority] = useState<Priority>(initial.priority);
  const [notes, setNotes] = useState(initial.notes);
  const [dueTime, setDueTime] = useState<HHmm>(initial.dueTime);
  const [days, setDays] = useState<Weekday[]>(initial.days);
  const [weeks, setWeeks] = useState<number[]>(initial.weeks);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);

  const activeModule = moduleId ? moduleById(moduleId) : null;
  const moduleOptions =
    activeModule && !modules.some((mod) => mod.id === activeModule.id)
      ? [...modules, activeModule]
      : modules;

  const moduleSlots = useMemo(() => {
    if (!moduleId) return [];
    return slots
      .filter((slot) => slot.moduleId === moduleId)
      .slice()
      .sort(
        (a, b) =>
          a.day - b.day || a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
      );
  }, [moduleId, slots]);

  const activeSlot = slotId
    ? moduleSlots.find((slot) => slot.id === slotId) ?? null
    : null;

  const occurrences = useMemo(() => {
    if (!semester) return [];
    return buildOccurrences(semester, weeks, days, rule?.excludedKeys ?? []);
  }, [semester, weeks, days, rule?.excludedKeys]);

  const preview = useMemo(
    () =>
      occurrences.slice(0, 3).map((occurrence, index) => ({
        ...occurrence,
        title: renderTitle(titleTemplate, {
          module: activeModule,
          week: occurrence.week,
          date: occurrence.date,
          n: index + 1,
        }),
      })),
    [occurrences, titleTemplate, activeModule],
  );

  const titleError = titleTemplate.trim() === "";
  const daysError = days.length === 0;
  const weeksError = weeks.length === 0;

  const handleSelectTemplate = (template: RuleTemplate | null) => {
    if (!template) {
      setTemplateId(null);
      return;
    }
    setTemplateId(template.id);
    const built = template.build(activeModule, activeSlot ?? undefined);
    if (built.titleTemplate !== undefined) setTitleTemplate(built.titleTemplate);
    if (built.kind !== undefined) setKind(built.kind);
    if (built.days !== undefined) setDays(normalizeSortedDays(built.days));
    if (built.weeks !== undefined) {
      setWeeks(normalizeSortedWeeks(built.weeks).filter((week) => week <= teachingWeeks));
    }
    if (built.dueTime !== undefined) setDueTime(built.dueTime);
  };

  const handleModuleChange = (nextId: ID | null) => {
    setModuleId(nextId);
    if (slotId) {
      const slot = slots.find((candidate) => candidate.id === slotId);
      if (!slot || slot.moduleId !== nextId) setSlotId(null);
    }
  };

  const handleSlotChange = (nextId: ID | null) => {
    setSlotId(nextId);
    if (!nextId) return;
    const slot = slots.find((candidate) => candidate.id === nextId);
    if (!slot) return;

    const template = templateId ? templateById(templateId) ?? null : null;
    if (template) {
      const built = template.build(activeModule, slot);
      if (built.titleTemplate !== undefined) setTitleTemplate(built.titleTemplate);
      if (built.kind !== undefined) setKind(built.kind);
      if (built.days !== undefined) setDays(normalizeSortedDays(built.days));
      if (built.weeks !== undefined) {
        setWeeks(normalizeSortedWeeks(built.weeks).filter((week) => week <= teachingWeeks));
      }
      if (built.dueTime !== undefined) setDueTime(built.dueTime);
    } else {
      setDays([slot.day]);
      setWeeks(normalizeSortedWeeks(slot.weeks).filter((week) => week <= teachingWeeks));
      setDueTime(slot.start);
    }
  };

  const toggleDay = (day: Weekday) => {
    setDays((prev) =>
      normalizeSortedDays(prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]),
    );
  };

  const insertToken = (token: string) => {
    const input = titleRef.current;
    const focused = input !== null && document.activeElement === input;
    const start = focused && input ? input.selectionStart ?? titleTemplate.length : titleTemplate.length;
    const end = focused && input ? input.selectionEnd ?? titleTemplate.length : titleTemplate.length;
    setTitleTemplate(`${titleTemplate.slice(0, start)}${token}${titleTemplate.slice(end)}`);
    window.requestAnimationFrame(() => {
      const current = titleRef.current;
      if (!current) return;
      const position = start + token.length;
      current.focus();
      current.setSelectionRange(position, position);
    });
  };

  const handleSave = async () => {
    if (saving || !semester) return;
    if (titleError || daysError || weeksError) {
      setShowErrors(true);
      return;
    }

    setSaving(true);
    try {
      const payload: NewRule = {
        semesterId: semester.id,
        moduleId,
        enabled: rule ? rule.enabled : true,
        titleTemplate: titleTemplate.trim().replace(/\s+/g, " "),
        kind,
        priority,
        notes: notes.trim(),
        weeks: normalizeSortedWeeks(weeks).filter((week) => week <= teachingWeeks),
        days: normalizeSortedDays(days),
        dueTime: dueTime || "23:59",
        classSlotId: slotId,
        excludedKeys: rule ? rule.excludedKeys : [],
      };

      if (rule) {
        await updateRule(rule.id, payload);
        const result = await applyRule({ ...rule, ...payload });
        if (result.created + result.updated + result.deleted === 0) {
          toast({ title: "Automation saved" });
        }
      } else {
        const created = await addRule(payload);
        const result = await applyRule(created);
        if (result.created + result.updated + result.deleted === 0) {
          toast({ title: "Automation created" });
        }
      }
      onClose();
    } catch {
      toast({ title: "Could not save automation", description: "Please try again." });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSave();
  };

  const handleFormKeyDown = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      void handleSave();
    }
  };

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <Button variant="secondary" size="md" onClick={onClose} disabled={saving}>
        Cancel
      </Button>
      <Button type="submit" form={formId} size="md" loading={saving}>
        {rule ? "Save changes" : "Create automation"}
      </Button>
    </div>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={rule ? "Edit automation" : "New automation"}
      description="Tasks are generated for every selected teaching week."
      className="sm:max-w-2xl"
      footer={footer}
    >
      <form
        id={formId}
        onSubmit={handleSubmit}
        onKeyDown={handleFormKeyDown}
        className="flex flex-col gap-6 pb-1"
      >
        {/* 1 — Template */}
        <section className="flex flex-col gap-3">
          <StepHeader
            step={1}
            title="Pick a template"
            hint="Start from a common weekly task, or write your own."
          />
          <div
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
            role="group"
            aria-label="Automation templates"
          >
            {RULE_TEMPLATES.map((template) => {
              const active = templateId === template.id;
              const tplKind = template.build(null).kind ?? "todo";
              const Icon = KIND_META[tplKind].icon;
              return (
                <button
                  key={template.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectTemplate(template)}
                  className={clsx(
                    "relative flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                    active
                      ? "border-accent/50 bg-accent-soft"
                      : "border-border bg-surface hover:bg-surface-2",
                  )}
                >
                  <span
                    className={clsx(
                      "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                      active ? "bg-accent text-accent-fg" : "bg-surface-2 text-text-muted",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={clsx(
                        "block text-[13px] font-medium leading-snug",
                        active ? "text-accent" : "text-text",
                      )}
                    >
                      {template.label}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-text-muted">
                      {template.description}
                    </span>
                  </span>
                  {active && (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={templateId === null}
              onClick={() => handleSelectTemplate(null)}
              className={clsx(
                "relative flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                templateId === null
                  ? "border-accent/50 bg-accent-soft"
                  : "border-border bg-surface hover:bg-surface-2",
              )}
            >
              <span
                className={clsx(
                  "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                  templateId === null
                    ? "bg-accent text-accent-fg"
                    : "bg-surface-2 text-text-muted",
                )}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={clsx(
                    "block text-[13px] font-medium leading-snug",
                    templateId === null ? "text-accent" : "text-text",
                  )}
                >
                  Custom
                </span>
                <span className="mt-0.5 block text-xs leading-snug text-text-muted">
                  Start from scratch and write your own title template and schedule.
                </span>
              </span>
              {templateId === null && (
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              )}
            </button>
          </div>
        </section>

        {/* 2 — Module & class */}
        <section className="flex flex-col gap-3">
          <StepHeader
            step={2}
            title="Module & class"
            hint="Pick the module this belongs to, and optionally base the schedule on a class."
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Module" htmlFor={`${idPrefix}-module`} optional>
              <Select
                id={`${idPrefix}-module`}
                value={moduleId ?? ""}
                onChange={(event) => handleModuleChange(event.target.value || null)}
              >
                <option value="">No module</option>
                {moduleOptions.map((mod) => (
                  <option key={mod.id} value={mod.id}>
                    {mod.code} — {mod.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label="Based on class"
              htmlFor={`${idPrefix}-slot`}
              optional
              hint={
                !moduleId
                  ? "Pick a module to see its classes."
                  : moduleSlots.length === 0
                    ? "No classes in this module’s timetable yet."
                    : "Prefills the day, weeks and due time."
              }
            >
              <Select
                id={`${idPrefix}-slot`}
                value={activeSlot ? activeSlot.id : ""}
                onChange={(event) => handleSlotChange(event.target.value || null)}
                disabled={!moduleId || moduleSlots.length === 0}
              >
                <option value="">None</option>
                {moduleSlots.map((slot) => (
                  <option key={slot.id} value={slot.id}>
                    {slot.lessonType}
                    {slot.classNo ? ` (${slot.classNo})` : ""} · {WEEKDAY_SHORT[slot.day]}{" "}
                    {slot.start}–{slot.end}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </section>

        {/* 3 — Title & preview */}
        <section className="flex flex-col gap-3">
          <StepHeader
            step={3}
            title="Title & preview"
            hint="Use tokens to add the module code, week number, task number or date."
          />
          <Field
            label="Title template"
            htmlFor={`${idPrefix}-title`}
            required
            error={showErrors && titleError ? "Add a title for the generated tasks." : undefined}
          >
            <Input
              ref={titleRef}
              id={`${idPrefix}-title`}
              value={titleTemplate}
              onChange={(event) => setTitleTemplate(event.target.value)}
              placeholder="e.g. {code} Lecture {week} recording"
              invalid={showErrors && titleError}
            />
          </Field>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-text-muted">Insert token:</span>
            {TOKENS.map((token) => (
              <button
                key={token}
                type="button"
                onClick={() => insertToken(token)}
                className="inline-flex h-8 items-center rounded-lg border border-border bg-surface-2 px-2.5 font-mono text-[11px] font-medium text-text-muted transition-colors hover:bg-surface hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                {token}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-border bg-surface-2/60 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                Preview
              </span>
              {titleTemplate.trim() !== "" && occurrences.length > 0 && (
                <span className="text-[11px] tabular-nums text-text-faint">
                  {occurrences.length} task{occurrences.length === 1 ? "" : "s"}
                </span>
              )}
            </div>
            {titleTemplate.trim() === "" ? (
              <p className="text-xs leading-relaxed text-text-faint">
                Your generated task titles will appear here.
              </p>
            ) : preview.length === 0 ? (
              <p className="text-xs leading-relaxed text-text-faint">
                Pick at least one day and week to see generated tasks.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {preview.map((item) => (
                  <li
                    key={item.key}
                    className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3"
                  >
                    <span className="min-w-0 break-words text-sm font-medium text-text">
                      {item.title || "Untitled task"}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-text-muted">
                      {WEEKDAY_SHORT[item.day]} {formatShortDate(item.date)} ·{" "}
                      {dueTime || "23:59"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* 4 — Schedule */}
        <section className="flex flex-col gap-4">
          <StepHeader
            step={4}
            title="Schedule"
            hint="Choose which days tasks are due, the time, and the teaching weeks."
          />

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium leading-none text-text">
              Days of week <span className="text-danger" aria-hidden="true">*</span>
            </span>
            <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Days of week">
              {WEEKDAY_ORDER.map((day) => {
                const active = days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={active}
                    aria-label={WEEKDAY_LONG[day]}
                    onClick={() => toggleDay(day)}
                    className={clsx(
                      "h-10 rounded-xl border text-sm font-semibold transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                      active
                        ? "border-accent/40 bg-accent-soft text-accent"
                        : "border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text",
                    )}
                  >
                    {WEEKDAY_LETTER[day]}
                  </button>
                );
              })}
            </div>
            {showErrors && daysError && (
              <p role="alert" className="text-xs text-danger">
                Pick at least one day.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Field label="Due time" htmlFor={`${idPrefix}-time`}>
              <Input
                id={`${idPrefix}-time`}
                type="time"
                value={dueTime}
                onChange={(event) => setDueTime(event.target.value)}
              />
            </Field>
            <Field label="Task type" htmlFor={`${idPrefix}-kind`}>
              <Select
                id={`${idPrefix}-kind`}
                value={kind}
                onChange={(event) => setKind(event.target.value as TaskKind)}
              >
                {TASK_KINDS.map((taskKind) => (
                  <option key={taskKind} value={taskKind}>
                    {KIND_META[taskKind].label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority" htmlFor={`${idPrefix}-priority`} className="col-span-2 sm:col-span-1">
              <Select
                id={`${idPrefix}-priority`}
                value={String(priority)}
                onChange={(event) => setPriority(Number(event.target.value) as Priority)}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_META[p].label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field
            label="Weeks"
            required
            error={showErrors && weeksError ? "Pick at least one teaching week." : undefined}
          >
            <WeekPicker value={weeks} onChange={setWeeks} teachingWeeks={teachingWeeks} />
          </Field>

          <Field label="Notes" htmlFor={`${idPrefix}-notes`} optional>
            <Textarea
              id={`${idPrefix}-notes`}
              rows={3}
              placeholder="Anything to remember for every generated task…"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </section>
      </form>
    </Sheet>
  );
}

function StepHeader({
  step,
  title,
  hint,
}: {
  step: number;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent">
        {step}
      </span>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold tracking-tight text-text">{title}</h3>
        {hint && <p className="mt-0.5 text-xs leading-relaxed text-text-muted">{hint}</p>}
      </div>
    </div>
  );
}

export default RuleEditor;
