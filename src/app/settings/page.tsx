import { Settings } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui";

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" subtitle="Semester, appearance and sync." />
      <EmptyState
        icon={Settings}
        title="Settings are on their way"
        description="Your semester, theme, Canvas sync and timetable import options will live here."
      />
    </>
  );
}
