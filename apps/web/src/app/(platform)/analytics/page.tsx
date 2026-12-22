"use client";
import { useShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { AnalyticsLive } from "@/components/analytics/analytics-live";
import { AiSummaryPanel } from "@/components/analytics/ai-summary-panel";

export default function AnalyticsPage() {
  const { current } = useShell();
  if (current.view !== "ANALYTICS")
    return (
      <main>
        <h1 className="text-3xl">Analytics</h1>
        <p className="mt-4">
          Administrative analytics are unavailable in this context. Use your
          primary dashboard or a managed subsystem.
        </p>
      </main>
    );
  return (
    <main className="space-y-6">
      <PageHeader
        eyebrow="Analytics Engine"
        title={current.label + " analytics"}
        description={
          "Recharts-based operational intelligence with mission trends, delivery risk, workload scoring, and AI-backed performance interpretation."
        }
      />
      <AiSummaryPanel />
      <AnalyticsLive />
    </main>
  );
}
