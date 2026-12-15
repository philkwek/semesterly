"use client";

import { useState } from "react";
import {
  SCHOOL_PRESETS,
  guessNusSemester,
  semesterEnd,
  teachingWeekStart,
} from "@/lib/academic";
import {
  addDays,
  formatShortDate,
  isoWeekday,
  parseISODate,
  startOfISOWeek,
  toISODate,
} from "@/lib/dates";
import type { NewSemester } from "@/data/contract";
import type { ISODate, School, Semester } from "@/lib/types";
import { useData } from "@/data/provider";
import {
  Button,
  Checkbox,
  Field,
  Input,
  Select,
  useToast,
} from "@/components/ui";
import { Notice } from "./SettingsSection";

const SCHOOL_OPTIONS: School[] = ["NUS", "NTU", "SMU", "Other"];

const SEMESTER_NO_OPTIONS: Array<{ value: 1 | 2 | 3 | 4; label: string }> = [
  { value: 1, label: "Semester 1" },
  { value: 2, label: "Semester 2" },
  { value: 3, label: "Special Term I" },
  { value: 4, label: "Special Term II" },
];

export interface SemesterFormValue {
  name: string;
  school: School;
  startDate: ISODate;
  teachingWeeks: number;
  recessAfterWeek: number;
  hasReadingWeek: boolean;
  examWeeks: number;
  acadYear: string;
  semesterNo: 1 | 2 | 3 | 4;
}

export type SemesterFormField = keyof SemesterFormValue;
export type SemesterFormErrors = Partial<Record<SemesterFormField, string>>;

/** Defaults for a new semester, guessed from the current date. */
export function guessSemesterForm(today: Date): SemesterFormValue {
  const guess = guessNusSemester(today);
  const preset = SCHOOL_PRESETS.NUS;
  return {
    name: guess.name,
    school: "NUS",
    startDate: guess.startDate,
    teachingWeeks: preset.teachingWeeks,
    recessAfterWeek: preset.recessAfterWeek,
    hasReadingWeek: preset.hasReadingWeek,
    examWeeks: preset.examWeeks,
    acadYear: guess.acadYear,
    semesterNo: guess.semesterNo,
  };
}

export function semesterToForm(sem: Semester): SemesterFormValue {
  return {
    name: sem.name,
    school: sem.school,
    startDate: sem.startDate,
    teachingWeeks: sem.teachingWeeks,
    recessAfterWeek: sem.recessAfterWeek,
    hasReadingWeek: sem.hasReadingWeek,
    examWeeks: sem.examWeeks,
    acadYear: sem.acadYear ?? "",
    semesterNo: sem.semesterNo ?? 1,
  };
}

export function formToSemesterInput(form: SemesterFormValue): NewSemester {
  const isNus = form.school === "NUS";
  const acadYear = form.acadYear.trim();
  return {
    name: form.name.trim(),
    school: form.school,
    startDate: form.startDate,
    teachingWeeks: form.teachingWeeks,
    recessAfterWeek: form.recessAfterWeek,
    hasReadingWeek: form.hasReadingWeek,
    examWeeks: form.examWeeks,
    acadYear: isNus && acadYear ? acadYear : undefined,
    semesterNo: isNus ? form.semesterNo : undefined,
  };
}

function formsEqual(a: SemesterFormValue, b: SemesterFormValue): boolean {
  return (
    a.name.trim() === b.name.trim() &&
    a.school === b.school &&
    a.startDate === b.startDate &&
    a.teachingWeeks === b.teachingWeeks &&
    a.recessAfterWeek === b.recessAfterWeek &&
    a.hasReadingWeek === b.hasReadingWeek &&
    a.examWeeks === b.examWeeks &&
    a.acadYear.trim() === b.acadYear.trim() &&
    a.semesterNo === b.semesterNo
  );
}

export function applySchoolPreset(
  form: SemesterFormValue,
  school: School,
): SemesterFormValue {
  const preset = SCHOOL_PRESETS[school];
  return {
    ...form,
    school,
    teachingWeeks: preset.teachingWeeks,
    recessAfterWeek: preset.recessAfterWeek,
    hasReadingWeek: preset.hasReadingWeek,
    examWeeks: preset.examWeeks,
  };
}

