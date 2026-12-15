import { Layers } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui";

export default function ModulesPage() {
  return (
    <>
      <PageHeader title="Modules" subtitle="Your courses this semester." />
      <EmptyState
        icon={Layers}
        title="No modules yet"
        description="Add your modules to organise tasks, deadlines and reminders by course."
      />
    </>
  );
}
