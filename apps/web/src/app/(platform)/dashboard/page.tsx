"use client";
import { useShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { DashboardLive } from "@/components/dashboard/dashboard-live";
import { SubsystemHealthClient } from "../subsystems/[slug]/SubsystemHealthClient";
export default function DashboardPage() {
  const { data, current } = useShell();
  if (current.view === "SUBSYSTEM" && current.slug)
    return (
      <main>
        <p className="mb-4 text-sm text-muted">
          Readable subsystem context · administrative analytics are not
          available in this context.
        </p>
        <SubsystemHealthClient slug={current.slug} />
      </main>
    );
  if (current.view === "EMPTY")
    return (
      <main>
        <PageHeader
          eyebrow="Dashboard"
          title={current.label}
          description="No administrative subsystem access. Ask an OWNER to review your memberships."
        />
      </main>
    );
  return (
    <main className="space-y-6">
      <PageHeader
        eyebrow="Dashboard"
        title={current.label}
        description={
          current.canManage
            ? "Authorized operational overview"
            : "Your assigned work and personal progress"
        }
      />
      <DashboardLive />
    </main>
  );
}
