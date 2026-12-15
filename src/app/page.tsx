import { Sun } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui";

export default function TodayPage() {
  return (
    <>
      <PageHeader title="Today" subtitle="What's on your plate today." />
      <EmptyState
        icon={Sun}
        title="Nothing due today"
        description="Tasks, classes and deadlines for today will show up here."
      />
    </>
  );
}
