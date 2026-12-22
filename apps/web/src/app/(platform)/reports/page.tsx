"use client";
import { useQuery } from "@tanstack/react-query";
import { useActorProfile } from "@/hooks/use-actor-profile";
import { useShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchHandoff } from "@/lib/operations-api";
export default function ReportsPage() {
  const actor = useActorProfile();
  const { data, current } = useShell();
  const permitted = data.permissions.viewReports && current.canManage;
  const report = useQuery({
    queryKey: ["handoff", actor?.accessToken, current.id],
    queryFn: () => fetchHandoff(actor!.accessToken, current.subsystemId),
    enabled: !!actor && permitted,
  });
  return (
    <main className="space-y-4">
      <PageHeader
        eyebrow="Reports"
        title="Handoff report"
      />
      {!permitted ? (
        <p className="mt-4">
          This context does not provide administrative reports.
        </p>
      ) : report.isLoading ? (
        <div role="status" className="mt-4" aria-label="Loading report">
          <Skeleton className="h-8 w-48" />
          <span className="sr-only">Loading report…</span>
        </div>
      ) : report.isError ? (
        <p role="alert">{report.error.message}</p>
      ) : (
        <>
          <p className="text-muted">
            Historical analytics are unavailable pending provenance review. This
            report contains authorized current records.
          </p>
          <pre className="whitespace-pre-wrap break-words rounded-xl border border-steel/30 p-5 text-sm">
            {report.data?.markdown}
          </pre>
        </>
      )}
    </main>
  );
}
