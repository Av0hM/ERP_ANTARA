"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

import { TaskWorkspace } from "@/components/tasks/task-workspace";
import { PageHeader } from "@/components/ui/page-header";
import { CreateTaskDialog } from "@/components/tasks/create-task-dialog";
import { useActorProfile } from "@/hooks/use-actor-profile";
import { useShell } from "@/components/layout/app-shell";
import { useTaskControl } from "@/hooks/use-task-control";

export default function TasksPage() {
  const actor = useActorProfile();
  const { data } = useShell();
  const control = useTaskControl([]);
  const params = useSearchParams();
  const [createOpen, setCreateOpen] = useState(params.get("create") === "1");

  if (!actor) {
    return null;
  }

  useEffect(() => {
    setCreateOpen(params.get("create") === "1");
  }, [params]);

  return (
    <main className="space-y-6">
      <PageHeader
        eyebrow="Task Operations"
        title="Subsystem mission board"
        description={
          actor.role +
          " workspace for dependencies, priorities, deadlines, and subsystem ownership across engineering execution."
        }
        actions={
          data.permissions.manageOperations && (
            <CreateTaskDialog
              onCreate={control.createTask}
              isCreating={control.isCreatingTask}
              open={createOpen}
              onOpenChange={setCreateOpen}
            />
          )
        }
      />

      <TaskWorkspace tasks={[]} />
    </main>
  );
}
