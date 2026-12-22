"use client";

import { OperationFeedback } from "@/components/ui/operation-feedback";
import { PageHeader } from "@/components/ui/page-header";
import { ResourceAllocationBoardView } from "@/components/resources/resource-allocation-board";
import { useResourceAllocationBoard } from "@/hooks/use-operations";

export default function ResourcesPage() {
  const { data, isLoading, refetch, error } = useResourceAllocationBoard(4);

  if (error)
    return (
      <OperationFeedback
        state="error"
        error={error}
        onRetry={() => {
          void refetch();
        }}
      />
    );
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Resource Management"
        title="Team Capacity Board"
        description={
          "Visualize team capacity across subsystems and weeks. Drag tasks to balance workload and resolve conflicts."
        }
        actions={
          <button
            onClick={() => refetch()}
            disabled={isLoading}
            className="rounded-[1.25rem] border border-steel/30 bg-white/5 px-4 py-2 text-sm outline-none flex items-center gap-2 text-muted hover:text-text"
          >
            <svg
              className="size-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M23 4v6h-6" />
              <path d="M1 20v-6h6" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </svg>
            Refresh
          </button>
        }
      />

      <ResourceAllocationBoardView
        data={data}
        isLoading={isLoading}
        horizonWeeks={4}
        onRefresh={refetch}
      />
    </div>
  );
}
