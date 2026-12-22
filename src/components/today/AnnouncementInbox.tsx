"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Megaphone, Sparkles } from "lucide-react";
import { Badge, Button, Card, ModuleBadge, useToast } from "@/components/ui";
import { isLocalDemoMode } from "@/data/demoSeed";
import { useData } from "@/data/provider";
import { useAiAvailable } from "@/hooks/useAiAvailable";
import { useAnnouncementWatcher } from "@/hooks/useAnnouncementWatcher";
import { useSemester } from "@/hooks/useSemester";
import { suggestionToNewTask } from "@/lib/ai/announcementWatch";
import { planSourcedTask } from "@/lib/ai/sourcedTask";
import { safeHttpUrl } from "@/lib/ai/validate";
import { findSuggestedTask } from "@/lib/canvasPending";
import { KIND_META } from "@/lib/colors";
import type {
  AnnouncementSuggestion,
  CanvasAnnouncementDTO,
  ISODateTime,
  Task,
} from "@/lib/types";
import { SectionEmpty } from "./SectionEmpty";

/** e.g. "Wed 3 Feb, 23:59" or "Wed 3 Feb" when all-day. */
function formatSuggestionDate(due: ISODateTime, allDay: boolean): string {
  const date = new Date(due);
  if (Number.isNaN(date.getTime())) return due;
  const day = format(date, "EEE d MMM");
  return allDay ? day : `${day}, ${format(date, "HH:mm")}`;
}

function sortNewestFirst(items: AnnouncementSuggestion[]): AnnouncementSuggestion[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const ta = Date.parse(a.item.createdAt);
      const tb = Date.parse(b.item.createdAt);
      const va = Number.isFinite(ta) ? ta : 0;
      const vb = Number.isFinite(tb) ? tb : 0;
      if (va !== vb) return vb - va;
      return b.index - a.index;
    })
    .map(({ item }) => item);
}

function taskDueMs(task: Task): number {
  if (!task.due) return Number.POSITIVE_INFINITY;
  const ms = Date.parse(task.due);
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
}

