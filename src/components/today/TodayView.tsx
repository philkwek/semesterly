"use client";

import { useState } from "react";
import { ClassDetailsSheet, useClassSheet } from "@/components/calendar/ClassDetailsSheet";
import { CanvasReviewCard } from "@/components/canvas/CanvasReviewCard";
import { TaskEditor } from "@/components/tasks";
import { useSemester } from "@/hooks/useSemester";
import type { Task } from "@/lib/types";
import { AnnouncementInbox } from "./AnnouncementInbox";
import { ClassesCard } from "./ClassesCard";
import { FocusCard } from "./FocusCard";
import { ModuleProgress } from "./ModuleProgress";
import { TaskSections } from "./TaskSections";
import { TodayHeader } from "./TodayHeader";
import { TodayOnboarding } from "./TodayOnboarding";
import { TodaySkeleton } from "./TodaySkeleton";
import { WeekStrip } from "./WeekStrip";

export function TodayView() {
  const { ready, semester } = useSemester();
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  const { openClass, sheetProps } = useClassSheet();

  const openTask = (task: Task) => {
    setEditingTask(task);
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingTask(null);
  };

  if (!ready) return <TodaySkeleton />;

  return (
    <>
      <TodayHeader />
      {!semester ? (
        <TodayOnboarding />
      ) : (
        <>
          <WeekStrip />
          <div className="grid grid-cols-1 gap-8 sm:gap-10 lg:grid-cols-2 lg:items-start">
            <div className="flex flex-col gap-8 sm:gap-10">
              <CanvasReviewCard />
              <AnnouncementInbox />
              <ClassesCard onOpenClass={openClass} />
              <FocusCard onOpenTask={openTask} />
              <TaskSections onOpenTask={openTask} />
            </div>
            <div className="flex flex-col gap-8 sm:gap-10 lg:sticky lg:top-8">
              <ModuleProgress />
            </div>
          </div>
          <TaskEditor open={editorOpen} task={editingTask} onClose={closeEditor} />
          <ClassDetailsSheet {...sheetProps} />
        </>
      )}
    </>
  );
}

export default TodayView;
