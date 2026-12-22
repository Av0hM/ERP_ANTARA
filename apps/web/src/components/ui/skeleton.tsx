"use client";

import { cn } from "@/lib/utils";

type SkeletonProps = {
  className?: string;
};

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-full bg-white/5",
        className,
      )}
    />
  );
}

type CardSkeletonProps = {
  className?: string;
};

export function CardSkeleton({ className }: CardSkeletonProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-steel/30 bg-white/5 animate-pulse",
        className,
      )}
    />
  );
}

type BoardSkeletonProps = {
  className?: string;
  columns?: number;
};

export function BoardSkeleton({ className, columns = 3 }: BoardSkeletonProps) {
  return (
    <div
      className={cn(
        "grid gap-6",
        { "xl:grid-cols-5": columns === 5, "xl:grid-cols-3": columns === 3 },
        className,
      )}
    >
      {[...Array(columns)].map((_, index) => (
        <div key={index} className="min-w-[260px] shrink-0">
          <div className="mb-4 rounded-[1.25rem] p-4 border border-steel/30 bg-white/5 animate-pulse">
            <div className="mb-2 h-4 w-20 rounded bg-white/10 animate-pulse" />
            <div className="space-y-3 min-h-[200px]">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="h-20 w-full rounded-xl bg-white/5 animate-pulse" />
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
