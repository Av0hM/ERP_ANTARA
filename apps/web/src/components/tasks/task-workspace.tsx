"use client";
import * as Dialog from "@radix-ui/react-dialog";
import dynamic from "next/dynamic";
import { OperationFeedback } from "@/components/ui/operation-feedback";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { useUrlChoice } from "@/hooks/use-url-choice";
import { fetchDependencyGraph } from "@/lib/task-api";
import { DependencyGraphResponse } from "@/lib/task-api";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, TimerReset, Users, X, Radar, BellRing, GitBranch } from "lucide-react";
import { TaskCard, TaskPriority, TaskStatus } from "@antara/contracts";

import { useActorProfile } from "@/hooks/use-actor-profile";
import { useTaskControl } from "@/hooks/use-task-control";
import { useSubsystemCatalog } from "@/hooks/use-operations";
import { TaskRecord } from "@/lib/task-types";

import { TaskBoard } from "./task-board";
import { TaskDetailPanel } from "./task-detail-panel";

const priorities = [
  "ALL",
  TaskPriority.LOW,
  TaskPriority.MEDIUM,
  TaskPriority.HIGH,
  TaskPriority.CRITICAL,
] as const;

const DependencyGraphLazy = dynamic(
  async () => {
    const mod = await import("./task-dependency-graph");
    return mod.DependencyGraph;
  },
  {
    loading: () => <div className="h-[600px] flex items-center justify-center text-muted">Loading graph…</div>,
    ssr: false,
  },
);

type TaskWorkspaceProps = {
  tasks: TaskRecord[];
};

