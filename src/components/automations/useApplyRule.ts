"use client";

import { useCallback, useEffect } from "react";
import { useToast } from "@/components/ui";
import { useData } from "@/data/provider";
import { materializeRule } from "@/lib/recurrence";
import type { AutomationRule } from "@/lib/types";
import {
  findDuplicateRuleTaskIds,
  formatRuleChangeToast,
  summarizeRuleChanges,
  type ApplyRuleResult,
} from "./format";

export type { ApplyRuleResult };

export interface ApplyRuleOptions {
  /** Suppress the toast (used by background runners). */
  silent?: boolean;
}

export type ApplyRule = (
  rule: AutomationRule,
  options?: ApplyRuleOptions,
) => Promise<ApplyRuleResult>;

/**
 * Materialises one automation rule against the current tasks and persists the
 * diff (`bulkUpsertTasks` / `bulkDeleteTasks`), showing a "Created 13 tasks"
 * style toast. Shared by RuleEditor, RuleRow and one-tap slot suggestions, and
 * safe to reuse from a global runner.
 */
export function useApplyRule(): ApplyRule {
  const data = useData();
  const { toast } = useToast();

  const { tasks, bulkDeleteTasks } = data;

  // Safety net: if a background materialisation races with ours, the same
  // rule occurrence could be inserted twice with different ids. Deduplicate by
  // sourceRef so each occurrence appears once.
  useEffect(() => {
    const duplicates = findDuplicateRuleTaskIds(tasks);
    if (duplicates.length > 0) {
      void bulkDeleteTasks(duplicates);
    }
  }, [tasks, bulkDeleteTasks]);

  return useCallback<ApplyRule>(
    async (rule, options) => {
      const semester = data.semesters.find((s) => s.id === rule.semesterId) ?? null;
      if (!semester) return { created: 0, updated: 0, deleted: 0 };

      const mod = rule.moduleId
        ? data.modules.find((m) => m.id === rule.moduleId) ?? null
        : null;
      const existing = data.tasks.filter((task) => task.semesterId === semester.id);
      const { toUpsert, toDelete } = materializeRule(
        rule,
        semester,
        mod,
        existing,
        new Date(),
      );

      if (toUpsert.length > 0) await data.bulkUpsertTasks(toUpsert);
      if (toDelete.length > 0) await data.bulkDeleteTasks(toDelete);

      const result = summarizeRuleChanges(existing, toUpsert, toDelete);
      const message = formatRuleChangeToast(result);
      if (!options?.silent && message) {
        toast({ title: message });
      }
      return result;
    },
    [data, toast],
  );
}

export default useApplyRule;
