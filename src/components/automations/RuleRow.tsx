"use client";

import { useState } from "react";
import clsx from "clsx";
import { Check, Copy, Ellipsis, Pencil, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  Checkbox,
  Menu,
  Sheet,
  useToast,
} from "@/components/ui";
import type { MenuItem } from "@/components/ui";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import type { AutomationRule, Module, Task } from "@/lib/types";
import { useApplyRule } from "./useApplyRule";
import { Switch } from "./Switch";
import { ruleExampleTitle, ruleTaskStats, scheduleSummary } from "./format";

export interface RuleRowProps {
  rule: AutomationRule;
  /** Module the rule belongs to, or null for "No module" rules. */
  module: Module | null;
  /** Tasks for the rule's semester (used for generated/done counts). */
  tasks: Task[];
  onEdit: (rule: AutomationRule) => void;
  onDuplicate: (rule: AutomationRule) => void;
}

/**
 * One automation row: rendered example title, schedule summary, generated /
 * done counts, enabled switch and a menu (edit / duplicate / delete).
 */
export function RuleRow({ rule, module, tasks, onEdit, onDuplicate }: RuleRowProps) {
  const { semester } = useSemester();
  const { updateRule, deleteRule } = useData();
  const applyRule = useApplyRule();
  const { toast } = useToast();

  const [toggling, setToggling] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteFutureTasks, setDeleteFutureTasks] = useState(true);
  const [deleting, setDeleting] = useState(false);

  const exampleTitle = ruleExampleTitle(semester, rule, module);
  const stats = ruleTaskStats(rule.id, tasks);

  const handleToggle = async (next: boolean) => {
    if (toggling) return;
    setToggling(true);
    try {
      await updateRule(rule.id, { enabled: next });
      if (!next) {
        toast({ title: "Automation paused", description: exampleTitle });
        return;
      }
      const result = await applyRule({ ...rule, enabled: true });
      if (result.created + result.updated + result.deleted === 0) {
        toast({ title: "Automation enabled", description: exampleTitle });
      }
    } catch {
      toast({ title: "Could not update automation", description: "Please try again." });
    } finally {
      setToggling(false);
    }
  };

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await deleteRule(rule.id, { deleteFutureTasks });
      setDeleteOpen(false);
      toast({
        title: "Automation deleted",
        description: deleteFutureTasks ? "Upcoming generated tasks were removed." : exampleTitle,
      });
    } catch {
      toast({ title: "Could not delete automation", description: "Please try again." });
    } finally {
      setDeleting(false);
    }
  };

  const menuItems: MenuItem[] = [
    {
      label: "Edit",
      icon: Pencil,
      onSelect: () => onEdit(rule),
    },
    {
      label: "Duplicate",
      icon: Copy,
      onSelect: () => onDuplicate(rule),
    },
    {
      label: "Delete",
      icon: Trash2,
      danger: true,
      separatorBefore: true,
      onSelect: () => {
        setDeleteFutureTasks(true);
        setDeleteOpen(true);
      },
    },
  ];

  return (
    <>
      <div
        className={clsx(
          "flex items-start gap-2.5 px-4 py-3 sm:gap-3 sm:px-5 sm:py-4",
          !rule.enabled && "bg-surface-2/30",
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {!rule.enabled && <Badge tone="neutral">Paused</Badge>}
            <p
              className={clsx(
                "min-w-0 break-words text-sm font-medium leading-snug",
                rule.enabled ? "text-text" : "text-text-muted",
              )}
            >
              {exampleTitle || "Untitled automation"}
            </p>
          </div>

          <p className="num mt-1 text-xs leading-snug text-text-muted">{scheduleSummary(rule)}</p>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text-faint">
            <span>
              <span className="num">{stats.total}</span> generated
            </span>
            <span className="inline-flex items-center gap-1">
              <Check className="h-3 w-3" aria-hidden="true" />
              <span className="num">{stats.done}</span> done
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <Switch
            checked={rule.enabled}
            onChange={(next) => {
              void handleToggle(next);
            }}
            disabled={toggling}
            ariaLabel={
              rule.enabled
                ? `Pause automation: ${exampleTitle}`
                : `Enable automation: ${exampleTitle}`
            }
          />
          <Menu
            trigger={<Ellipsis className="h-4 w-4" aria-hidden="true" />}
            items={menuItems}
            align="end"
            ariaLabel={`Actions for automation: ${exampleTitle}`}
          />
        </div>
      </div>

      <Sheet
        open={deleteOpen}
        onClose={() => {
          if (!deleting) setDeleteOpen(false);
        }}
        title="Delete automation?"
        description={`“${exampleTitle}” and its weekly schedule will be removed.`}
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              onClick={() => setDeleteOpen(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="md"
              loading={deleting}
              onClick={() => {
                void handleDelete();
              }}
              leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
            >
              Delete automation
            </Button>
          </div>
        }
      >
        <div className="flex items-start gap-3 rounded-[10px] bg-surface-2 p-3">
          <Checkbox
            checked={deleteFutureTasks}
            onChange={setDeleteFutureTasks}
            color="red"
            size="sm"
            ariaLabel="Also delete upcoming tasks created by this automation"
            className="mt-0.5"
          />
          <button
            type="button"
            onClick={() => setDeleteFutureTasks((value) => !value)}
            className="pressable min-w-0 flex-1 rounded-[6px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <span className="block text-[13px] font-medium leading-snug text-text">
              Also delete upcoming tasks created by this automation?
            </span>
            <span className="mt-0.5 block text-xs leading-relaxed text-text-muted">
              Completed and past tasks are always kept. Uncheck to keep upcoming
              tasks as normal to-dos.
            </span>
          </button>
        </div>
      </Sheet>
    </>
  );
}

export default RuleRow;
