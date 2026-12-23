"use client";

import { useRef, useState } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor,
  useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { LayoutGroup, motion } from "framer-motion";
import { TaskStatus } from "@antara/contracts";

import { GripVertical } from "lucide-react";

import { Burst } from "@/components/motion/burst";
import { TaskRecord } from "@/lib/task-types";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";

const columns: TaskStatus[] = [
  TaskStatus.BACKLOG,
  TaskStatus.TODO,
  TaskStatus.IN_PROGRESS,
  TaskStatus.BLOCKED,
  TaskStatus.REVIEW,
  TaskStatus.COMPLETED,
  TaskStatus.OVERDUE,
];
const label = (s: TaskStatus) => s.charAt(0) + s.slice(1).toLowerCase().replaceAll("_", " ");

type TaskBoardProps = {
  tasks: TaskRecord[];
  selectedTaskId?: string;
  onSelectTask: (task: TaskRecord) => void;
  onMoveTask: (taskId: string, status: TaskStatus) => void;
};

function Card({ task, selected, burst, onSelect, onBurstDone }: {
  task: TaskRecord; selected: boolean; burst: boolean; onSelect: () => void; onBurstDone: () => void;
}) {
  const movable = !!task.permissions?.canUpdateStatus;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: task.id,
    disabled: !movable,
  });
  return (
    <motion.div layout="position" layoutId={task.id} transition={spring} className="relative">
      <div
        ref={setNodeRef}
        {...listeners}
        className={cn(
          "flex rounded-xl border bg-white/5",
          selected ? "border-saffron bg-saffron/10" : "border-steel/30",
          movable && "cursor-grab",
          isDragging && "opacity-30",
        )}
      >
        <button type="button" onClick={onSelect} className="min-w-0 flex-1 p-4 text-left">
          <span className="text-xs text-saffron">{task.priority.toLowerCase()} priority</span>
          <span className="mt-1 block truncate font-medium">{task.title}</span>
          <span className="mt-2 flex justify-between gap-2 text-xs text-muted">
            <span className="truncate">{task.assigneeName}</span>
            <span className="whitespace-nowrap">{task.deadline}</span>
          </span>
        </button>
        {movable && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            aria-label={`Move ${task.title}`}
            className="flex min-w-11 touch-none items-center justify-center text-muted"
          >
            <GripVertical className="size-4" />
          </button>
        )}
      </div>
      {burst && <Burst onDone={onBurstDone} />}
    </motion.div>
  );
}

function Column({ status, count, children }: { status: TaskStatus; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section
      ref={setNodeRef}
      aria-label={label(status)}
      className={cn(
        "w-64 shrink-0 rounded-[1.25rem] border p-3 transition-colors",
        isOver ? "border-saffron bg-saffron/5" : "border-steel/30 bg-space-panel",
      )}
    >
      <h3 className="mb-3 flex justify-between text-sm font-medium">
        {label(status)} <span className="text-muted">{count}</span>
      </h3>
      <div className="min-h-[200px] space-y-3">{children}</div>
    </section>
  );
}

export function TaskBoard({ tasks, selectedTaskId, onSelectTask, onMoveTask }: TaskBoardProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [burstId, setBurstId] = useState<string | null>(null);
  const celebrated = useRef(new Set<string>());
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const active = tasks.find((t) => t.id === activeId);

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    const task = tasks.find((t) => t.id === active.id);
    const next = over?.id as TaskStatus | undefined;
    // OVERDUE is set by the system, so nobody can drop into it.
    if (!task || !next || next === task.status || next === TaskStatus.OVERDUE) return;
    onMoveTask(task.id, next);
    if (next === TaskStatus.COMPLETED && !celebrated.current.has(task.id)) {
      celebrated.current.add(task.id);
      setBurstId(task.id);
    }
  };

  return (
    <DndContext
      id="task-board"
      sensors={sensors}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={onDragEnd}
    >
      <LayoutGroup>
        <div className="flex min-w-0 gap-4 overflow-x-auto pb-3">
          {columns.map((status) => {
            const inColumn = tasks.filter((t) => t.status === status);
            return (
              <Column key={status} status={status} count={inColumn.length}>
                {inColumn.map((task) => (
                  <Card
                    key={task.id}
                    task={task}
                    selected={task.id === selectedTaskId}
                    burst={task.id === burstId}
                    onSelect={() => onSelectTask(task)}
                    onBurstDone={() => setBurstId(null)}
                  />
                ))}
                {!inColumn.length && <p className="text-xs text-muted">Nothing here</p>}
              </Column>
            );
          })}
        </div>
      </LayoutGroup>
      <DragOverlay dropAnimation={{ duration: 220, easing: "cubic-bezier(.3,1.4,.5,1)" }}>
        {active && (
          <motion.div
            initial={{ scale: 1, rotate: 0 }}
            animate={{ scale: 1.04, rotate: 1.5 }}
            className="rounded-xl border border-saffron bg-space-panel p-4 shadow-modal-overlay"
          >
            <p className="truncate font-medium">{active.title}</p>
          </motion.div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
