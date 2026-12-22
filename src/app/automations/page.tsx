"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { CalendarDays, Plus, Repeat } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  PageHeader,
  Skeleton,
  useToast,
} from "@/components/ui";
import { DescribeRule } from "@/components/automations/DescribeRule";
import { RuleEditor, duplicateRulePrefill } from "@/components/automations/RuleEditor";
import type { RulePrefill } from "@/components/automations/RuleEditor";
import { RuleRow } from "@/components/automations/RuleRow";
import { useSemester } from "@/hooks/useSemester";
import { moduleColor } from "@/lib/colors";
import type { AutomationRule, Module } from "@/lib/types";

interface RuleGroup {
  key: string;
  module: Module | null;
  rules: AutomationRule[];
}

function AutomationsSkeleton() {
  return (
    <>
      <PageHeader title="Automations" subtitle="Recurring weekly reminders." />
      <Skeleton className="mb-5 h-14 w-full rounded-2xl" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-[84px] w-full rounded-2xl" />
        ))}
      </div>
    </>
  );
}

export default function AutomationsPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { ready, semester, rules, tasks, moduleById } = useSemester();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRule | null>(null);
  const [prefill, setPrefill] = useState<RulePrefill | undefined>(undefined);
  const [draftWarnings, setDraftWarnings] = useState<string[]>([]);

  const groups = useMemo<RuleGroup[]>(() => {
    const map = new Map<string, RuleGroup>();
    for (const rule of rules) {
      const mod = rule.moduleId ? moduleById(rule.moduleId) : null;
      const key = mod ? mod.id : "__none__";
      let group = map.get(key);
      if (!group) {
        group = { key, module: mod, rules: [] };
        map.set(key, group);
      }
      group.rules.push(rule);
    }
    const list = Array.from(map.values());
    list.sort((a, b) => {
      if (!a.module) return 1;
      if (!b.module) return -1;
      return a.module.code.localeCompare(b.module.code);
    });
    return list;
  }, [rules, moduleById]);

  const openNew = () => {
    setEditingRule(null);
    setPrefill(undefined);
    setDraftWarnings([]);
    setEditorOpen(true);
  };

  const openEdit = (rule: AutomationRule) => {
    setEditingRule(rule);
    setPrefill(undefined);
    setDraftWarnings([]);
    setEditorOpen(true);
  };

  const openDuplicate = (rule: AutomationRule) => {
    setEditingRule(null);
    setPrefill(duplicateRulePrefill(rule));
    setDraftWarnings([]);
    setEditorOpen(true);
  };

  const openDraft = (nextPrefill: RulePrefill, warnings: string[]) => {
    setEditingRule(null);
    setPrefill(nextPrefill);
    setDraftWarnings(warnings);
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingRule(null);
    setPrefill(undefined);
    setDraftWarnings([]);
  };

  // Surface the first AI draft warning as a toast once the editor opens.
  useEffect(() => {
    if (!editorOpen || draftWarnings.length === 0) return;
    toast({
      title: "Check the generated automation",
      description: draftWarnings[0],
    });
  }, [editorOpen, draftWarnings, toast]);

  if (!ready) return <AutomationsSkeleton />;

  if (!semester) {
    return (
      <>
        <PageHeader title="Automations" subtitle="No active semester yet" />
        <EmptyState
          icon={CalendarDays}
          title="Set up a semester first"
          description="Automations generate tasks inside a semester. Add or pick one in Settings to get started."
          action={
            <Button
              onClick={() => {
                router.push("/settings");
              }}
            >
              Go to Settings
            </Button>
          }
        />
      </>
    );
  }

  const hasRules = rules.length > 0;
  const enabledCount = rules.filter((rule) => rule.enabled).length;

  return (
    <>
      <PageHeader
        title="Automations"
        subtitle={
          hasRules
            ? `${rules.length} automation${rules.length === 1 ? "" : "s"} · ${enabledCount} active`
            : "Recurring weekly reminders"
        }
        actions={
          hasRules ? (
            <Button
              size="sm"
              onClick={openNew}
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            >
              New automation
            </Button>
          ) : undefined
        }
      />

      <DescribeRule onDraft={openDraft} />

      <Card className="mb-5 flex items-start gap-2.5">
        <Repeat className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
        <p className="text-[13px] leading-relaxed text-text-muted">
          Automations create a task for every teaching week.
        </p>
      </Card>

      {!hasRules ? (
        <EmptyState
          icon={Repeat}
          title="No automations yet"
          description="Pick a template to add weekly lectures, tutorials and readings for every teaching week."
          action={
            <>
              <Button onClick={openNew} leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}>
                New automation
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  router.push("/modules");
                }}
              >
                Browse modules
              </Button>
            </>
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((group) => (
            <section key={group.key}>
              <div className="mb-2 flex min-w-0 items-center gap-2 px-1">
                {group.module ? (
                  <span
                    className={clsx(
                      "h-2 w-2 shrink-0 rounded-full",
                      moduleColor(group.module.color).dot,
                    )}
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    className="h-2 w-2 shrink-0 rounded-full bg-border-strong"
                    aria-hidden="true"
                  />
                )}
                {group.module ? (
                  <Link
                    href={`/modules/${group.module.id}`}
                    prefetch
                    className="pressable flex min-w-0 items-center gap-2 rounded-sm hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                  >
                    <h2 className="label-mono shrink-0">{group.module.code}</h2>
                    <span className="truncate text-xs text-text-muted">
                      {group.module.name}
                    </span>
                  </Link>
                ) : (
                  <h2 className="label-mono">No module</h2>
                )}
                <span className="num ml-auto shrink-0 text-xs text-text-faint">
                  {group.rules.length}
                </span>
              </div>

              <Card bare className="divide-hairline overflow-hidden">
                {group.rules.map((rule) => (
                  <RuleRow
                    key={rule.id}
                    rule={rule}
                    module={group.module}
                    tasks={tasks}
                    onEdit={openEdit}
                    onDuplicate={openDuplicate}
                  />
                ))}
              </Card>
            </section>
          ))}
        </div>
      )}

      <RuleEditor
        open={editorOpen}
        onClose={closeEditor}
        rule={editingRule}
        prefill={prefill}
      />
    </>
  );
}
