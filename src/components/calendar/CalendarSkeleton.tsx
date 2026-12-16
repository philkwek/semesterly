import { Skeleton } from "@/components/ui";

export function CalendarSkeleton() {
  return (
    <>
      <div className="mb-5 flex items-start justify-between gap-3 sm:mb-8">
        <div>
          <Skeleton className="h-8 w-44" />
          <Skeleton className="mt-2 h-4 w-28" />
        </div>
        <Skeleton className="h-11 w-36 rounded-full" />
      </div>
      <Skeleton className="mb-4 h-10 w-64 rounded-[11px]" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="surface-card overflow-hidden p-2">
          <div className="mb-2 grid grid-cols-7 gap-2">
            {Array.from({ length: 7 }).map((_, index) => (
              <Skeleton key={index} className="h-4 w-full" />
            ))}
          </div>
          <div className="grid grid-cols-7 gap-[0.5px]">
            {Array.from({ length: 35 }).map((_, index) => (
              <Skeleton key={index} className="h-20 w-full rounded-[8px] sm:h-24" />
            ))}
          </div>
        </div>
        <Skeleton className="hidden h-64 w-full rounded-2xl lg:block" />
      </div>
    </>
  );
}

export default CalendarSkeleton;
