"use client";
import Link from "next/link";
import { InsightList } from "./insight-list";
import { Skeleton } from "@/components/motion/skeleton";
import { MetricCard } from "./metric-card";
import { VelocityChart } from "@/components/analytics/velocity-chart";
import { useDashboardData, useTaskCatalog } from "@/hooks/use-operations";
import { useShell } from "@/components/layout/app-shell";
import { TaskStatus } from "@antara/contracts";
import { TaskRecord } from "@/lib/task-types";

export function DashboardLive() {
  const { data: shell, current } = useShell();
  const { data, isLoading, error, refetch } = useDashboardData();
  const tasks = useTaskCatalog();
  if (error)
    return (
      <div role="alert" className="card-dark rounded-xl p-6">
        <p>{error.message}</p>
        <button className="mt-3 underline" onClick={() => void refetch()}>
          Retry dashboard
        </button>
      </div>
    );
  const personalTasks =
    tasks.data?.filter((task) => task.assignedToId === shell.user.id) ?? [];

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const sevenDaysFromNow = new Date(today);
  sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);

  const overdue: TaskRecord[] = [];
  const dueSoon: TaskRecord[] = [];
  const blocked: TaskRecord[] = [];
  const other: TaskRecord[] = [];

  for (const task of personalTasks) {
    if (task.status === TaskStatus.COMPLETED) continue;

    if (task.deadlineAt) {
      const due = new Date(task.deadlineAt);
      due.setHours(0, 0, 0, 0);
      if (due < today) {
        overdue.push(task);
        continue;
      }
      if (due <= sevenDaysFromNow) {
        dueSoon.push(task);
        continue;
      }
    }

    if (task.status === TaskStatus.BLOCKED) {
      blocked.push(task);
      continue;
    }

    other.push(task);
  }

  return (
    <>
      <section
        aria-label="Dashboard metrics"
        className="metrics-grid grid gap-4 md:grid-cols-2 xl:grid-cols-4"
      >
        {isLoading ? (
          <>
            <p role="status" className="sr-only">Loading dashboard…</p>
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}
          </>
        ) : data?.metrics.length ? (
          data.metrics.map((metric) => (
            <MetricCard key={metric.label} metric={metric} />
          ))
        ) : (
          <p className="col-span-full rounded-xl border border-steel/30 p-6">
            No data yet. Your authorized metrics will appear as work is
            recorded.
          </p>
        )}
      </section>
      <div className="grid items-start gap-4 xl:grid-cols-[1.5fr_1fr_1fr]">
        {data?.velocity.length ? (
          <VelocityChart data={data.velocity} />
        ) : (
          <p className="card-dark rounded-xl p-6">
            No authorized trend history yet.
          </p>
        )}
      <section className="card-dark rounded-xl p-6">
        <h2 className="text-xl">Your assigned tasks</h2>
        {tasks.isLoading ? (
          <p className="mt-3">Loading tasks…</p>
        ) : tasks.isError ? (
          <p role="alert" className="mt-3">
            Unable to load your tasks.
          </p>
        ) : personalTasks.length === 0 ? (
          <p className="mt-3 text-muted">No personal tasks assigned.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {overdue.length > 0 && (
              <>
                <li className="pb-2 border-b border-steel/20">
                  <span className="text-xs uppercase tracking-[0.2em] text-red-400 font-medium">
                    Overdue
                  </span>
                  <ul className="mt-2 space-y-1">
                    {overdue.map((task) => (
                      <li
                        key={task.id}
                        className="text-sm"
                      >
                        <Link
                          href={`/tasks?task=${task.id}`}
                          className="text-text hover:text-saffron"
                        >
                          {task.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              </>
            )}
            {dueSoon.length > 0 && (
              <>
                <li className="pb-2 border-b border-steel/20">
                  <span className="text-xs uppercase tracking-[0.2em] text-saffron font-medium">
                    Due in 7 days
                  </span>
                  <ul className="mt-2 space-y-1">
                    {dueSoon.map((task) => (
                      <li
                        key={task.id}
                        className="text-sm"
                      >
                        <Link
                          href={`/tasks?task=${task.id}`}
                          className="text-text hover:text-saffron"
                        >
                          {task.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              </>
            )}
            {blocked.length > 0 && (
              <>
                <li className="pb-2 border-b border-steel/20">
                  <span className="text-xs uppercase tracking-[0.2em] text-saffron font-medium">
                    Blocked
                  </span>
                  <ul className="mt-2 space-y-1">
                    {blocked.map((task) => (
                      <li
                        key={task.id}
                        className="text-sm"
                      >
                        <Link
                          href={`/tasks?task=${task.id}`}
                          className="text-text hover:text-saffron"
                        >
                          {task.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              </>
            )}
            {other.length > 0 && (
              <>
                <li className="pb-2 border-b border-steel/20">
                  <span className="text-xs uppercase tracking-[0.2em] text-muted font-medium">
                    Everything else
                  </span>
                  <ul className="mt-2 space-y-1">
                    {other.map((task) => (
                      <li
                        key={task.id}
                        className="text-sm"
                      >
                        <Link
                          href={`/tasks?task=${task.id}`}
                          className="text-text hover:text-saffron"
                        >
                          {task.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              </>
            )}
          </ul>
        )}
      </section>
        {data?.insights.length ? (
          <InsightList insights={data.insights} />
        ) : (
          <p className="card-dark rounded-xl p-6">
            No insights available for this context.
          </p>
        )}
      </div>
    </>
  );
}
