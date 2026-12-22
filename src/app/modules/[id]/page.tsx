"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import {
  Archive,
  ArrowLeft,
  CalendarDays,
  Ellipsis,
  Layers,
  Pencil,
  Plus,
  Repeat,
  RotateCcw,
  Sparkles,
  SquareCheck,
  StickyNote,
  Trash2,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { SPRING_SNAPPY } from "@/lib/motion";
import {
  Badge,
  Button,
  EmptyState,
  Menu,
  PageHeader,
  Sheet,
  Skeleton,
  Tabs,
  useToast,
} from "@/components/ui";
import type { MenuItem, TabOption } from "@/components/ui";
import { TaskList } from "@/components/tasks";
import { useQuickAdd } from "@/components/shell/QuickAddContext";
import { ModuleAutomations } from "@/components/automations/ModuleAutomations";
import { ModuleEditor } from "@/components/modules/ModuleEditor";
import { OutlineImportSheet } from "@/components/modules/OutlineImportSheet";
import { TimetableTab } from "@/components/modules/TimetableTab";
import { ModuleNotepad, NotesList } from "@/components/notes";
import { useData } from "@/data/provider";
import { useAiAvailable } from "@/hooks/useAiAvailable";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useSemester } from "@/hooks/useSemester";
import { moduleColor } from "@/lib/colors";
import { padId } from "@/lib/notes";

type ModuleTab = "tasks" | "notes" | "timetable" | "automations";

function parseModuleTab(value: string | null): ModuleTab {
  if (value === "notes" || value === "timetable" || value === "automations") {
    return value;
  }
  return "tasks";
}

function ModuleDetailSkeleton() {
  return (
    <>
      <div className="mb-4 hidden sm:block">
        <Skeleton className="h-4 w-24" />
      </div>
      <div className="mb-6 flex items-center gap-3">
        <Skeleton circle className="h-8 w-8" />
        <div className="min-w-0 flex-1">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="mt-2 h-4 w-56" />
        </div>
      </div>
      <Skeleton className="mb-4 h-11 w-72 max-w-full rounded-xl" />
      <Skeleton className="mb-4 h-28 w-full rounded-2xl sm:mb-5" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} className="h-[56px] w-full rounded-2xl" />
        ))}
      </div>
    </>
  );
}

export default function ModuleDetailPage() {
  return (
    <Suspense fallback={<ModuleDetailSkeleton />}>
      <ModuleDetailContent />
    </Suspense>
  );
}

function ModuleDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { ready, semester, allModules, tasks, slots, rules } = useSemester();
  const { updateModule, deleteModule, notes } = useData();
  const { openQuickAdd } = useQuickAdd();
  const { toast } = useToast();
  const aiAvailable = useAiAvailable();
  const isXl = useMediaQuery("(min-width: 1280px)");

  const rawId: string | string[] | undefined = params?.id;
  const moduleId = Array.isArray(rawId) ? rawId[0] ?? "" : rawId ?? "";

  const activeTab = parseModuleTab(searchParams.get("tab"));

  const [editorOpen, setEditorOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const selectTab = (next: ModuleTab) => {
    const nextParams = new URLSearchParams(window.location.search);
    if (next === "tasks") nextParams.delete("tab");
    else nextParams.set("tab", next);
    const query = nextParams.toString();
    window.history.replaceState(
      null,
      "",
      query ? `${pathname}?${query}` : pathname,
    );
  };

  const mod = useMemo(
    () => allModules.find((candidate) => candidate.id === moduleId) ?? null,
    [allModules, moduleId],
  );
  const moduleTasks = useMemo(
    () => (mod ? tasks.filter((task) => task.moduleId === mod.id) : []),
    [mod, tasks],
  );
  const moduleSlots = useMemo(
    () =>
      mod
        ? slots
            .filter((slot) => slot.moduleId === mod.id)
            .slice()
            .sort(
              (a, b) =>
                a.day - b.day ||
                a.start.localeCompare(b.start) ||
                a.end.localeCompare(b.end),
            )
        : [],
    [mod, slots],
  );
  const moduleRules = useMemo(
    () => (mod ? rules.filter((rule) => rule.moduleId === mod.id) : []),
    [mod, rules],
  );
  const moduleNotes = useMemo(
    () =>
      mod
        ? notes.filter(
            (note) => note.moduleId === mod.id && note.kind === "note",
          )
        : [],
    [mod, notes],
  );
  const modulePad = useMemo(
    () => (mod ? notes.find((note) => note.id === padId(mod.id)) ?? null : null),
    [mod, notes],
  );

  if (!ready) return <ModuleDetailSkeleton />;
  if (leaving) return <ModuleDetailSkeleton />;

  if (!mod || !semester) {
    return (
      <>
        <PageHeader title="Module not found" />
        <EmptyState
          icon={Layers}
          title="We couldn’t find that module"
          description="It may have been deleted, or it belongs to a semester that isn’t active right now."
          action={
            <Button
              onClick={() => {
                router.push("/modules");
              }}
            >
              Back to modules
            </Button>
          }
        />
      </>
    );
  }

  const colors = moduleColor(mod.color);
  const openCount = moduleTasks.filter((task) => task.status !== "done").length;
  const doneCount = moduleTasks.length - openCount;
  const credits = mod.credits != null && mod.credits > 0 ? mod.credits : null;
  const noteCount = moduleNotes.length;
  const padHasContent = modulePad !== null && modulePad.body.trim() !== "";
  const shownTab: ModuleTab = isXl && activeTab === "notes" ? "tasks" : activeTab;

  const tabOptions: TabOption<ModuleTab>[] = isXl
    ? [
        {
          value: "tasks",
          label: "Tasks & notes",
          icon: SquareCheck,
        },
        { value: "timetable", label: "Timetable", icon: CalendarDays, count: moduleSlots.length },
        { value: "automations", label: "Automations", icon: Repeat, count: moduleRules.length },
      ]
    : [
        { value: "tasks", label: "Tasks", icon: SquareCheck, count: moduleTasks.length },
        { value: "notes", label: "Notes", icon: StickyNote, count: noteCount },
        { value: "timetable", label: "Timetable", icon: CalendarDays, count: moduleSlots.length },
        { value: "automations", label: "Automations", icon: Repeat, count: moduleRules.length },
      ];

  const handleRestore = async () => {
    try {
      await updateModule(mod.id, { archived: false });
      toast({ title: `Restored · ${mod.code}` });
    } catch {
      toast({ title: "Could not restore module", description: "Please try again." });
    }
  };

  const handleConfirm = async () => {
    if (!confirm || busy) return;
    setBusy(true);
    try {
      if (confirm === "delete") {
        setLeaving(true);
        await deleteModule(mod.id);
        setConfirm(null);
        toast({ title: `Deleted · ${mod.code}` });
        router.push("/modules");
        return;
      }
      await updateModule(mod.id, { archived: true });
      setConfirm(null);
      toast({
        title: `Archived · ${mod.code}`,
        action: {
          label: "Undo",
          onClick: () => {
            void updateModule(mod.id, { archived: false });
          },
        },
      });
    } catch {
      setLeaving(false);
      toast({
        title: confirm === "delete" ? "Could not delete module" : "Could not archive module",
        description: "Please try again.",
      });
    } finally {
      setBusy(false);
    }
  };

  const menuItems: MenuItem[] = [];
  if (aiAvailable.enabled && semester) {
    menuItems.push({
      label: "Import from outline",
      icon: Sparkles,
      onSelect: () => setImportOpen(true),
    });
  }
  if (mod.archived) {
    menuItems.push({
      label: "Restore module",
      icon: RotateCcw,
      onSelect: () => {
        void handleRestore();
      },
    });
  } else {
    menuItems.push({
      label: "Archive module",
      icon: Archive,
      onSelect: () => setConfirm("archive"),
    });
  }
  menuItems.push({
    label: "Delete module",
    icon: Trash2,
    danger: true,
    separatorBefore: true,
    onSelect: () => setConfirm("delete"),
  });

  const tasksSection = (
    <section className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[13px] text-text-muted">
          {moduleTasks.length === 0 ? (
            "No tasks yet"
          ) : (
            <>
              <span className="num">{openCount}</span> open ·{" "}
              <span className="num">{doneCount}</span> done
            </>
          )}
        </p>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => openQuickAdd({ moduleId: mod.id })}
          leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
        >
          Add task
        </Button>
      </div>
      <TaskList
        tasks={moduleTasks}
        groupBy="week"
        collapseScope="module-page"
        emptyTitle={`No tasks for ${mod.code} yet`}
        emptyDescription="Add a task or set up an automation for weekly work."
      />
    </section>
  );

  return (
    <>
      <Link
        href="/modules"
        className="pressable mb-3 hidden items-center gap-1.5 rounded-sm text-[13px] text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:inline-flex"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        All modules
      </Link>

      <PageHeader
        inlineActions
        title={
          <span className="flex min-w-0 items-center gap-2">
            <span
              className={clsx("h-2.5 w-2.5 shrink-0 rounded-full", colors.dot)}
              aria-hidden="true"
            />
            {mod.emoji && (
              <span className="shrink-0" aria-hidden="true">
                {mod.emoji}
              </span>
            )}
            <span className="truncate">{mod.code}</span>
            {mod.archived && (
              <Badge tone="neutral" className="hidden shrink-0 sm:inline-flex">
                Archived
              </Badge>
            )}
          </span>
        }
        subtitle={<span className="font-sans tracking-normal">{mod.name}</span>}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setEditorOpen(true)}
              leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Edit
            </Button>
            <Menu
              trigger={<Ellipsis className="h-4 w-4" aria-hidden="true" />}
              items={menuItems}
              align="end"
              ariaLabel={`Actions for ${mod.code}`}
            />
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {credits !== null && (
          <Badge tone="neutral">
            <span className="num">{credits}</span> credits
          </Badge>
        )}
        <Badge tone="neutral">
          <span className="num">{openCount}</span> open task{openCount === 1 ? "" : "s"}
        </Badge>
        <Badge tone="neutral">
          <span className="num">{moduleSlots.length}</span> class{moduleSlots.length === 1 ? "" : "es"}
        </Badge>
        <Badge tone="neutral">
          <span className="num">{moduleRules.length}</span> automation{moduleRules.length === 1 ? "" : "s"}
        </Badge>
        {mod.archived && (
          <Badge tone="neutral" className="sm:hidden">
            Archived
          </Badge>
        )}
      </div>

      <div className="mb-4 sm:mb-5">
        <ModuleNotepad key={mod.id} module={mod} />
      </div>

      <Tabs<ModuleTab>
        options={tabOptions}
        value={shownTab}
        onChange={selectTab}
        ariaLabel="Module sections"
        className="mb-5"
      />

      <AnimatePresence initial={false} mode="wait">
        <motion.div
          key={`${shownTab}:${isXl ? "xl" : "base"}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4, transition: { duration: 0.11 } }}
          transition={SPRING_SNAPPY}
        >
          {shownTab === "tasks" &&
            (isXl ? (
              <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start gap-6">
                {tasksSection}
                <NotesList className="min-w-0" module={mod} notes={moduleNotes} />
              </div>
            ) : (
              tasksSection
            ))}

          {shownTab === "notes" && !isXl && (
            <NotesList module={mod} notes={moduleNotes} />
          )}

          {shownTab === "timetable" && (
            <TimetableTab
              module={mod}
              semester={semester}
              slots={moduleSlots}
              rules={moduleRules}
              onViewAutomations={() => selectTab("automations")}
            />
          )}

          {shownTab === "automations" && (
            <ModuleAutomations module={mod} tasks={tasks} rules={moduleRules} />
          )}
        </motion.div>
      </AnimatePresence>

      <ModuleEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        module={mod}
      />

      <OutlineImportSheet
        open={importOpen}
        module={mod}
        onClose={() => setImportOpen(false)}
      />

      <Sheet
        open={confirm !== null}
        onClose={() => {
          if (!busy) setConfirm(null);
        }}
        title={confirm === "delete" ? `Delete ${mod.code}?` : `Archive ${mod.code}?`}
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              onClick={() => setConfirm(null)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              variant={confirm === "delete" ? "danger" : "primary"}
              size="md"
              loading={busy}
              onClick={() => {
                void handleConfirm();
              }}
              leftIcon={
                confirm === "delete" ? (
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Archive className="h-4 w-4" aria-hidden="true" />
                )
              }
            >
              {confirm === "delete" ? "Delete module" : "Archive module"}
            </Button>
          </div>
        }
      >
        {confirm === "delete" ? (
          <p className="text-sm leading-relaxed text-text-muted">
            This permanently deletes{" "}
            <span className="font-mono font-medium text-text">{mod.code}</span> together with its{" "}
            <span className="num">{moduleTasks.length}</span> task{moduleTasks.length === 1 ? "" : "s"},{" "}
            <span className="num">{moduleRules.length}</span> automation{moduleRules.length === 1 ? "" : "s"},{" "}
            <span className="num">{moduleSlots.length}</span> class slot{moduleSlots.length === 1 ? "" : "s"}
            {padHasContent ? ", " : " and "}
            <span className="num">{noteCount}</span> note{noteCount === 1 ? "" : "s"}
            {padHasContent ? " and its notepad" : ""}. This cannot be undone.
          </p>
        ) : (
          <p className="text-sm leading-relaxed text-text-muted">
            Archived modules are hidden from your modules list. Their tasks, timetable,
            automations and notes are kept, and you can restore the module at any time.
          </p>
        )}
      </Sheet>
    </>
  );
}
