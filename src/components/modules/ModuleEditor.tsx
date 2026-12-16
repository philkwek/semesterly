"use client";

import { useId, useState } from "react";
import clsx from "clsx";
import { Check } from "lucide-react";
import {
  Button,
  Field,
  Input,
  NumberInput,
  Sheet,
  useToast,
} from "@/components/ui";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { MODULE_COLORS, MODULE_COLOR_CLASSES } from "@/lib/colors";
import type { Module, ModuleColor } from "@/lib/types";

export interface ModuleEditorProps {
  open: boolean;
  onClose: () => void;
  /** Module to edit, or null/undefined to add a new module. */
  module?: Module | null;
}

/**
 * Sheet for adding or editing a module: code, name, colour, emoji, credits
 * and optional Canvas course id.
 */
export function ModuleEditor({ open, ...rest }: ModuleEditorProps) {
  if (!open) return null;
  return <ModuleEditorInner key={rest.module?.id ?? "new"} open={open} {...rest} />;
}

function ModuleEditorInner({ open, onClose, module }: ModuleEditorProps) {
  const { semester, modules } = useSemester();
  const { addModule, updateModule } = useData();
  const { toast } = useToast();

  const idPrefix = useId();
  const formId = `${idPrefix}-form`;

  const [code, setCode] = useState(module?.code ?? "");
  const [name, setName] = useState(module?.name ?? "");
  const [color, setColor] = useState<ModuleColor>(() => {
    if (module) return module.color;
    const used = new Set(modules.map((mod) => mod.color));
    return (
      MODULE_COLORS.find((candidate) => !used.has(candidate)) ??
      MODULE_COLORS[modules.length % MODULE_COLORS.length]
    );
  });
  const [emoji, setEmoji] = useState(module?.emoji ?? "");
  const [credits, setCredits] = useState(
    module?.credits != null && module.credits > 0 ? String(module.credits) : "",
  );
  const [canvasCourseId, setCanvasCourseId] = useState(
    module?.canvasCourseId != null && module.canvasCourseId > 0
      ? String(module.canvasCourseId)
      : "",
  );
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);

  const codeError = code.trim() === "" ? "Module code is required." : undefined;
  const nameError = name.trim() === "" ? "Module name is required." : undefined;

  const creditsRaw = credits.trim();
  const parsedCredits = creditsRaw === "" ? null : Number(creditsRaw);
  const creditsValue =
    parsedCredits !== null && Number.isFinite(parsedCredits) && parsedCredits >= 0
      ? parsedCredits
      : null;
  const creditsError =
    creditsRaw !== "" && creditsValue === null
      ? "Enter a valid number of credits."
      : undefined;

  const canvasRaw = canvasCourseId.trim();
  const canvasValue = canvasRaw !== "" && /^\d+$/.test(canvasRaw) ? Number(canvasRaw) : null;
  const canvasError =
    canvasRaw !== "" && canvasValue === null
      ? "Use the numeric course ID from Canvas."
      : undefined;

  const handleSave = async () => {
    if (saving || !semester) return;
    setAttempted(true);
    if (codeError || nameError || creditsError || canvasError) return;

    setSaving(true);
    try {
      const cleanCode = code.trim().toUpperCase();
      const cleanName = name.trim();
      if (module) {
        // The data layer ignores `undefined` patches, so 0 clears optional
        // numeric fields (the UI treats 0 as unset).
        await updateModule(module.id, {
          code: cleanCode,
          name: cleanName,
          color,
          emoji: emoji.trim(),
          credits: creditsValue ?? 0,
          canvasCourseId: canvasValue ?? 0,
        });
        toast({ title: `Updated · ${cleanCode}` });
      } else {
        await addModule({
          semesterId: semester.id,
          code: cleanCode,
          name: cleanName,
          color,
          emoji: emoji.trim() || undefined,
          credits: creditsValue ?? undefined,
          canvasCourseId: canvasValue ?? undefined,
          archived: false,
        });
        toast({ title: `Added · ${cleanCode}` });
      }
      onClose();
    } catch {
      toast({ title: "Could not save module", description: "Please try again." });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSave();
  };

  const footer = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button variant="secondary" size="md" onClick={onClose} disabled={saving}>
        Cancel
      </Button>
      <Button type="submit" form={formId} size="md" loading={saving}>
        {module ? "Save changes" : "Add module"}
      </Button>
    </div>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={module ? "Edit module" : "Add module"}
      description={
        module ? "Update how this module appears across Semesterly." : "Add a course to this semester."
      }
      className="sm:max-w-xl"
      footer={footer}
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-5 pb-1">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <Field
            label="Module code"
            htmlFor={`${idPrefix}-code`}
            required
            error={attempted ? codeError : undefined}
          >
            <Input
              id={`${idPrefix}-code`}
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="CS2040S"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              invalid={attempted && Boolean(codeError)}
              className="font-mono"
            />
          </Field>

          <Field
            label="Module name"
            htmlFor={`${idPrefix}-name`}
            required
            error={attempted ? nameError : undefined}
          >
            <Input
              id={`${idPrefix}-name`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Data Structures and Algorithms"
              invalid={attempted && Boolean(nameError)}
            />
          </Field>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-medium leading-none text-text">Colour</span>
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Module colour"
          >
            {MODULE_COLORS.map((swatch) => {
              const classes = MODULE_COLOR_CLASSES[swatch];
              const selected = color === swatch;
              return (
                <button
                  key={swatch}
                  type="button"
                  aria-label={`Colour ${swatch}`}
                  aria-pressed={selected}
                  onClick={() => setColor(swatch)}
                  className={clsx(
                    "pressable relative flex h-9 w-9 items-center justify-center rounded-full border-2 after:absolute after:-inset-1 after:content-['']",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                    selected
                      ? "border-accent bg-accent-soft"
                      : "border-transparent hover:bg-surface-2",
                  )}
                >
                  <span
                    className={clsx(
                      "flex h-5 w-5 items-center justify-center rounded-full text-white",
                      classes.dot,
                    )}
                  >
                    {selected && <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field
            label="Emoji"
            htmlFor={`${idPrefix}-emoji`}
            optional
            hint="Shown next to the code."
          >
            <Input
              id={`${idPrefix}-emoji`}
              value={emoji}
              onChange={(event) => setEmoji(event.target.value)}
              placeholder="e.g. 🧮"
              maxLength={8}
            />
          </Field>

          <Field
            label="Credits"
            htmlFor={`${idPrefix}-credits`}
            optional
            error={attempted ? creditsError : undefined}
          >
            <NumberInput
              id={`${idPrefix}-credits`}
              min={0}
              value={credits.trim() === "" ? null : Number(credits)}
              onChange={(next) => setCredits(next === null ? "" : String(next))}
              placeholder="4"
              invalid={attempted && Boolean(creditsError)}
              allowDecimal
              className="num"
            />
          </Field>
        </div>

        <Field
          label="Canvas course ID"
          htmlFor={`${idPrefix}-canvas`}
          optional
          hint="Links this module to Canvas for assignment sync. Found in the Canvas course URL."
          error={attempted ? canvasError : undefined}
        >
          <Input
            id={`${idPrefix}-canvas`}
            inputMode="numeric"
            value={canvasCourseId}
            onChange={(event) => setCanvasCourseId(event.target.value)}
            placeholder="e.g. 12345"
            invalid={attempted && Boolean(canvasError)}
            className="num"
          />
        </Field>
      </form>
    </Sheet>
  );
}

export default ModuleEditor;