function isValidISODate(value: string): boolean {
  if (!value) return false;
  const parsed = parseISODate(value);
  return !Number.isNaN(parsed.getTime()) && toISODate(parsed) === value;
}

/** Returns the Monday of the week containing `startDate`, or null if invalid. */
export function snapToMonday(startDate: ISODate): ISODate | null {
  if (!isValidISODate(startDate)) return null;
  return toISODate(startOfISOWeek(parseISODate(startDate)));
}

export function validateSemesterForm(
  form: SemesterFormValue,
): SemesterFormErrors {
  const errors: SemesterFormErrors = {};

  if (!form.name.trim()) {
    errors.name = "Give this semester a name.";
  }

  if (!form.startDate) {
    errors.startDate = "Pick the Monday your first teaching week starts.";
  } else if (!isValidISODate(form.startDate)) {
    errors.startDate = "Enter a valid date.";
  } else if (isoWeekday(parseISODate(form.startDate)) !== 1) {
    errors.startDate = "Week 1 must start on a Monday.";
  }

  if (
    !Number.isInteger(form.teachingWeeks) ||
    form.teachingWeeks < 1 ||
    form.teachingWeeks > 30
  ) {
    errors.teachingWeeks = "Use 1–30 weeks.";
  }

  if (
    !Number.isInteger(form.recessAfterWeek) ||
    form.recessAfterWeek < 0 ||
    form.recessAfterWeek >= Math.max(1, form.teachingWeeks)
  ) {
    errors.recessAfterWeek = "Pick a week before the last teaching week.";
  }

  if (
    !Number.isInteger(form.examWeeks) ||
    form.examWeeks < 0 ||
    form.examWeeks > 12
  ) {
    errors.examWeeks = "Use 0–12 weeks.";
  }

  if (
    form.school === "NUS" &&
    form.acadYear.trim() !== "" &&
    !/^\d{4}-\d{4}$/.test(form.acadYear.trim())
  ) {
    errors.acadYear = "Use the form 2026-2027.";
  }

  if (![1, 2, 3, 4].includes(form.semesterNo)) {
    errors.semesterNo = "Pick a semester.";
  }

  return errors;
}

function formatDateRange(start: Date, end: Date): string {
  if (
    start.getFullYear() === end.getFullYear() &&
    start.getMonth() === end.getMonth()
  ) {
    return `${start.getDate()}–${formatShortDate(end)}`;
  }
  return `${formatShortDate(start)} – ${formatShortDate(end)}`;
}

/**
 * Human summary of the semester layout, e.g.
 * "Week 1 starts 11 Jan · Recess 22–28 Feb · Reading week 12–18 Apr · Exams 19 Apr – 2 May".
 */
export function semesterPreviewText(form: SemesterFormValue): string {
  if (!isValidISODate(form.startDate)) return "";
  if (!Number.isInteger(form.teachingWeeks) || form.teachingWeeks < 1) return "";

  const start = parseISODate(form.startDate);
  const teachingWeeks = Math.floor(form.teachingWeeks);
  const recessAfterWeek = Math.max(
    0,
    Math.min(Math.floor(form.recessAfterWeek), teachingWeeks),
  );
  const hasRecess = recessAfterWeek > 0 && recessAfterWeek < teachingWeeks;
  const examWeeks = Math.max(0, Math.floor(form.examWeeks));

  const previewSem: Semester = {
    id: "preview",
    name: form.name || "Preview",
    school: form.school,
    startDate: form.startDate,
    teachingWeeks,
    recessAfterWeek,
    hasReadingWeek: form.hasReadingWeek,
    examWeeks,
    createdAt: "",
  };

  const parts: string[] = [`Week 1 starts ${formatShortDate(start)}`];

  if (hasRecess) {
    const recessMonday = addDays(teachingWeekStart(previewSem, recessAfterWeek), 7);
    parts.push(
      `Recess ${formatDateRange(recessMonday, addDays(recessMonday, 6))}`,
    );
  }

  let readingMonday: Date | null = null;
  if (form.hasReadingWeek) {
    readingMonday = addDays(teachingWeekStart(previewSem, teachingWeeks), 7);
    parts.push(
      `Reading week ${formatDateRange(readingMonday, addDays(readingMonday, 6))}`,
    );
  }

  if (examWeeks > 0) {
    const examStart = readingMonday
      ? addDays(readingMonday, 7)
      : addDays(teachingWeekStart(previewSem, teachingWeeks), 7);
    const examEnd = semesterEnd(previewSem);
    parts.push(`Exams ${formatDateRange(examStart, examEnd)}`);
  }

  return parts.join(" · ");
}

