import { Repeat } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui";

export default function AutomationsPage() {
  return (
    <>
      <PageHeader title="Automations" subtitle="Recurring reminders for weekly work." />
      <EmptyState
        icon={Repeat}
        title="No automations yet"
        description="Create recurring reminders for lectures, tutorials and readings so nothing slips."
      />
    </>
  );
}
