"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import {
  ArrowRight,
  ChevronRight,
  Download,
  Layers,
  Plus,
  Repeat,
  RotateCcw,
} from "lucide-react";
import {
  Button,
  EmptyState,
  PageHeader,
  Skeleton,
  useToast,
} from "@/components/ui";
import { ModuleCard } from "@/components/modules/ModuleCard";
import { ModuleEditor } from "@/components/modules/ModuleEditor";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { moduleColor } from "@/lib/colors";
import type { Module, Task } from "@/lib/types";

function ModulesSkeleton() {
  return (
    <>
      <PageHeader title="Modules" subtitle="Your courses this semester." />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-[164px] w-full rounded-xl" />
        ))}
      </div>
    </>
  );
}

export default function ModulesPage() {
  const { ready, semester, modules, allModules, tasks, now } = useSemester();
  const { updateModule } = useData();
  const { toast } = useToast();
  const router = useRouter();

  const [editorOpen, setEditorOpen] = useState(false);
  const [archivedOpen, setArchivedOpen] = useState(false);

  const archivedModules = useMemo(
    () =>
      allModules
        .filter((mod) => mod.archived)
        .slice()
        .sort((a, b) => a.code.localeCompare(b.code)),
    [allModules],
  );

  const tasksByModule = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const task of tasks) {
      if (!task.moduleId) continue;
      const list = map.get(task.moduleId);
      if (list) list.push(task);
      else map.set(task.moduleId, [task]);
    }
    return map;
  }, [tasks]);

  const handleRestore = async (mod: Module) => {
    try {
      await updateModule(mod.id, { archived: false });
      toast({ title: `Restored · ${mod.code}` });
    } catch {
      toast({ title: "Could not restore module", description: "Please try again." });
    }
  };

  if (!ready) return <ModulesSkeleton />;

  if (!semester) {
    return (
      <>
        <PageHeader title="Modules" subtitle="No active semester yet" />
        <EmptyState
          icon={Layers}
          title="Set up a semester first"
          description="Modules belong to a semester. Add or pick one in Settings to get started."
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

  const hasModules = modules.length > 0;

  return (
    <>
      <PageHeader
        title="Modules"
        subtitle={
          hasModules
            ? `${semester.name} · ${modules.length} module${modules.length === 1 ? "" : "s"}`
            : semester.name
        }
        actions={
          hasModules ? (
            <Button
              size="sm"
              onClick={() => setEditorOpen(true)}
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            >
              Add module
            </Button>
          ) : undefined
        }
      />

      {hasModules ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {modules.map((mod) => (
            <ModuleCard
              key={mod.id}
              module={mod}
              tasks={tasksByModule.get(mod.id) ?? []}
              now={now}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Layers}
          title={archivedModules.length > 0 ? "No active modules" : "No modules yet"}
          description="Import your timetable from NUSMods, or add modules manually to organise tasks, deadlines and reminders by course."
          action={
            <>
              <Button
                onClick={() => setEditorOpen(true)}
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              >
                Add module
              </Button>
              <Link
                href="/settings#nusmods"
                className="inline-flex h-11 shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-border bg-surface px-4 text-sm font-medium text-text transition-colors duration-150 hover:bg-surface-2 active:bg-surface-2/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Import from NUSMods
              </Link>
            </>
          }
        />
      )}

      <Link
        href="/automations"
        className="group mt-6 flex items-center gap-3 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-surface-2/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:p-5"
      >
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent"
          aria-hidden="true"
        >
          <Repeat className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold tracking-tight text-text">
            Weekly automations
          </span>
          <span className="mt-0.5 block text-[13px] leading-relaxed text-text-muted">
            Turn lectures, tutorials and readings into tasks for every teaching week — no more
            adding them by hand.
          </span>
        </span>
        <ArrowRight
          className="h-4 w-4 shrink-0 text-text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-text-muted"
          aria-hidden="true"
        />
      </Link>

      {archivedModules.length > 0 && (
        <section className="mt-8">
          <button
            type="button"
            onClick={() => setArchivedOpen((value) => !value)}
            aria-expanded={archivedOpen}
            className="flex items-center gap-1.5 rounded-lg px-1 py-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-faint transition-colors hover:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <ChevronRight
              className={clsx(
                "h-3.5 w-3.5 shrink-0 transition-transform",
                archivedOpen && "rotate-90",
              )}
              aria-hidden="true"
            />
            <span>Archived ({archivedModules.length})</span>
          </button>

          {archivedOpen && (
            <div className="mt-2 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
              {archivedModules.map((mod) => {
                const colors = moduleColor(mod.color);
                return (
                  <div key={mod.id} className="flex items-center gap-2 px-3 py-1.5 sm:px-4">
                    <Link
                      href={`/modules/${mod.id}`}
                      className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-2 text-sm transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                    >
                      <span
                        className={clsx("h-2 w-2 shrink-0 rounded-full", colors.dot)}
                        aria-hidden="true"
                      />
                      {mod.emoji && <span aria-hidden="true">{mod.emoji}</span>}
                      <span className="shrink-0 font-medium text-text">{mod.code}</span>
                      <span className="truncate text-xs text-text-muted">{mod.name}</span>
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        void handleRestore(mod);
                      }}
                      leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      Restore
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <ModuleEditor open={editorOpen} onClose={() => setEditorOpen(false)} />
    </>
  );
}