export function AnnouncementInbox() {
  const data = useData();
  const { settings, updateTask, addTask, updateSettings } = data;
  const { semester, tasks, moduleById, now } = useSemester();
  const ai = useAiAvailable();
  const { analyse } = useAnnouncementWatcher();
  const { toast } = useToast();

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  const localDemo = isLocalDemoMode();
  const inbox = useMemo(
    () => settings.canvas.announcementInbox ?? [],
    [settings.canvas.announcementInbox],
  );
  if (!ai.enabled) return null;
  if (inbox.length === 0 && !localDemo) return null;

  const sorted = sortNewestFirst(inbox);

  // Filters the stored inbox, so suggestions added meanwhile are kept.
  async function removeFromInbox(...ids: string[]): Promise<void> {
    const current = data.getSnapshot().settings.canvas.announcementInbox ?? [];
    await updateSettings({
      canvas: {
        announcementInbox: current.filter((suggestion) => !ids.includes(suggestion.id)),
      },
    });
  }

  async function applySuggestion(item: AnnouncementSuggestion): Promise<void> {
    if (busyKey !== null) return;
    setBusyKey(`${item.id}:apply`);
    try {
      if (item.type === "update") {
        const found = findSuggestedTask(data.tasks, item.taskId);
        if (found) {
          await updateTask(found.id, { due: item.newDue, allDay: item.allDay });
        } else if (data.canvasPending.some((pending) => pending.id === item.taskId)) {
          await data.updateCanvasPending(item.taskId, {
            due: item.newDue,
            allDay: item.allDay,
          });
        } else {
          await removeFromInbox(item.id);
          toast({ title: "That task was deleted" });
          return;
        }
        await removeFromInbox(item.id);
        toast({ title: `Updated ${item.taskTitle}` });
      } else {
        if (!semester) return;
        const input = suggestionToNewTask(item, semester.id);
        const planned = planSourcedTask(input, data.getSnapshot().tasks, new Date().toISOString());
        if (planned) await data.bulkUpsertTasks([planned]);
        else await addTask(input);
        await removeFromInbox(item.id);
        toast({ title: `Added ${item.title}` });
      }
    } catch (error) {
      toast({
        title: "Could not apply suggestion",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function dismissSuggestion(item: AnnouncementSuggestion): Promise<void> {
    if (busyKey !== null) return;
    setBusyKey(`${item.id}:dismiss`);
    try {
      await removeFromInbox(item.id);
    } catch (error) {
      toast({
        title: "Could not dismiss suggestion",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function dismissAll(): Promise<void> {
    if (busyKey !== null) return;
    setBusyKey("all:dismiss");
    try {
      await removeFromInbox(...inbox.map((suggestion) => suggestion.id));
    } catch (error) {
      toast({
        title: "Could not dismiss suggestions",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function trySampleAnnouncement(): Promise<void> {
    if (reading || busyKey !== null) return;
    const nowMs = now.getTime();
    const candidates = tasks
      .filter((task) => {
        if (task.status === "done") return false;
        if (!task.moduleId) return false;
        if (!task.due) return false;
        if (taskDueMs(task) <= nowMs) return false;
        return moduleById(task.moduleId) !== null;
      })
      .sort((a, b) => taskDueMs(a) - taskDueMs(b));
    const task = candidates[0];
    const mod = task ? moduleById(task.moduleId) : null;
    if (!task || !mod || !task.due) {
      toast({ title: "No upcoming task to update" });
      return;
    }

    const due = new Date(task.due);
    const weekday = format(due, "EEEE");
    const announcement: CanvasAnnouncementDTO = {
      id: Date.now(),
      courseId: 0,
      title: `${mod.code}: deadline update`,
      message: `Hi all, due to the public holiday the deadline for ${task.title} has been extended by one week, to the same time next ${weekday}. Also, there will be an in-class quiz on Friday of week 9 covering the first eight weeks. See you in class!`,
      postedAt: new Date().toISOString(),
      htmlUrl: "",
    };

    setReading(true);
    try {
      const added = await analyse([announcement], { force: true });
      if (added === 0) toast({ title: "No changes found" });
    } catch (error) {
      toast({
        title: "Could not read announcement",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    } finally {
      setReading(false);
    }
  }

  return (
    <section className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <Megaphone className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
          <h2 className="label-mono truncate">From Canvas announcements</h2>
          <Badge tone="neutral" className="num">
            {inbox.length}
          </Badge>
        </div>
        {sorted.length >= 2 && (
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => void dismissAll()}
            className="pressable shrink-0 rounded-full px-2 py-1 text-xs font-medium text-text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:pointer-events-none disabled:opacity-50"
          >
            Dismiss all
          </button>
        )}
      </div>

      <Card bare className="overflow-hidden">
        {sorted.length === 0 ? (
          <SectionEmpty
            icon={Megaphone}
            title="No suggestions yet"
            description="AI reads new Canvas announcements and suggests deadline updates or new tasks here."
          />
        ) : (
          <ul className="flex flex-col divide-hairline">
            {sorted.map((item) => {
              const mod = moduleById(item.moduleId);
              const htmlUrl = safeHttpUrl(item.htmlUrl);
              const taskForItem =
                item.type === "update"
                  ? findSuggestedTask(data.tasks, item.taskId)
                  : undefined;
              const pendingForItem =
                item.type === "update" && !taskForItem
                  ? data.canvasPending.find((pending) => pending.id === item.taskId)
                  : undefined;
              const oldAllDay =
                taskForItem?.allDay ?? pendingForItem?.allDay ?? item.allDay;
              const applying = busyKey === `${item.id}:apply`;
              const dismissing = busyKey === `${item.id}:dismiss`;

              return (
                <li key={item.id} className="flex flex-col gap-2 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    {mod && (
                      <div className="mb-1.5">
                        <ModuleBadge module={mod} />
                      </div>
                    )}

                    <p className="break-words text-sm leading-snug text-text">
                      {item.type === "update" ? (
                        <>
                          <span className="font-medium">{item.taskTitle}</span>{" "}
                          <span className="text-text-muted">moved to</span>{" "}
                          <span className="font-medium">
                            {formatSuggestionDate(item.newDue, item.allDay)}
                          </span>
                          {item.oldDue && (
                            <>
                              {" "}
                              <span
                                className="text-text-muted line-through"
                                title="Previous due date"
                              >
                                {formatSuggestionDate(item.oldDue, oldAllDay)}
                              </span>
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="text-text-muted">New:</span>{" "}
                          <span className="font-medium">{item.title}</span>
                          <span className="text-text-muted">
                            {" "}
                            · {KIND_META[item.kind].label} ·{" "}
                          </span>
                          <span className="font-medium">
                            {formatSuggestionDate(item.due, item.allDay)}
                          </span>
                        </>
                      )}
                    </p>

                    {item.type === "update" && item.reason && (
                      <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
                        {item.reason}
                      </p>
                    )}

                    {item.quote && (
                      <p className="mt-1.5 break-words text-xs italic leading-relaxed text-text-muted">
                        &ldquo;{item.quote}&rdquo;
                      </p>
                    )}

                    {htmlUrl !== "" && (
                      <a
                        href={htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="pressable mt-1 inline-flex rounded-full text-xs font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                      >
                        View announcement
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="primary"
                      size="sm"
                      loading={applying}
                      disabled={busyKey !== null}
                      onClick={() => void applySuggestion(item)}
                    >
                      Apply
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={dismissing}
                      disabled={busyKey !== null}
                      onClick={() => void dismissSuggestion(item)}
                    >
                      Dismiss
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {localDemo && (
          <div className="border-t-[0.5px] border-hairline bg-surface-2 px-4 py-3 sm:px-5">
            <Button
              variant="secondary"
              size="sm"
              loading={reading}
              leftIcon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => void trySampleAnnouncement()}
            >
              {reading ? "Reading…" : "Try a sample announcement"}
            </Button>
          </div>
        )}
      </Card>
    </section>
  );
}

export default AnnouncementInbox;
