"use client";

import { useId, useState } from "react";
import { Trash2 } from "lucide-react";
import {
  Button,
  Field,
  Input,
  Select,
  Sheet,
  useToast,
} from "@/components/ui";
import { WeekPicker } from "@/components/automations/WeekPicker";
import {
  WEEKDAY_LONG,
  WEEKDAY_ORDER,
  WEEKDAY_SHORT,
  allTeachingWeeks,
  normalizeSortedWeeks,
} from "@/components/automations/format";
import type { NewSlot } from "@/data/contract";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import type { ClassSlot, ID, LessonType, Weekday } from "@/lib/types";

const LESSON_TYPES: LessonType[] = [
  "Lecture",
  "Tutorial",
  "Laboratory",
  "Recitation",
  "Sectional Teaching",
  "Seminar-Style Module Class",
  "Workshop",
  "Other",
];

export interface SlotEditorProps {
  open: boolean;
  onClose: () => void;
  /** Module the class slot belongs to. */
  moduleId: ID;
  /** Slot to edit, or null/undefined to add a new one. */
  slot?: ClassSlot | null;
}

/** Sheet for adding or editing one weekly class slot in a module's timetable. */
export function SlotEditor({ open, ...rest }: SlotEditorProps) {
  if (!open) return null;
  return <SlotEditorInner key={rest.slot?.id ?? "new"} open={open} {...rest} />;
}

function SlotEditorInner({ open, onClose, moduleId, slot }: SlotEditorProps) {
  const { semester, moduleById } = useSemester();
  const { addSlot, updateSlot, deleteSlot } = useData();
  const { toast } = useToast();

  const idPrefix = useId();
  const formId = `${idPrefix}-form`;
  const teachingWeeks = semester?.teachingWeeks ?? 13;
  const mod = moduleById(moduleId);

  const [lessonType, setLessonType] = useState<LessonType>(slot?.lessonType ?? "Lecture");
  const [classNo, setClassNo] = useState(slot?.classNo ?? "");
  const [day, setDay] = useState<Weekday>(slot?.day ?? 1);
  const [start, setStart] = useState(slot?.start ?? "10:00");
  const [end, setEnd] = useState(slot?.end ?? "12:00");
  const [venue, setVenue] = useState(slot?.venue ?? "");
  const [weeks, setWeeks] = useState<number[]>(() => {
    if (slot) return slot.weeks;
    return allTeachingWeeks(teachingWeeks);
  });
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);

  let timeError: string | undefined;
  if (start === "" || end === "") {
    timeError = "Set a start and end time.";
  } else if (end <= start) {
    timeError = "End time must be after start time.";
  }
  const weeksError = weeks.length === 0 ? "Pick at least one teaching week." : undefined;

  const handleSave = async () => {
    if (saving || !semester) return;
    setAttempted(true);
    if (timeError || weeksError) return;

    setSaving(true);
    try {
      const payload: NewSlot = {
        semesterId: semester.id,
        moduleId,
        lessonType,
        classNo: classNo.trim(),
        day,
        start,
        end,
        venue: venue.trim(),
        weeks: normalizeSortedWeeks(weeks).filter((week) => week <= teachingWeeks),
        source: slot?.source ?? "manual",
      };
      if (slot) {
        await updateSlot(slot.id, payload);
      } else {
        await addSlot(payload);
      }
      toast({
        title: slot ? "Class updated" : "Class added",
        description: `${lessonType} · ${WEEKDAY_SHORT[day]} ${start}–${end}`,
      });
      onClose();
    } catch {
      toast({ title: "Could not save class", description: "Please try again." });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!slot || saving) return;
    setSaving(true);
    try {
      await deleteSlot(slot.id);
      toast({
        title: "Class removed",
        description: `${slot.lessonType} · ${WEEKDAY_SHORT[slot.day]} ${slot.start}–${slot.end}`,
      });
      onClose();
    } catch {
      toast({ title: "Could not remove class", description: "Please try again." });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSave();
  };

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
      <div>
        {slot && (
          <Button
            variant="ghost"
            size="md"
            onClick={() => {
              void handleDelete();
            }}
            disabled={saving}
            leftIcon={<Trash2 className="h-4 w-4 text-danger" aria-hidden="true" />}
          >
            <span className="text-danger">Delete</span>
          </Button>
        )}
      </div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        <Button variant="secondary" size="md" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" form={formId} size="md" loading={saving}>
          {slot ? "Save changes" : "Add class"}
        </Button>
      </div>
    </div>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={slot ? "Edit class" : "Add class"}
      description={mod ? `${mod.code} · weekly class` : "Weekly class"}
      className="sm:max-w-xl"
      footer={footer}
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-5 pb-1">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Lesson type" htmlFor={`${idPrefix}-type`}>
            <Select
              id={`${idPrefix}-type`}
              value={lessonType}
              onChange={(event) => setLessonType(event.target.value as LessonType)}
            >
              {LESSON_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Class no." htmlFor={`${idPrefix}-class`} optional>
            <Input
              id={`${idPrefix}-class`}
              value={classNo}
              onChange={(event) => setClassNo(event.target.value)}
              placeholder="e.g. 1"
              autoCapitalize="characters"
              autoCorrect="off"
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <Field label="Day" htmlFor={`${idPrefix}-day`}>
            <Select
              id={`${idPrefix}-day`}
              value={String(day)}
              onChange={(event) => setDay(Number(event.target.value) as Weekday)}
              className="num"
            >
              {WEEKDAY_ORDER.map((weekday) => (
                <option key={weekday} value={weekday}>
                  {WEEKDAY_LONG[weekday]}
                </option>
              ))}
            </Select>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts" htmlFor={`${idPrefix}-start`}>
              <Input
                id={`${idPrefix}-start`}
                type="time"
                value={start}
                onChange={(event) => setStart(event.target.value)}
                invalid={attempted && Boolean(timeError)}
                className="num"
              />
            </Field>
            <Field
              label="Ends"
              htmlFor={`${idPrefix}-end`}
              error={attempted ? timeError : undefined}
            >
              <Input
                id={`${idPrefix}-end`}
                type="time"
                value={end}
                onChange={(event) => setEnd(event.target.value)}
                invalid={attempted && Boolean(timeError)}
                className="num"
              />
            </Field>
          </div>
        </div>

        <Field label="Venue" htmlFor={`${idPrefix}-venue`} optional>
          <Input
            id={`${idPrefix}-venue`}
            value={venue}
            onChange={(event) => setVenue(event.target.value)}
            placeholder="e.g. I3-AUD"
          />
        </Field>

        <Field
          label="Weeks"
          required
          error={attempted ? weeksError : undefined}
        >
          <WeekPicker value={weeks} onChange={setWeeks} teachingWeeks={teachingWeeks} />
        </Field>
      </form>
    </Sheet>
  );
}

export default SlotEditor;
