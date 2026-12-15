import { CalendarDays } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui";

export default function CalendarPage() {
  return (
    <>
      <PageHeader title="Calendar" subtitle="Classes, deadlines and exams at a glance." />
      <EmptyState
        icon={CalendarDays}
        title="Your calendar is empty"
        description="Import your NUSMods timetable or add classes to see your week."
      />
    </>
  );
}
