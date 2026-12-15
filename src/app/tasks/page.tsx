import { SquareCheck } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui";

export default function TasksPage() {
  return (
    <>
      <PageHeader title="Tasks" subtitle="Everything you need to get done." />
      <EmptyState
        icon={SquareCheck}
        title="No tasks yet"
        description="Add your first task — press N on desktop or tap the + button."
      />
    </>
  );
}
