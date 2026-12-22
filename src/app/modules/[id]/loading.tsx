import { Skeleton } from "@/components/ui";

export default function ModuleDetailLoading() {
  return (
    <>
      <div className="mb-3 hidden sm:block">
        <Skeleton className="h-4 w-24" />
      </div>
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Skeleton circle className="h-8 w-8 shrink-0" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-7 w-40 max-w-full" />
            <Skeleton className="mt-2 h-4 w-56 max-w-full" />
          </div>
        </div>
        <div className="hidden shrink-0 items-center gap-2 sm:flex">
          <Skeleton className="h-8 w-16 rounded-xl" />
          <Skeleton className="h-8 w-8 rounded-xl" />
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <Skeleton className="h-6 w-20 rounded-full" />
        <Skeleton className="h-6 w-24 rounded-full" />
        <Skeleton className="h-6 w-20 rounded-full" />
      </div>
      <Skeleton className="mb-4 h-11 w-72 max-w-full rounded-xl" />
      <Skeleton className="mb-4 h-28 w-full rounded-2xl sm:mb-5" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-[56px] w-full rounded-2xl" />
        ))}
      </div>
    </>
  );
}
