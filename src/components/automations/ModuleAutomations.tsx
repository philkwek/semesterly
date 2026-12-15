"use client";

import { useState } from "react";
import { Plus, Repeat } from "lucide-react";
import { Button, EmptyState } from "@/components/ui";
import type { AutomationRule, Module, Task } from "@/lib/types";
import { RuleEditor, duplicateRulePrefill } from "@/components/automations/RuleEditor";
import type { RulePrefill } from "@/components/automations/RuleEditor";
import { RuleRow } from "@/components/automations/RuleRow";

export interface ModuleAutomationsProps {
  module: Module;
  /** All tasks for the active semester (used for generated/done counts). */
  tasks: Task[];
  /** Rules belonging to this module. */
  rules: AutomationRule[];
}

/** Automations tab on a module page: this module's rules + prefilled editor. */
export function ModuleAutomations({ module, tasks, rules }: ModuleAutomationsProps) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRule | null>(null);
  const [prefill, setPrefill] = useState<RulePrefill | undefined>(undefined);

  const openNew = () => {
    setEditingRule(null);
    setPrefill({ moduleId: module.id });
    setEditorOpen(true);
  };

  const openEdit = (rule: AutomationRule) => {
    setEditingRule(rule);
    setPrefill(undefined);
    setEditorOpen(true);
  };

  const openDuplicate = (rule: AutomationRule) => {
    setEditingRule(null);
    setPrefill(duplicateRulePrefill(rule));
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingRule(null);
    setPrefill(undefined);
  };

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[13px] text-text-muted">
          {rules.length === 0
            ? "No automations yet"
            : `${rules.length} automation${rules.length === 1 ? "" : "s"}`}
        </p>
        {rules.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            onClick={openNew}
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          >
            Add automation
          </Button>
        )}
      </div>

      {rules.length === 0 ? (
        <EmptyState
          icon={Repeat}
          title={`No automations for ${module.code} yet`}
          description="Automate weekly lecture recordings, tutorial prep and problem sets — tasks appear for every teaching week automatically."
          action={
            <Button onClick={openNew} leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}>
              Add automation
            </Button>
          }
        />
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
          {rules.map((rule) => (
            <RuleRow
              key={rule.id}
              rule={rule}
              module={module}
              tasks={tasks}
              onEdit={openEdit}
              onDuplicate={openDuplicate}
            />
          ))}
        </div>
      )}

      <RuleEditor
        open={editorOpen}
        onClose={closeEditor}
        rule={editingRule}
        prefill={prefill}
      />
    </section>
  );
}

export default ModuleAutomations;
