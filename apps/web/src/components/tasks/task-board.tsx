"use client";

import { useMemo, useState } from "react";
import { TaskStatus } from "@antara/contracts";
import { TaskRecord } from "@/lib/task-types";

import { GripVertical, ChevronRight } from "lucide-react";

import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDndContext,
  useDraggable,
  useDroppable,
  useSensors,
  useSensor,
} from "@dnd-kit/core";
import { closestCenter } from "@dnd-kit/core";

import { cn } from "@/lib/utils";

const boardColumns: TaskStatus[] = [
  TaskStatus.BACKLOG,
  TaskStatus.TODO,
  TaskStatus.IN_PROGRESS,
  TaskStatus.BLOCKED,
  TaskStatus.REVIEW,
  TaskStatus.COMPLETED,
];

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase())
    .slice(0, 2)
    .join("");
}

function deadlineLabel(deadlineAt?: string, status?: TaskStatus) {
  if (!deadlineAt || status === TaskStatus.COMPLETED) return null;
  const due = new Date(deadlineAt);
  due.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil(
    (due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
  );
  if (diffDays < 0) {
    return { label: "Overdue", className: "text-red-400 bg-red-400/10" };
  }
  if (diffDays <= 3) {
    return { label: `Due in ${diffDays}d`, className: "text-saffron bg-saffron/10" };
  }
  return null;
}

function TaskCard({
  task,
  selectedTaskId,
  onSelectTask,
}: {
  task: TaskRecord;
  selectedTaskId?: string;
  onSelectTask: (task: TaskRecord) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: task.id,
    data: { task },
    disabled: !task.permissions?.canUpdateStatus,
  });

  const selected = selectedTaskId === task.id;
  const dl = deadlineLabel(task.deadlineAt, task.status);

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "min-w-[260px] rounded-xl border p-4 text-left transition",
        selected
          ? "border-saffron bg-saffron/10 ring-2 ring-saffron/20"
          : "border-steel/30 bg-white/5 hover:border-ice/50 hover:bg-white/10",
        isDragging && "opacity-50 ring-2 ring-saffron",
      )}
    >
      {/* Drag activator on grip handle only - not the whole card */}
      <div {...listeners} {...attributes} className="drag-handle">
        <GripVertical size={16} className="text-saffron/50 cursor-grab" />
      </div>

      <div className="mt-3" onClick={() => onSelectTask(task)}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <span className="rounded-full border border-steel/30 px-2 py-1 text-[10px] uppercase tracking-[0.2em] text-saffron flex-shrink-0">
                {task.priority}
              </span>
              {dl && (
                <span
                  className={cn(
                    "rounded-full border px-2 py-1 text-[10px] uppercase tracking-[0.2em] flex-shrink-0",
                    dl.className,
                  )}
                >
                  {dl.label}
                </span>
              )}
            </div>
            <p className="font-medium truncate">{task.title}</p>
            <p className="mt-1 text-sm text-muted line-clamp-2">{task.description}</p>
          </div>
          <ChevronRight className="text-muted flex-shrink-0" size={16} />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {task.tags.map((tag) => (
            <span key={tag} className="rounded-full bg-white/8 px-2 py-1 text-xs text-muted">
              #{tag}
            </span>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between text-xs text-muted">
          <span className="truncate">
            {task.assignedToId ? initials(task.assigneeName) : "—"}
          </span>
          <span className="flex items-center gap-1">
            <span className="size-3.5 rounded-full bg-white/8 border border-white/10" />
            <span className="text-xs">{task.comments.length}</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="size-3.5 rounded-full bg-white/8 border border-white/10" />
            <span className="text-xs">{task.dependencyCount}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

function TaskColumn({
  column,
  tasks,
  selectedTaskId,
  onSelectTask,
}: {
  column: TaskStatus;
  tasks: TaskRecord[];
  selectedTaskId?: string;
  onSelectTask: (task: TaskRecord) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: column,
  });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "min-w-[260px] rounded-[1.25rem] p-4 flex flex-col shrink-0",
        isOver ? "border-saffron bg-saffron/5" : "border-steel/30 bg-white/5",
      )}
    >
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-medium">{column.replaceAll("_", " ")}</h3>
        <span className="metric-chip">{tasks.length}</span>
      </div>

      <div className="space-y-3 min-h-[200px]">
        {tasks.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            selectedTaskId={selectedTaskId}
            onSelectTask={onSelectTask}
          />
        ))}
      </div>
    </div>
  );
}

function OverdueColumn({
  tasks,
  selectedTaskId,
  onSelectTask,
}: {
  tasks: TaskRecord[];
  selectedTaskId?: string;
  onSelectTask: (task: TaskRecord) => void;
}) {
  return (
    <div className="min-w-[260px] rounded-[1.25rem] p-4 flex flex-col shrink-0 border-steel/30 bg-white/5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-medium">Overdue</h3>
        <span className="metric-chip">{tasks.length}</span>
      </div>

      <div className="space-y-3 min-h-[200px]">
        {tasks.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            selectedTaskId={selectedTaskId}
            onSelectTask={onSelectTask}
          />
        ))}
      </div>
    </div>
  );
}

type TaskBoardProps = {
  tasks: TaskRecord[];
  selectedTaskId?: string;
  onSelectTask: (task: TaskRecord) => void;
  onMoveTask: (taskId: string, status: TaskStatus) => void;
};

export function TaskBoard({
  tasks,
  selectedTaskId,
  onSelectTask,
  onMoveTask,
}: TaskBoardProps) {
  const { active } = useDndContext();
  const overdueTasks = useMemo(
    () => tasks.filter((task) => task.status === TaskStatus.OVERDUE),
    [tasks],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 5 },
    }),
    useSensor(KeyboardSensor),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active: activeDrag, over } = event;
    if (!over) return;

    const taskId = activeDrag.id as string;
    const newStatus = over.id as TaskStatus;

    if (taskId !== newStatus && boardColumns.includes(newStatus)) {
      onMoveTask(taskId, newStatus);
    }
  };

  const activeTask = (active?.data as { task?: TaskRecord })?.task;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <div className="overflow-x-auto pb-2">
        <div className="inline-flex gap-4 min-w-full">
          {overdueTasks.length > 0 && (
            <OverdueColumn
              tasks={overdueTasks}
              selectedTaskId={selectedTaskId}
              onSelectTask={onSelectTask}
            />
          )}
          {boardColumns.map((column) => {
            const columnTasks = tasks.filter((t) => t.status === column);
            return (
              <TaskColumn
                key={column}
                column={column}
                tasks={columnTasks}
                selectedTaskId={selectedTaskId}
                onSelectTask={onSelectTask}
              />
            );
          })}
        </div>
      </div>

      {activeTask && (
        <DragOverlay>
          <TaskCard
            task={activeTask}
            selectedTaskId={selectedTaskId}
            onSelectTask={onSelectTask}
          />
        </DragOverlay>
      )}
    </DndContext>
  );
}
