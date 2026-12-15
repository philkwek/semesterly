import { Skeleton } from "@/components/ui";

export function TodaySkeleton() {
  return (
    <>
      <div className="mb-5 sm:mb-8">
        <Skeleton className="h-7 w-44" />
        <Skeleton className="mt-2 h-4 w-36" />
      </div>
      <Skeleton className="mb-5 h-[6.5rem] w-full rounded-xl" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-5">
          <Skeleton className="h-60 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    </>
  );
}

export default TodaySkeleton;
