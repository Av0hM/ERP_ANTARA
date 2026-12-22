"use client";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { useShell } from "@/components/layout/app-shell";
export default function SubsystemsPage() {
  const { data } = useShell();
  const subsystems = data.contexts.filter((context) => context.subsystemId);
  return (
    <main>
      <PageHeader
        eyebrow="Subsystems"
        title="Subsystems"
        description={
          subsystems.length
            ? ""
            : "No readable subsystem memberships. Ask an OWNER to review your access."
        }
      />
      {!subsystems.length ? (
        <p className="mt-4">
          No readable subsystem memberships. Ask an OWNER to review your access.
        </p>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {subsystems.map((subsystem) => (
            <Link
              key={subsystem.id}
              href={`/dashboard?context=${encodeURIComponent(subsystem.id)}`}
              className="card-dark rounded-xl p-5"
            >
              <h2 className="text-xl">{subsystem.label}</h2>
              <p className="mt-2 text-muted">
                {subsystem.canManage ? "Administrative access" : "Read access"}
              </p>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
