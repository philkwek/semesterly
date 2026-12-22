"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useData } from "@/data/provider";
import { Button, Card, useToast } from "@/components/ui";
import { SPRING_DEFAULT } from "@/lib/motion";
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
  const [stepDir, setStepDir] = useState<1 | -1>(1);
  const [form, setForm] = useState<SemesterFormValue>(() =>
    guessSemesterForm(new Date()),
  );
  const [createdId, setCreatedId] = useState<ID | null>(null);
  const [saving, setSaving] = useState(false);
  const [finishing, setFinishing] = useState(false);

  const goToStep = (next: StepNumber) => {
    setStepDir(next >= step ? 1 : -1);
    setStep(next);
  };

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
      goToStep(2);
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
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-surface-2 ring-1 ring-hairline text-text-muted"
              aria-hidden="true"
            >
              <Sparkles className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <div className="min-w-0">
              <h2
                id="setup-title"
                className="font-display text-[17px] text-text"
              >
                Set up Semesterly
              </h2>
              <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
                Three quick steps, you can still make changes later in Settings.
              </p>
            </div>
          </div>
          {onDismiss && (
            <Button variant="ghost" size="sm" onClick={onDismiss}>
              Close
            </Button>
          )}
        </div>

        <div className="mt-4 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p className="num text-xs font-medium text-text-muted">
              Step {step} of {STEPS.length}
            </p>
            <ol
              className="flex items-center gap-2.5 sm:gap-3"
              aria-label="Setup steps"
            >
              {STEPS.map((item) => {
                const active = step === item.number;
                return (
                  <li key={item.number} className="shrink-0">
                    <span
                      aria-current={active ? "step" : undefined}
                      className={clsx(
                        "text-xs font-medium transition-colors duration-200 ease-[var(--ease-out)]",
                        active ? "text-text" : "text-text-faint",
                      )}
                    >
                      {item.label}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
          <div
            className="h-1 w-full overflow-hidden rounded-full bg-track"
            aria-hidden="true"
          >
            <motion.div
              className="h-full origin-left rounded-full bg-accent"
              initial={false}
              animate={{ scaleX: step / STEPS.length }}
              transition={SPRING_DEFAULT}
            />
          </div>
        </div>

        <AnimatePresence initial={false} mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: stepDir * 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -stepDir * 14, transition: { duration: 0.12 } }}
            transition={SPRING_DEFAULT}
            className="mt-5"
          >
          {step === 1 && (
            <div className="flex flex-col gap-4">
              <p className="text-[13px] leading-relaxed text-text-muted">
                First, pick your school and the Monday where teaching week 1 starts.
                We’ve guessed your semester for today.
              </p>
              <SemesterForm
                value={form}
                onChange={setForm}
                errors={errors}
                idPrefix="setup-semester"
                variant="basic"
              />
              <div className="flex flex-wrap items-center justify-end gap-2 border-t-[0.5px] border-hairline pt-4">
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
              <div className="flex flex-wrap items-center justify-between gap-2 border-t-[0.5px] border-hairline pt-4">
                <Button
                  variant="ghost"
                  onClick={() => goToStep(1)}
                  disabled={saving}
                >
                  Back
                </Button>
                <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                  <Button variant="secondary" onClick={() => goToStep(3)}>
                    Skip for now
                  </Button>
                  <Button variant="primary" onClick={() => goToStep(3)}>
                    Continue
                  </Button>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-4">
              <p className="text-[13px] leading-relaxed text-text-muted">
                Optional: connect Canvas to pull in assignments and events, then
                pick which ones become tasks. You can skip this and connect any time from
                Settings.
              </p>
              <CanvasPanel />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t-[0.5px] border-hairline pt-4">
                <Button
                  variant="ghost"
                  onClick={() => goToStep(2)}
                  disabled={finishing}
                >
                  Back
                </Button>
                <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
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
          </motion.div>
        </AnimatePresence>
      </Card>
    </section>
  );
}

export default SetupWizard;