export function TaskWorkspace({ tasks }: TaskWorkspaceProps) {
  const { data: subsystemData = [] } = useSubsystemCatalog();
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useUrlChoice("priority", priorities, "ALL");
  const [subsystem, setSubsystem] = useUrlChoice(
    "subsystem",
    ["ALL", ...subsystemData.map((item) => item.id)],
    "ALL",
  );
  const [myTasks, setMyTasks] = useUrlChoice("myTasks", ["true"], "false");
  const [view, setView] = useUrlChoice("view", ["board", "graph"], "board");
  const [activityOpen, setActivityOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTaskId, setDetailTaskId] = useState<string | undefined>(
    undefined,
  );

  // Comment drafts persisted per task while drawer is open/closed
  const draftsRef = useRef<Map<string, string>>(new Map());
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement;
      if (event.key !== "/" || el.closest("input, textarea, select, [role=dialog]")) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const control = useTaskControl(tasks);
  const actor = useActorProfile();
  const accessToken = actor?.accessToken;

  // Graph data (fetched only while view=graph)
  const [graphData, setGraphData] = useState<DependencyGraphResponse | null>(
    null,
  );
  const [graphError, setGraphError] = useState<unknown>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const taskId = params.get("task") || undefined;
    setDetailTaskId(taskId);
    setDetailOpen(Boolean(taskId));
  }, []);

  useEffect(() => {
    if (detailOpen && detailTaskId) {
      const params = new URLSearchParams(window.location.search);
      params.set("task", detailTaskId);
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}?${params.toString()}`,
      );
    } else if (!detailOpen) {
      const params = new URLSearchParams(window.location.search);
      if (params.has("task")) {
        params.delete("task");
        window.history.replaceState(
          {},
          "",
          `${window.location.pathname}?${params.toString()}`,
        );
      }
    }
  }, [detailOpen, detailTaskId]);

  // Fetch dependency graph when view=graph and subsystem filter changes
  useEffect(() => {
    if (view !== "graph" || !accessToken) return;
    setGraphError(null);
    setGraphData(null);
    fetchDependencyGraph(accessToken, subsystem === "ALL" ? undefined : subsystem)
      .then((data) => setGraphData(data))
      .catch((error) => {
        setGraphError(error);
        setGraphData(null);
      });
  }, [view, subsystem, accessToken]);

  const myTaskFilter = myTasks === "true";
  const actorId = actor?.id;

  const filteredTasks = useMemo(() => {
    return control.tasks.filter((task) => {
      if (myTaskFilter && task.assignedToId !== actorId) return false;

      const matchesQuery =
        query.length === 0 ||
        task.title.toLowerCase().includes(query.toLowerCase()) ||
        task.description.toLowerCase().includes(query.toLowerCase()) ||
        task.tags.some((tag) =>
          tag.toLowerCase().includes(query.toLowerCase()),
        );

      const matchesPriority = priority === "ALL" || task.priority === priority;
      const matchesSubsystem =
        subsystem === "ALL" || task.subsystemId === subsystem;

      return matchesQuery && matchesPriority && matchesSubsystem;
    });
  }, [control.tasks, priority, query, subsystem, myTaskFilter, actorId]);

  const visibleTaskCount = filteredTasks.length;
  const inProgressCount = filteredTasks.filter(
    (t) => t.status === TaskStatus.IN_PROGRESS,
  ).length;
  const collaboratorCount = new Set(
    filteredTasks
      .filter((t) => t.assignedToId && t.assignedToId !== "Unassigned")
      .map((t) => t.assignedToId),
  ).size;

  if (control.error)
    return (
      <OperationFeedback
        state="error"
        error={control.error}
        onRetry={control.retry}
        page="Tasks"
      />
    );
  if (control.isLoading)
    return (
      <OperationFeedback
        state="loading"
        message="Loading tasks in your current access scope…"
      />
    );

  const clearFilters = () => {
    setQuery("");
    setPriority("ALL");
    setSubsystem("ALL");
    setMyTasks("false");
  };

  const handleTaskSelect = (task: TaskRecord) => {
    setDetailTaskId(task.id);
    setDetailOpen(true);
  };

  const handleDetailClose = () => {
    setDetailOpen(false);
    setDetailTaskId(undefined);
  };

  const graphEdges = graphData?.edges ?? [];
  const graphNodes = graphData?.nodes ?? [];
  const hasGraphData = graphData !== null;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3 rounded-xl border border-steel/30 bg-white/5 px-4 py-3">
          <Search className="size-4 text-muted" />
          <input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search tasks, dependencies, tags... (press /)"
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted"
          />
        </div>

        <select
          aria-label="Task priority filter"
          value={priority}
          onChange={(event) =>
            setPriority(event.target.value as (typeof priorities)[number])
          }
          className="input-field"
        >
          {priorities.map((option) => (
            <option
              key={option}
              value={option}
              className="bg-panel text-text"
            >
              {option}
            </option>
          ))}
        </select>

        <select
          aria-label="Task subsystem filter"
          value={subsystem}
          onChange={(event) => setSubsystem(event.target.value)}
          className="input-field"
        >
          <option value="ALL">All readable subsystems</option>
          {subsystemData.map((item) => (
            <option
              key={item.id}
              value={item.id}
              className="bg-panel text-text"
            >
              {item.name}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={myTasks === "true"}
            onChange={() =>
              setMyTasks(myTasks === "true" ? "false" : "true")
            }
            className="rounded border-steel/30 bg-white/5 text-saffron focus:ring-saffron"
          />
          <span className="text-xs font-medium text-muted">My tasks</span>
        </label>

        <button
          type="button"
          onClick={clearFilters}
          disabled={
            query === "" &&
            priority === "ALL" &&
            subsystem === "ALL" &&
            myTasks === "false"
          }
          className="text-xs underline underline-offset-4 hover:text-text disabled:opacity-50"
        >
          Clear filters
        </button>

        <div className="flex items-center gap-2">
          {/* Board | Graph switch */}
          <div className="rounded-lg border border-steel/30 bg-white/5 overflow-hidden">
            <button
              type="button"
              onClick={() => setView("board")}
              className={cn(
                "px-3 py-1.5 text-xs transition",
                view === "board"
                  ? "bg-saffron/10 text-text border-saffron/40"
                  : "text-muted hover:bg-white/10",
              )}
            >
              Board
            </button>
            <button
              type="button"
              onClick={() => setView("graph")}
              className={cn(
                "px-3 py-1.5 text-xs transition",
                view === "graph"
                  ? "bg-saffron/10 text-text border-saffron/40"
                  : "text-muted hover:bg-white/10",
              )}
            >
              Graph
            </button>
          </div>

          {/* Presence avatar row */}
          <div className="flex items-center gap-1">
            {control.presence.slice(0, 5).map((person) => (
              <div
                key={person.socketId}
                className="size-6 shrink-0 rounded-full border border-white/10 bg-white/5 flex items-center justify-center overflow-hidden"
              >
                <img
                  src={`https://ui-avatars.com/api/?name=${encodeURIComponent(person.name)}&background=random`}
                  alt={person.name}
                  className="size-full"
                  loading="lazy"
                  decoding="async"
                />
                <span className="size-1.5 absolute bottom-0 right-0 rounded-full bg-saffron border border-white/2" />
              </div>
            ))}
            {control.presence.length > 5 && (
              <div className="size-6 shrink-0 rounded-full border border-white/10 bg-white/5 flex items-center justify-center text-[10px] text-muted">
                +{control.presence.length - 5}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setActivityOpen(true)}
            className="flex items-center gap-2 rounded-xl border border-steel/30 bg-white/5 px-3 py-2 text-xs text-muted hover:bg-white/10"
          >
            <Radar className="size-4" />
            Activity
          </button>
        </div>
      </div>

      {/* Count chips */}
      <div className="flex gap-2">
        <span className="px-2.5 py-1 rounded-full border border-steel/30 bg-white/5 text-xs text-muted">
          {visibleTaskCount} visible
        </span>
        <span className="px-2.5 py-1 rounded-full border border-steel/30 bg-white/5 text-xs text-muted">
          {inProgressCount} in progress
        </span>
        <span className="px-2.5 py-1 rounded-full border border-steel/30 bg-white/5 text-xs text-muted">
          {collaboratorCount} collaborators
        </span>
      </div>

      {control.tasks.length === 0 ? (
        <EmptyState
          icon={TimerReset}
          title="No tasks yet"
          description="Tasks will appear here when your team adds work."
        />
      ) : null}

      {view === "graph" ? (
        <div className="space-y-3">
          {graphError ? (
            <OperationFeedback
              state="error"
              error={graphError}
              page="Tasks"
            />
          ) : !hasGraphData ? (
            <div className="h-[600px] flex items-center justify-center text-muted">
              Loading graph…
            </div>
          ) : graphEdges.length === 0 ? (
            <EmptyState
              icon={GitBranch}
              title="No dependencies yet"
              description="Tasks in this view have no dependency relationships."
            />
          ) : (
            <DependencyGraphLazy
              nodes={graphNodes}
              edges={graphEdges}
              criticalPath={graphData.criticalPath}
              onNodeClick={(taskId) => {
                setDetailTaskId(taskId);
                setDetailOpen(true);
              }}
            />
          )}
        </div>
      ) : (
        <TaskBoard
          tasks={filteredTasks}
          selectedTaskId={detailTaskId}
          onSelectTask={handleTaskSelect}
          onMoveTask={control.updateStatus}
        />
      )}

      {/* Task detail drawer */}
      <Dialog.Root
        open={detailOpen}
        onOpenChange={(open) => {
          if (!open) handleDetailClose();
          else setDetailOpen(true);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/40 backdrop-blur-sm" />
          <Dialog.Content
            className={`fixed right-0 top-0 h-full w-full max-w-md z-[90] border-l border-steel/30 bg-slate-950 shadow-2xl flex flex-col ${!detailOpen ? "translate-x-full" : ""}`}
            aria-label="Task detail"
          >
            <div className="flex items-center justify-between p-4 border-b border-steel/20 bg-slate-950/50">
              <h2 className="text-sm font-semibold text-text">Task Detail</h2>
              <button
                type="button"
                onClick={handleDetailClose}
                className="rounded-lg p-2 text-muted hover:bg-white/10"
                aria-label="Close task detail"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {detailTaskId ? (
                <TaskDetailPanel
                  key={detailTaskId}
                  task={control.tasks.find((t) => t.id === detailTaskId)}
                  typing={control.typing}
                  onStatusChange={control.updateStatus}
                  onCommentSubmit={control.addComment}
                  onTyping={control.emitTyping}
                  isMutating={
                    control.isUpdatingStatus || control.isAddingComment
                  }
                  draftsRef={draftsRef}
                />
              ) : null}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Activity drawer */}
      <Dialog.Root
        open={activityOpen}
        onOpenChange={setActivityOpen}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/40 backdrop-blur-sm" />
          <Dialog.Content
            className={`fixed right-0 top-0 h-full w-full max-w-md z-[90] border-l border-steel/30 bg-slate-950 shadow-2xl flex flex-col ${!activityOpen ? "translate-x-full" : ""}`}
            aria-label="Activity feed"
          >
            <div className="flex items-center justify-between p-4 border-b border-steel/20 bg-slate-950/50">
              <h2 className="text-sm font-semibold text-text">Activity</h2>
              <button
                type="button"
                onClick={() => setActivityOpen(false)}
                className="rounded-lg p-2 text-muted hover:bg-white/10"
                aria-label="Close activity"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {control.activity.length === 0 ? (
                <p className="text-sm text-muted">
                  No recent activity yet.
                </p>
              ) : (
                control.activity.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-xl border border-steel/30 bg-white/5 p-4"
                  >
                    <div className="flex items-center gap-2 text-saffron">
                      <BellRing className="size-4" />
                      <span className="text-xs uppercase tracking-[0.2em]">
                        {item.type}
                      </span>
                    </div>
                    <p className="mt-3 font-medium">{item.title}</p>
                    <p className="mt-2 text-sm text-muted">{item.description}</p>
                    <p className="mt-3 text-xs text-muted">
                      {new Date(item.timestamp).toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </p>
                  </article>
                ))
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
