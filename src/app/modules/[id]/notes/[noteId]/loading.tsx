import { Skeleton } from "@/components/ui";

export default function NoteLoading() {
  return (
    <>
      <div className="mb-3">
        <Skeleton className="h-4 w-20" />
      </div>
      <div className="mb-4 flex items-start justify-between gap-3">
        <Skeleton className="h-9 w-56 max-w-full" />
        <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
      </div>
      <div className="mb-5 flex items-center gap-3">
        <Skeleton className="h-9 w-24 rounded-full" />
        <Skeleton className="h-4 w-16" />
      </div>
      <Skeleton className="h-72 w-full rounded-[11px]" />
    </>
  );
}
