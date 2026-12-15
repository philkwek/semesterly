"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { CalendarDays, Plus, Repeat } from "lucide-react";
import {
  Button,
  EmptyState,
  PageHeader,
  Skeleton,
} from "@/components/ui";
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
  const { ready, semester, rules, tasks, moduleById } = useSemester();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRule | null>(null);
  const [prefill, setPrefill] = useState<RulePrefill | undefined>(undefined);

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

      <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-border bg-surface px-4 py-3">
        <Repeat className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
        <p className="text-[13px] leading-relaxed text-text-muted">
          Automations create a task for every teaching week, so you never have to add weekly work
          by hand.
        </p>
      </div>

      {!hasRules ? (
        <EmptyState
          icon={Repeat}
          title="No automations yet"
          description="Turn weekly lectures, tutorials and readings into tasks automatically — pick a template and we’ll add them for every teaching week."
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
                    className="flex min-w-0 items-center gap-2 rounded-sm transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                  >
                    <h2 className="shrink-0 text-[13px] font-semibold tracking-tight text-text">
                      {group.module.code}
                    </h2>
                    <span className="truncate text-xs text-text-muted">
                      {group.module.name}
                    </span>
                  </Link>
                ) : (
                  <h2 className="text-[13px] font-semibold tracking-tight text-text">
                    No module
                  </h2>
                )}
                <span className="ml-auto shrink-0 text-xs tabular-nums text-text-faint">
                  {group.rules.length}
                </span>
              </div>

              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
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
              </div>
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