export interface SemesterFormProps {
  value: SemesterFormValue;
  onChange: (next: SemesterFormValue) => void;
  errors?: SemesterFormErrors;
  idPrefix: string;
  /** "basic" hides the calendar-shape fields (used by the onboarding wizard). */
  variant?: "full" | "basic";
}

export function SemesterForm({
  value,
  onChange,
  errors = {},
  idPrefix,
  variant = "full",
}: SemesterFormProps) {
  const preview = semesterPreviewText(value);
  const startValid = isValidISODate(value.startDate);
  const isMonday =
    startValid && isoWeekday(parseISODate(value.startDate)) === 1;
  const snapped = !startValid ? null : snapToMonday(value.startDate);

  const teachingWeekCount = Number.isFinite(value.teachingWeeks)
    ? Math.max(1, Math.floor(value.teachingWeeks))
    : 1;
  const recessChoices = new Set<number>([0]);
  for (let week = 1; week < teachingWeekCount; week += 1) recessChoices.add(week);
  if (value.recessAfterWeek >= 0) recessChoices.add(value.recessAfterWeek);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="School" htmlFor={`${idPrefix}-school`}>
          <Select
            id={`${idPrefix}-school`}
            value={value.school}
            onChange={(e) =>
              onChange(applySchoolPreset(value, e.target.value as School))
            }
          >
            {SCHOOL_OPTIONS.map((school) => (
              <option key={school} value={school}>
                {school}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Semester name"
          htmlFor={`${idPrefix}-name`}
          error={errors.name}
        >
          <Input
            id={`${idPrefix}-name`}
            value={value.name}
            placeholder="AY26/27 Sem 2"
            onChange={(e) => onChange({ ...value, name: e.target.value })}
            invalid={Boolean(errors.name)}
          />
        </Field>
      </div>

      <Field
        label="Week 1 starts (Monday)"
        htmlFor={`${idPrefix}-start`}
        error={errors.startDate}
        hint={
          isMonday
            ? "Teaching week 1 begins on this Monday."
            : "Teaching week 1 must begin on a Monday."
        }
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <Input
            id={`${idPrefix}-start`}
            type="date"
            value={value.startDate}
            onChange={(e) =>
              onChange({ ...value, startDate: e.target.value })
            }
            invalid={Boolean(errors.startDate)}
            className="min-w-0 flex-1"
          />
          {snapped && !isMonday && (
            <Button
              variant="secondary"
              size="sm"
              className="h-11 shrink-0 self-start px-3"
              onClick={() => onChange({ ...value, startDate: snapped })}
            >
              Snap to Monday
            </Button>
          )}
        </div>
      </Field>

      {value.school === "NUS" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="NUSMods academic year"
            htmlFor={`${idPrefix}-acad-year`}
            hint="Used for NUSMods timetable import, e.g. 2026-2027."
            error={errors.acadYear}
          >
            <Input
              id={`${idPrefix}-acad-year`}
              value={value.acadYear}
              placeholder="2026-2027"
              inputMode="numeric"
              onChange={(e) =>
                onChange({ ...value, acadYear: e.target.value })
              }
              invalid={Boolean(errors.acadYear)}
            />
          </Field>

          <Field
            label="NUSMods semester"
            htmlFor={`${idPrefix}-semester-no`}
            error={errors.semesterNo}
          >
            <Select
              id={`${idPrefix}-semester-no`}
              value={String(value.semesterNo)}
              onChange={(e) =>
                onChange({
                  ...value,
                  semesterNo: Number(e.target.value) as 1 | 2 | 3 | 4,
                })
              }
            >
              {SEMESTER_NO_OPTIONS.map((option) => (
                <option key={option.value} value={String(option.value)}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}

      {variant === "full" && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              label="Teaching weeks"
              htmlFor={`${idPrefix}-teaching-weeks`}
              error={errors.teachingWeeks}
            >
              <Input
                id={`${idPrefix}-teaching-weeks`}
                type="number"
                min={1}
                max={30}
                inputMode="numeric"
                value={value.teachingWeeks}
                onChange={(e) => {
                  const nextWeeks = e.target.value === "" ? 0 : Number(e.target.value);
                  const safeWeeks = Number.isFinite(nextWeeks) ? nextWeeks : 0;
                  const maxRecess = Math.max(0, safeWeeks - 1);
                  onChange({
                    ...value,
                    teachingWeeks: safeWeeks,
                    recessAfterWeek:
                      value.recessAfterWeek > maxRecess
                        ? maxRecess
                        : value.recessAfterWeek,
                  });
                }}
                invalid={Boolean(errors.teachingWeeks)}
              />
            </Field>

            <Field
              label="Recess after week"
              htmlFor={`${idPrefix}-recess`}
              error={errors.recessAfterWeek}
            >
              <Select
                id={`${idPrefix}-recess`}
                value={String(value.recessAfterWeek)}
                onChange={(e) =>
                  onChange({
                    ...value,
                    recessAfterWeek: Number(e.target.value),
                  })
                }
              >
                {Array.from(recessChoices)
                  .sort((a, b) => a - b)
                  .map((week) => (
                    <option key={week} value={String(week)}>
                      {week === 0 ? "No recess" : `After week ${week}`}
                    </option>
                  ))}
              </Select>
            </Field>

            <Field
              label="Exam weeks"
              htmlFor={`${idPrefix}-exam-weeks`}
              error={errors.examWeeks}
            >
              <Input
                id={`${idPrefix}-exam-weeks`}
                type="number"
                min={0}
                max={12}
                inputMode="numeric"
                value={value.examWeeks}
                onChange={(e) => {
                  const next = e.target.value === "" ? 0 : Number(e.target.value);
                  onChange({
                    ...value,
                    examWeeks: Number.isFinite(next) ? next : 0,
                  });
                }}
                invalid={Boolean(errors.examWeeks)}
              />
            </Field>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-border bg-bg-subtle px-3.5 py-3">
            <Checkbox
              checked={value.hasReadingWeek}
              onChange={(checked) =>
                onChange({ ...value, hasReadingWeek: checked })
              }
              color="indigo"
              ariaLabel="Include reading week"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-text">Reading week</p>
              <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
                Add a study week after the last teaching week, before exams.
              </p>
            </div>
          </div>
        </>
      )}

      {preview ? (
        <div className="rounded-xl border border-border bg-bg-subtle px-3.5 py-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-text-faint">
            Timeline preview
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-text">{preview}</p>
        </div>
      ) : errors.startDate ? (
        <Notice tone="warning">
          Set a valid Monday start date to preview the semester timeline.
        </Notice>
      ) : null}
    </div>
  );
}

export interface SemesterEditorProps {
  semester: Semester;
}

/** Edit an existing active semester. Mount with `key={semester.id}` to reset. */
export function SemesterEditor({ semester }: SemesterEditorProps) {
  const data = useData();
  const { toast } = useToast();
  const [value, setValue] = useState<SemesterFormValue>(() =>
    semesterToForm(semester),
  );
  const [saving, setSaving] = useState(false);

  const errors = validateSemesterForm(value);
  const hasErrors = Object.keys(errors).length > 0;
  const dirty = !formsEqual(value, semesterToForm(semester));

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (hasErrors || !dirty) return;
    setSaving(true);
    try {
      await data.updateSemester(semester.id, formToSemesterInput(value));
      toast({ title: "Semester updated" });
    } catch (error) {
      toast({
        title: "Could not save semester",
        description:
          error instanceof Error && error.message
            ? error.message
            : "Please try again.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <SemesterForm
        value={value}
        onChange={setValue}
        errors={errors}
        idPrefix="semester-edit"
      />
      <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
        <Button
          type="submit"
          variant="primary"
          loading={saving}
          disabled={hasErrors || !dirty}
        >
          Save changes
        </Button>
      </div>
    </form>
  );
}

export default SemesterEditor;
