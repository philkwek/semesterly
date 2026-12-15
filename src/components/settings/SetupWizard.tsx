"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Check, Sparkles } from "lucide-react";
import { useData } from "@/data/provider";
import { Button, Card, useToast } from "@/components/ui";
import type { ID } from "@/lib/types";
import {
  SemesterForm,
  formToSemesterInput,
  guessSemesterForm,
  validateSemesterForm,
  type SemesterFormValue,
} from "./SemesterEditor";
import { NusmodsImportPanel } from "./NusmodsSection";
import { CanvasPanel } from "./CanvasSection";

const STEPS = [
  { number: 1, label: "Semester" },
  { number: 2, label: "NUSMods" },
  { number: 3, label: "Canvas" },
] as const;

type StepNumber = 1 | 2 | 3;

export interface SetupWizardProps {
  /** Shown as a Close button when the wizard was opened manually via ?setup=1. */
  onDismiss?: () => void;
}

export function SetupWizard({ onDismiss }: SetupWizardProps) {
  const data = useData();
  const { toast } = useToast();
  const router = useRouter();

  const [step, setStep] = useState<StepNumber>(1);
  const [form, setForm] = useState<SemesterFormValue>(() =>
    guessSemesterForm(new Date()),
  );
  const [createdId, setCreatedId] = useState<ID | null>(null);
  const [saving, setSaving] = useState(false);
  const [finishing, setFinishing] = useState(false);

  const errors = validateSemesterForm(form);
  const hasErrors = Object.keys(errors).length > 0;

  async function handleSemesterNext() {
    if (hasErrors) return;
    setSaving(true);
    try {
      const payload = formToSemesterInput(form);
      if (createdId) {
        await data.updateSemester(createdId, payload);
        await data.updateSettings({ activeSemesterId: createdId });
      } else {
        const created = await data.addSemester(payload);
        setCreatedId(created.id);
        await data.updateSettings({ activeSemesterId: created.id });
      }
      setStep(2);
    } catch (error) {
      toast({
        title: "Could not save semester",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function finish() {
    setFinishing(true);
    try {
      await data.updateSettings({ onboarded: true });
      router.push("/");
    } catch (error) {
      toast({
        title: "Could not finish setup",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
      setFinishing(false);
    }
  }

  return (
    <section aria-labelledby="setup-title" className="scroll-mt-24 lg:scroll-mt-6">
      <Card className="border-accent/30">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent"
              aria-hidden="true"
            >
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="setup-title"
                className="text-[15px] font-semibold tracking-tight text-text"
              >
                Set up Semesterly
              </h2>
              <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
                Three quick steps — you can change everything later in Settings.
              </p>
            </div>
          </div>
          {onDismiss && (
            <Button variant="ghost" size="sm" onClick={onDismiss}>
              Close
            </Button>
          )}
        </div>

        <ol className="mt-4 flex items-center gap-2" aria-label="Setup steps">
          {STEPS.map((item, index) => {
            const active = step === item.number;
            const done = step > item.number;
            return (
              <li
                key={item.number}
                className="flex min-w-0 flex-1 items-center gap-2"
              >
                <span
                  className={clsx(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold",
                    active
                      ? "border-accent bg-accent text-accent-fg"
                      : done
                        ? "border-accent/30 bg-accent-soft text-accent"
                        : "border-border bg-surface-2 text-text-muted",
                  )}
                  aria-hidden="true"
                >
                  {done ? (
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  ) : (
                    item.number
                  )}
                </span>
                <span
                  aria-current={active ? "step" : undefined}
                  className={clsx(
                    "truncate text-xs font-medium",
                    active ? "text-text" : "text-text-muted",
                  )}
                >
                  {item.label}
                </span>
                {index < STEPS.length - 1 && (
                  <span
                    className="hidden h-px flex-1 bg-border sm:block"
                    aria-hidden="true"
                  />
                )}
              </li>
            );
          })}
        </ol>

        <div className="mt-5">
          {step === 1 && (
            <div className="flex flex-col gap-4">
              <p className="text-[13px] leading-relaxed text-text-muted">
                First, pick your school and the Monday teaching week 1 starts.
                We prefilled the likely semester for today.
              </p>
              <SemesterForm
                value={form}
                onChange={setForm}
                errors={errors}
                idPrefix="setup-semester"
                variant="basic"
              />
              <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
                <Button
                  variant="primary"
                  loading={saving}
                  disabled={hasErrors}
                  onClick={handleSemesterNext}
                >
                  Continue
                </Button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-4">
              <p className="text-[13px] leading-relaxed text-text-muted">
                Optional: import your timetable and weekly reminders from a
                NUSMods share link. You can also add modules manually later.
              </p>
              <NusmodsImportPanel />
              <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
                <Button
                  variant="ghost"
                  onClick={() => setStep(1)}
                  disabled={saving}
                >
                  Back
                </Button>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" onClick={() => setStep(3)}>
                    Skip for now
                  </Button>
                  <Button variant="primary" onClick={() => setStep(3)}>
                    Continue
                  </Button>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-4">
              <p className="text-[13px] leading-relaxed text-text-muted">
                Optional: connect Canvas to pull assignments and events into
                your tasks. You can skip this and connect any time from
                Settings.
              </p>
              <CanvasPanel />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                <Button
                  variant="ghost"
                  onClick={() => setStep(2)}
                  disabled={finishing}
                >
                  Back
                </Button>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    onClick={finish}
                    disabled={finishing}
                  >
                    Skip for now
                  </Button>
                  <Button
                    variant="primary"
                    loading={finishing}
                    onClick={finish}
                  >
                    Finish setup
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </Card>
    </section>
  );
}

export default SetupWizard;
