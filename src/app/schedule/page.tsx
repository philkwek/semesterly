"use client";

import { Suspense } from "react";
import { CalendarSkeleton } from "@/components/calendar/CalendarSkeleton";
import { ScheduleView } from "@/components/calendar/ScheduleView";

export default function SchedulePage() {
  return (
    <Suspense fallback={<CalendarSkeleton />}>
      <ScheduleView />
    </Suspense>
  );
}
