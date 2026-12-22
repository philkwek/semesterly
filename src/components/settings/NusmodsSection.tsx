"use client";

import { useState } from "react";
import { CalendarRange, CloudDownload } from "lucide-react";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { MODULE_COLORS } from "@/lib/colors";
import {
  lessonWeeks,
  matchSlots,
  parseNusmodsShareUrl,
  slotHasRule,
} from "@/lib/nusmods";
import { materializeRule, templateById } from "@/lib/recurrence";
import type { NewSlot } from "@/data/contract";
import type {
  AutomationRule,
  Weekday,
  ClassSlot,
  Module,
  ModuleColor,
  NusmodsImportResponse,
  NusmodsLessonDTO,
  Task,
} from "@/lib/types";
import {
  Badge,
  Button,
  Checkbox,
  Field,
  Input,
  useToast,
} from "@/components/ui";
import { Notice, SettingsSection } from "./SettingsSection";

const WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function weekdayName(day: number): string {
  return WEEKDAY_NAMES[day - 1] ?? "?";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNusmodsImportResponse(value: unknown): value is NusmodsImportResponse {
  if (!isRecord(value)) return false;
  return (
    typeof value.acadYear === "string" &&
    typeof value.semester === "number" &&
    Array.isArray(value.modules) &&
    Array.isArray(value.errors)
  );
}

function errorMessageFrom(raw: unknown, fallback: string): string {
  if (isRecord(raw) && typeof raw.message === "string" && raw.message.trim()) {
    return raw.message;
  }
  return fallback;
}

/** Compresses weeks into runs, e.g. [1,2,3,5] -> "Weeks 1–3, 5". */
export function formatWeeks(weeks: number[]): string {
  if (weeks.length === 0) return "No weeks";
  const sorted = Array.from(new Set(weeks)).sort((a, b) => a - b);
  const runs: string[] = [];
  let start = sorted[0] ?? 0;
  let prev = start;
  for (let i = 1; i < sorted.length; i += 1) {
    const week = sorted[i] ?? 0;
    if (week === prev + 1) {
      prev = week;
      continue;
    }
    runs.push(start === prev ? String(start) : `${start}–${prev}`);
    start = week;
    prev = week;
  }
  runs.push(start === prev ? String(start) : `${start}–${prev}`);
  return `Weeks ${runs.join(", ")}`;
}

export function NusmodsImportPanel() {
  const data = useData();
  const { semester, allModules, tasks } = useSemester();
  const { toast } = useToast();

  const [url, setUrl] = useState("");
  const [fetching, setFetching] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<NusmodsImportResponse | null>(null);
  const [selectedModules, setSelectedModules] = useState<Record<string, boolean>>(
    {},
  );
  const [selectedLessons, setSelectedLessons] = useState<
    Record<string, boolean[]>
  >({});
  const [createAutomations, setCreateAutomations] = useState(true);

  async function handleFetch() {
    const trimmed = url.trim();
    if (!trimmed) {
      setError("Paste your NUSMods timetable share link first.");
      return;
    }
    if (!parseNusmodsShareUrl(trimmed)) {
      setError(
        "That doesn't look like a NUSMods timetable share link. Open NUSMods → Timetable → Share/Sync and copy the link.",
      );
      return;
    }
    const sem = semester;
    if (!sem) return;

    setFetching(true);
    setError(null);
    try {
      const query = sem.acadYear
        ? `acadYear=${encodeURIComponent(sem.acadYear)}&url=${encodeURIComponent(trimmed)}`
        : `url=${encodeURIComponent(trimmed)}`;
      const res = await fetch(`/api/nusmods?${query}`);
      const raw: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(errorMessageFrom(raw, `Import failed (${res.status}).`));
      }
      if (!isNusmodsImportResponse(raw)) {
        throw new Error("NUSMods import returned an unexpected response.");
      }

      setResponse(raw);
      const modSel: Record<string, boolean> = {};
      const lesSel: Record<string, boolean[]> = {};
      for (const mod of raw.modules) {
        modSel[mod.code] = true;
        lesSel[mod.code] = mod.lessons.map(() => true);
      }
      setSelectedModules(modSel);
      setSelectedLessons(lesSel);
      if (raw.modules.length === 0 && raw.errors.length === 0) {
        setError("No modules were found in that share link.");
      }
    } catch (err) {
      setResponse(null);
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not import from NUSMods. Please try again.",
      );
    } finally {
      setFetching(false);
    }
  }

  function toggleModule(code: string, checked: boolean) {
    setSelectedModules((prev) => ({ ...prev, [code]: checked }));
    setSelectedLessons((prev) => ({
      ...prev,
      [code]: (prev[code] ?? []).map(() => checked),
    }));
  }

  function toggleLesson(code: string, index: number, checked: boolean) {
    setSelectedLessons((prev) => ({
      ...prev,
      [code]: (prev[code] ?? []).map((value, i) =>
        i === index ? checked : value,
      ),
    }));
    if (checked) {
      setSelectedModules((prev) => ({ ...prev, [code]: true }));
    }
  }

  async function handleConfirm() {
    const sem = semester;
    const resp = response;
    if (!sem || !resp) return;

    const chosen = resp.modules.filter((m) => selectedModules[m.code]);
    if (chosen.length === 0) return;

    setConfirming(true);
    try {
      const now = new Date();
      const moduleById = new Map<string, Module>(allModules.map((m) => [m.id, m]));
      const existingByCode = new Map<string, Module>();
      for (const mod of allModules) {
        existingByCode.set(mod.code.trim().toUpperCase(), mod);
      }

      const usedColors = new Set<ModuleColor>(allModules.map((m) => m.color));
      let colorCursor = 0;
      const nextColor = (): ModuleColor => {
        for (let i = 0; i < MODULE_COLORS.length; i += 1) {
          const index = (colorCursor + i) % MODULE_COLORS.length;
          const candidate = MODULE_COLORS[index];
          if (candidate && !usedColors.has(candidate)) {
            usedColors.add(candidate);
            colorCursor = (index + 1) % MODULE_COLORS.length;
            return candidate;
          }
        }
        const fallback =
          MODULE_COLORS[colorCursor % MODULE_COLORS.length] ?? "slate";
        colorCursor = (colorCursor + 1) % MODULE_COLORS.length;
        return fallback;
      };

      let modulesCreated = 0;
      let slotsCreated = 0;
      let slotsUpdated = 0;
      let slotsRemoved = 0;
      const pendingRules: Array<{
        module: Module;
        slot: ClassSlot;
        templateId: string;
      }> = [];

      for (const dto of chosen) {
        const code = dto.code.trim().toUpperCase();
        if (!code) continue;

        let localModule = existingByCode.get(code);
        if (!localModule) {
          localModule = await data.addModule({
            semesterId: sem.id,
            code,
            name: dto.title || code,
            color: nextColor(),
            credits: dto.credits ?? undefined,
            archived: false,
          });
          modulesCreated += 1;
          existingByCode.set(code, localModule);
          moduleById.set(localModule.id, localModule);
        }

        const lessonFlags = selectedLessons[dto.code] ?? [];
        const lessons: NusmodsLessonDTO[] = dto.lessons.filter(
          (_, index) => lessonFlags[index] !== false,
        );
        if (lessons.length === 0) continue;

        const previousSlots = data.slots.filter(
          (slot) =>
            slot.semesterId === sem.id &&
            slot.moduleId === localModule.id &&
            slot.source === "nusmods",
        );
        const { matched, added, removed } = matchSlots(
          previousSlots,
          lessons.map((lesson) => ({ ...lesson, weeks: lessonWeeks(lesson, sem) })),
        );

        const removedIds = new Set(removed.map((slot) => slot.id));
        const isStale = (rule: AutomationRule) =>
          rule.classSlotId != null && removedIds.has(rule.classSlotId);
        for (const rule of data.rules.filter(isStale)) {
          await data.deleteRule(rule.id, { deleteFutureTasks: true });
        }
        await Promise.all(removed.map((slot) => data.deleteSlot(slot.id)));
        slotsRemoved += removed.length;

        const keptSlots: ClassSlot[] = [];
        for (const { slot, lesson } of matched) {
          const { end, venue, weeks } = lesson;
          if (slot.end !== end || slot.venue !== venue || String(slot.weeks) !== String(weeks)) {
            await data.updateSlot(slot.id, { end, venue, weeks });
            slotsUpdated += 1;
          }
          keptSlots.push({ ...slot, end, venue, weeks });
        }

        const slotInputs: NewSlot[] = added.map((lesson) => ({
          semesterId: sem.id,
          moduleId: localModule.id,
          lessonType: lesson.lessonType,
          classNo: lesson.classNo,
          day: lesson.day,
          start: lesson.start,
          end: lesson.end,
          venue: lesson.venue,
          weeks: lesson.weeks,
          source: "nusmods",
        }));
        const createdSlots = await data.bulkAddSlots(slotInputs);
        slotsCreated += createdSlots.length;

        if (createAutomations) {
          const rules = data.rules.filter((rule) => !isStale(rule));
          for (const slot of [...keptSlots, ...createdSlots]) {
            const templateId =
              slot.lessonType === "Lecture"
                ? "lecture-recording"
                : slot.lessonType === "Tutorial"
                  ? "tutorial-prep"
                  : null;
            if (!templateId) continue;
            const built = templateById(templateId)?.build(localModule, slot);
            if (!built?.kind || slotHasRule(rules, slot, built.kind, built.days?.[0] ?? slot.day)) {
              continue;
            }
            pendingRules.push({ module: localModule, slot, templateId });
          }
        }
      }

      // A module with several lectures a week gets ONE "watch recording" rule
      // covering all lecture days (titles carry the day), not one rule per slot.
      const extraDays = new Map<string, Weekday[]>();
      const extraWeeks = new Map<string, number[]>();
      const mergedPending = pendingRules.filter((pending) => {
        if (pending.templateId !== "lecture-recording") return true;
        const key = pending.module.id;
        const template = templateById(pending.templateId);
        const built = template?.build(pending.module, pending.slot);
        const days = built?.days ?? [pending.slot.day];
        const weeks = built?.weeks ?? pending.slot.weeks;
        const first = !extraDays.has(key);
        extraDays.set(key, [...(extraDays.get(key) ?? []), ...days]);
        extraWeeks.set(key, [...(extraWeeks.get(key) ?? []), ...weeks]);
        return first;
      });

      const createdRules: AutomationRule[] = [];
      for (const pending of mergedPending) {
        const template = templateById(pending.templateId);
        if (!template) continue;
        const built = template.build(pending.module, pending.slot);
        if (pending.templateId === "lecture-recording") {
          const days = [...new Set(extraDays.get(pending.module.id) ?? [])].sort((a, b) => a - b);
          const weeks = [...new Set(extraWeeks.get(pending.module.id) ?? [])].sort((a, b) => a - b);
          built.days = days;
          built.weeks = weeks;
          if (days.length > 1) {
            built.titleTemplate = "{code} Lecture {week} ({day}) recording";
            built.classSlotId = null;
          }
        }
        const rule = await data.addRule({
          semesterId: sem.id,
          moduleId: built.moduleId ?? pending.module.id,
          enabled: built.enabled ?? true,
          titleTemplate: built.titleTemplate ?? "",
          kind: built.kind ?? "todo",
          priority: built.priority ?? 3,
          notes: built.notes ?? "",
          weeks: built.weeks ?? pending.slot.weeks,
          days: built.days ?? [pending.slot.day],
          dueTime: built.dueTime ?? "23:59",
          // null for a rule covering several lecture days.
          classSlotId: built.classSlotId,
          excludedKeys: built.excludedKeys ?? [],
        });
        createdRules.push(rule);
      }

      const upserts: Task[] = [];
      for (const rule of createdRules) {
        const mod = rule.moduleId ? moduleById.get(rule.moduleId) ?? null : null;
        const result = materializeRule(rule, sem, mod, [...tasks, ...upserts], now);
        upserts.push(...result.toUpsert);
        if (result.toDelete.length > 0) {
          await data.bulkDeleteTasks(result.toDelete);
        }
      }
      if (upserts.length > 0) {
        await data.bulkUpsertTasks(upserts);
      }

      const parts = [
        `${modulesCreated} new module${modulesCreated === 1 ? "" : "s"}`,
        `${slotsCreated} class slot${slotsCreated === 1 ? "" : "s"}`,
      ];
      if (slotsUpdated > 0) parts.push(`${slotsUpdated} updated`);
      if (slotsRemoved > 0) parts.push(`${slotsRemoved} removed`);
      if (createdRules.length > 0) {
        parts.push(
          `${createdRules.length} automation${createdRules.length === 1 ? "" : "s"}`,
        );
      }
      if (upserts.length > 0) {
        parts.push(`${upserts.length} task${upserts.length === 1 ? "" : "s"}`);
      }
      toast({
        title: "NUSMods import complete",
        description: parts.join(" · "),
      });

      setResponse(null);
      setUrl("");
      setSelectedModules({});
      setSelectedLessons({});
    } catch (err) {
      toast({
        title: "NUSMods import failed",
        description:
          err instanceof Error && err.message
            ? err.message
            : "Something went wrong while importing.",
      });
    } finally {
      setConfirming(false);
    }
  }

  if (!semester) {
    return (
      <Notice tone="info">
        Create a semester first, then paste your NUSMods share link here.
      </Notice>
    );
  }

  const chosenCount = response
    ? response.modules.filter((m) => selectedModules[m.code]).length
    : 0;

  return (
    <div className="flex flex-col gap-4">
      <Field
        label="NUSMods share link"
        htmlFor="nusmods-url"
        hint="In NUSMods open your timetable, click Share/Sync and copy the share link."
        error={error ?? undefined}
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="nusmods-url"
            type="url"
            inputMode="url"
            value={url}
            placeholder="https://nusmods.com/timetable/sem-2/share?..."
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleFetch();
              }
            }}
            invalid={Boolean(error)}
            className="min-w-0 font-mono sm:flex-1"
          />
          <Button
            variant="primary"
            loading={fetching}
            leftIcon={<CloudDownload className="h-4 w-4" aria-hidden="true" />}
            onClick={handleFetch}
          >
            Import
          </Button>
        </div>
      </Field>

      {response && (
        <div className="flex flex-col gap-4 rounded-xl bg-surface-2 ring-1 ring-hairline p-3.5 ring-1 ring-hairline sm:p-4">
          {response.errors.length > 0 && (
            <Notice tone="warning">
              <p className="font-medium">Some modules could not be imported:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {response.errors.map((message, index) => (
                  <li key={`${index}-${message}`}>{message}</li>
                ))}
              </ul>
            </Notice>
          )}

          {response.modules.length === 0 ? (
            <p className="text-[13px] text-text-muted">
              No modules were found in that share link.
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="label-mono">
                  Preview · {response.modules.length} module
                  {response.modules.length === 1 ? "" : "s"}
                </p>
                <Badge tone="accent" className="num">
                  {chosenCount} selected
                </Badge>
              </div>

              <ul className="surface-card divide-hairline overflow-hidden">
                {response.modules.map((dto) => {
                  const moduleSelected = selectedModules[dto.code] !== false;
                  const lessonFlags = selectedLessons[dto.code] ?? [];
                  return (
                    <li key={dto.code} className="p-3.5">
                      <div className="flex items-start gap-3">
                        <Checkbox
                          checked={moduleSelected}
                          onChange={(checked) =>
                            toggleModule(dto.code, checked)
                          }
                          ariaLabel={`Include ${dto.code}`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-mono text-sm font-medium text-text">
                              {dto.code}
                            </span>
                            <span className="min-w-0 text-[13px] text-text-muted">
                              {dto.title}
                            </span>
                            {typeof dto.credits === "number" && (
                              <Badge className="num">{dto.credits} MC</Badge>
                            )}
                          </div>

                          {dto.lessons.length === 0 ? (
                            <p className="mt-1.5 text-xs text-text-faint">
                              No matching classes found for the selected class
                              numbers.
                            </p>
                          ) : (
                            <ul className="mt-2 flex flex-col gap-1.5">
                              {dto.lessons.map((lesson, index) => (
                                <li
                                  key={`${lesson.lessonType}-${lesson.classNo}-${lesson.day}-${lesson.start}-${index}`}
                                  className="flex items-center gap-2.5"
                                >
                                  <Checkbox
                                    size="sm"
                                    checked={lessonFlags[index] !== false}
                                    onChange={(checked) =>
                                      toggleLesson(dto.code, index, checked)
                                    }
                                    ariaLabel={`${lesson.lessonType} ${lesson.classNo}`}
                                  />
                                  <span className="min-w-0 text-[13px] leading-5 text-text-muted">
                                    <span className="font-medium text-text">
                                      {lesson.lessonType}{" "}
                                      <span className="num">{lesson.classNo}</span>
                                    </span>
                                    {" · "}
                                    <span className="num">
                                      {weekdayName(lesson.day)} {lesson.start}–{lesson.end}
                                    </span>
                                    {lesson.venue ? ` · ${lesson.venue}` : ""}
                                    {" · "}
                                    <span className="num text-text-faint">
                                      {formatWeeks(lessonWeeks(lesson, semester))}
                                    </span>
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="flex items-center gap-3 rounded-xl bg-surface-2 ring-1 ring-hairline px-3.5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium text-text">
                    Create weekly automations
                  </p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
                    Lecture → “watch recording” reminder · Tutorial → “prepare
                    tutorial” reminder.
                  </p>
                </div>
                <Checkbox
                  checked={createAutomations}
                  onChange={setCreateAutomations}
                  ariaLabel="Create weekly automations"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs leading-relaxed text-text-muted">
                  Existing modules are matched by code; their NUSMods classes
                  are replaced.
                </p>
                <Button
                  variant="primary"
                  loading={confirming}
                  disabled={chosenCount === 0}
                  onClick={handleConfirm}
                >
                  Import {chosenCount} module{chosenCount === 1 ? "" : "s"}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function NusmodsSection() {
  return (
    <SettingsSection
      id="nusmods"
      title="NUSMods timetable"
      description="Import your classes and weekly reminders from a NUSMods share link."
      icon={CalendarRange}
    >
      <div className="px-4 py-4 sm:px-5">
        <NusmodsImportPanel />
      </div>
    </SettingsSection>
  );
}

export default NusmodsSection;
