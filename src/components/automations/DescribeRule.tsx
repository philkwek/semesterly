"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { Button, Card, Input } from "@/components/ui";
import { useAiAvailable } from "@/hooks/useAiAvailable";
import { useSemester } from "@/hooks/useSemester";
import { aiErrorMessage, aiPost } from "@/lib/ai/client";
import { AI_LIMITS } from "@/lib/ai/contract";
import type { RuleAiRequest, RuleAiResponse, RuleClassSlotContext } from "@/lib/ai/contract";
import { toAiSemesterContext } from "@/lib/ai/dateRef";
import { buildRuleDraft } from "@/lib/ai/ruleDraft";
import type { RulePrefill } from "./RuleEditor";

export interface DescribeRuleProps {
  /** Called with the RuleEditor prefill and any warnings from a generated draft. */
  onDraft: (prefill: RulePrefill, warnings: string[]) => void;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

/**
 * "Describe an automation" input: sends a plain-English description to
 * /api/ai/rule and opens the RuleEditor prefilled with the generated draft.
 * Hidden when AI is not enabled or there is no active semester.
 */
export function DescribeRule({ onDraft }: DescribeRuleProps) {
  const ai = useAiAvailable();
  const { semester, modules, slots, moduleById } = useSemester();
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!ai.enabled || !semester) return null;

  const classSlots: RuleClassSlotContext[] = [];
  for (const slot of slots) {
    const mod = moduleById(slot.moduleId);
    if (!mod || mod.archived) continue;
    classSlots.push({
      moduleCode: mod.code,
      lessonType: slot.lessonType,
      day: slot.day,
      start: slot.start,
      end: slot.end,
      weeks: slot.weeks,
    });
  }

  const handleSubmit = async () => {
    const trimmed = text.trim();
    if (loading || trimmed === "") return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);

    try {
      const response = await aiPost<RuleAiRequest, RuleAiResponse>(
        "/api/ai/rule",
        {
          text: trimmed,
          modules: modules
            .filter((mod) => !mod.archived)
            .map((mod) => ({ code: mod.code, name: mod.name })),
          classSlots,
          semester: toAiSemesterContext(semester),
        },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;

      const built = buildRuleDraft(response.result, { modules, slots, semester });
      if ("error" in built) {
        setError(built.error);
        return;
      }

      const { draft, warnings } = built;
      const prefill: RulePrefill = {
        moduleId: draft.moduleId,
        titleTemplate: draft.titleTemplate,
        kind: draft.kind,
        priority: draft.priority,
        notes: draft.notes,
        weeks: draft.weeks,
        days: draft.days,
        dueTime: draft.dueTime,
        classSlotId: draft.classSlotId,
      };
      onDraft(prefill, warnings);
      setText("");
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) return;
      setError(aiErrorMessage(err));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  return (
    <Card className="mb-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void handleSubmit();
            }
          }}
          placeholder="e.g. Prep for CS2040S tutorials the night before"
          maxLength={AI_LIMITS.ruleMaxChars}
          aria-label="Describe an automation"
          className="min-w-0 flex-1"
        />
        <Button
          variant="secondary"
          size="md"
          loading={loading}
          disabled={loading || text.trim() === ""}
          leftIcon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
          onClick={() => {
            void handleSubmit();
          }}
        >
          {loading ? "Thinking…" : "Create with AI"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs leading-relaxed text-danger">
          {error}
        </p>
      )}
    </Card>
  );
}

export default DescribeRule;
