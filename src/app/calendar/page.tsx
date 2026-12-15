"use client";

import { Suspense } from "react";
import { CalendarSkeleton } from "@/components/calendar/CalendarSkeleton";
import { CalendarView } from "@/components/calendar/CalendarView";

export default function CalendarPage() {
  return (
    <Suspense fallback={<CalendarSkeleton />}>
      <CalendarView />
    </Suspense>
  );
}
