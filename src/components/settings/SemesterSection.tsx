"use client";

import { useState } from "react";
import { GraduationCap, Plus } from "lucide-react";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { Button, Field, Select, Sheet, useToast } from "@/components/ui";
import { SettingsSection } from "./SettingsSection";
import {
  SemesterEditor,
  SemesterForm,
  formToSemesterInput,
  guessSemesterForm,
  validateSemesterForm,
  type SemesterFormValue,
} from "./SemesterEditor";

export function SemesterSection() {
  const data = useData();
  const { semester } = useSemester();
  const { toast } = useToast();

  const [newOpen, setNewOpen] = useState(false);
  const [newForm, setNewForm] = useState<SemesterFormValue>(() =>
    guessSemesterForm(new Date()),
  );
  const [creating, setCreating] = useState(false);

  const newErrors = validateSemesterForm(newForm);
  const newHasErrors = Object.keys(newErrors).length > 0;

  const settingsActive = data.settings.activeSemesterId;
  const activeId =
    settingsActive && data.semesters.some((s) => s.id === settingsActive)
      ? settingsActive
      : semester?.id ?? "";

  function openNewSemester() {
    setNewForm(guessSemesterForm(new Date()));
    setNewOpen(true);
  }

  function handleActiveChange(nextId: string) {
    data.updateSettings({ activeSemesterId: nextId }).catch((error: unknown) => {
      toast({
        title: "Could not switch semester",
        description:
          error instanceof Error && error.message
            ? error.message
            : "Please try again.",
      });
    });
  }

  async function handleCreate() {
    if (newHasErrors) return;
    setCreating(true);
    try {
      const created = await data.addSemester(formToSemesterInput(newForm));
      await data.updateSettings({ activeSemesterId: created.id });
      toast({ title: "Semester created", description: created.name });
      setNewOpen(false);
    } catch (error) {
      toast({
        title: "Could not create semester",
        description:
          error instanceof Error && error.message
            ? error.message
            : "Please try again.",
      });
    } finally {
      setCreating(false);
    }
  }

  return (
    <SettingsSection
      id="semester"
      title="Semester"
      description="Teaching weeks, recess, reading week and exams."
      icon={GraduationCap}
    >
      {data.semesters.length === 0 ? (
        <div className="flex flex-col items-start gap-3 px-4 py-4 sm:px-5">
          <div className="min-w-0">
            <h3 className="font-display text-[15px] text-text">No semester yet</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
              Use the setup steps above, or create one manually.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={openNewSemester}
          >
            New semester
          </Button>
        </div>
      ) : (
        <>
          {data.semesters.length > 1 && (
            <div className="px-4 py-4 sm:px-5">
              <Field
                label="Active semester"
                htmlFor="active-semester"
                hint="Shown across Today, Tasks, Calendar and Automations."
              >
                <Select
                  id="active-semester"
                  value={activeId}
                  onChange={(e) => handleActiveChange(e.target.value)}
                >
                  {data.semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          )}

          {semester && (
            <div className="flex flex-col gap-4 px-4 py-4 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-display truncate text-[15px] text-text">
                    {semester.name}
                  </h3>
                  <p className="mt-1 text-xs text-text-muted">
                    {semester.school} ·{" "}
                    <span className="num">{semester.teachingWeeks}</span>{" "}
                    teaching weeks
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                  onClick={openNewSemester}
                >
                  New semester
                </Button>
              </div>
              <SemesterEditor key={semester.id} semester={semester} />
            </div>
          )}
        </>
      )}

      <Sheet
        open={newOpen}
        onClose={() => {
          if (!creating) setNewOpen(false);
        }}
        title="New semester"
        description="Set up the academic calendar for a new semester."
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setNewOpen(false)}
              disabled={creating}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={creating}
              disabled={newHasErrors}
              onClick={handleCreate}
            >
              Create semester
            </Button>
          </div>
        }
      >
        <div className="pb-2">
          <SemesterForm
            value={newForm}
            onChange={setNewForm}
            errors={newErrors}
            idPrefix="semester-new"
          />
        </div>
      </Sheet>
    </SettingsSection>
  );
}

export default SemesterSection;
