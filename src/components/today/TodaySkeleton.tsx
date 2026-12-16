import { Skeleton } from "@/components/ui";

export function TodaySkeleton() {
  return (
    <>
      <div className="mb-8 sm:mb-10">
        <Skeleton className="h-8 w-52" />
        <Skeleton className="mt-2 h-4 w-40" />
      </div>
      <Skeleton className="mb-8 h-[7rem] w-full rounded-2xl sm:mb-10" />
      <div className="grid grid-cols-1 gap-8 sm:gap-10 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-8 sm:gap-10">
          <Skeleton className="h-60 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    </>
  );
}

export default TodaySkeleton;
