import { apiFetch, apiJson, checkApiResponse } from "./http-error";
import { TaskCard, TaskPriority, TaskStatus } from "@antara/contracts";

import {
  ActivityFeedRecord,
  CommentMutationInput,
  CreateTaskInput,
  StatusMutationInput,
  TaskCommentRecord,
  TaskRecord,
} from "./task-types";

type ApiTask = {
  permissions?: { canManage: boolean; canUpdateStatus: boolean };
  id: string;
  title: string;
  description: string;
  priority: TaskCard["priority"];
  status: TaskCard["status"];
  deadline: string;
  deadlineAt?: string;
  estimatedHours: number | string;
  tags: string[];
  dependencyIds?: string[];
  assignedToId?: string | null;
  assignedById?: string;
  subsystemId?: string;
  assignedTo?: { id: string; name: string; avatarUrl?: string | null } | null;
  assignedBy?: { id: string; name: string } | null;
  subsystem?: { id: string; name: TaskCard["subsystem"] } | null;
  comments?: Array<{
    id: string;
    content: string;
    createdAt: string;
    author?: { name: string } | null;
  }>;
};

const baseUrl =
  process.env.NEXT_PUBLIC_API_URL ??
  process.env.API_URL ??
  "http://localhost:4000/api";

function mapTask(task: ApiTask): TaskRecord {
  return {
    id: task.id,
    permissions: task.permissions,
    title: task.title,
    description: task.description,
    priority: task.priority,
    status: task.status,
    subsystem: task.subsystem?.name ?? "Software",
    assigneeName: task.assignedTo?.name ?? "Unassigned",
    assigneeAvatar: task.assignedTo?.avatarUrl ?? undefined,
    estimatedHours: Number(task.estimatedHours ?? 0),
    dependencyCount: task.dependencyIds?.length ?? 0,
    tags: task.tags ?? [],
    deadline: new Date(task.deadline).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
    deadlineAt: task.deadlineAt ?? task.deadline,
    assignedToId: task.assignedTo?.id ?? task.assignedToId ?? undefined,
    assignedById: task.assignedBy?.id ?? task.assignedById ?? undefined,
    subsystemId: task.subsystem?.id ?? task.subsystemId,
    comments: (task.comments ?? []).map((comment): TaskCommentRecord => ({
      id: comment.id,
      content: comment.content,
      createdAt: comment.createdAt,
      authorName: comment.author?.name ?? "Mission Member",
    })),
  };
}

async function request<T>(
  path: string,
  init?: RequestInit,
  accessToken?: string,
): Promise<T> {
  const response = await apiFetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(init?.headers ?? {}),
    },
  });

  await checkApiResponse(response, [
    "title",
    "description",
    "deadline",
    "startsAt",
    "endsAt",
    "content",
  ]);

  return apiJson<T>(response);
}

export async function fetchTasks(accessToken?: string): Promise<TaskRecord[]> {
  try {
    const tasks = await request<ApiTask[]>("/tasks", undefined, accessToken);
    return tasks.map(mapTask);
  } catch (error) {
    throw error;
  }
}

export async function fetchActivityFeed(
  accessToken?: string,
): Promise<ActivityFeedRecord[]> {
  try {
    return await request<ActivityFeedRecord[]>(
      "/tasks/activity",
      undefined,
      accessToken,
    );
  } catch (error) {
    throw error;
  }
}

export async function updateTaskStatus(
  input: StatusMutationInput,
  accessToken?: string,
): Promise<{ taskId: string; status: TaskRecord["status"] }> {
  try {
    const task = await request<ApiTask>(
      `/tasks/${input.taskId}/status`,
      {
        method: "PATCH",
        body: JSON.stringify({ status: input.status }),
      },
      accessToken,
    );

    return {
      taskId: task.id,
      status: task.status,
    };
  } catch (error) {
    throw error;
  }
}

export async function addTaskComment(
  input: CommentMutationInput,
  accessToken?: string,
): Promise<TaskCommentRecord> {
  try {
    const comment = await request<{
      id: string;
      content: string;
      createdAt: string;
      author?: { name: string } | null;
    }>(
      `/tasks/${input.taskId}/comments`,
      {
        method: "POST",
        body: JSON.stringify({
          content: input.content,
        }),
      },
      accessToken,
    );

    return {
      id: comment.id,
      content: comment.content,
      createdAt: comment.createdAt,
      authorName: comment.author?.name ?? "Mission Member",
    };
  } catch (error) {
    throw error;
  }
}

export async function createTask(
  input: CreateTaskInput,
  actorId: string,
  accessToken?: string,
): Promise<TaskRecord> {
  try {
    const task = await request<ApiTask>(
      "/tasks",
      {
        method: "POST",
        body: JSON.stringify({
          title: input.title,
          description: input.description,
          priority: input.priority,
          status: "TODO",
          subsystemId: input.subsystemId,
          assignedToId: input.assignedToId,
          estimatedHours: input.estimatedHours,
          deadline: input.deadline,
          tags: input.tags,
          dependencyIds: [],
        }),
      },
      accessToken,
    );

    return mapTask(task);
  } catch (error) {
    throw error;
  }
}

export async function updateTaskAssignee(
  taskId: string,
  assignedToId: string | null,
  accessToken?: string,
) {
  return request<ApiTask>(
    `/tasks/${taskId}/assign`,
    {
      method: "PATCH",
      body: JSON.stringify({ assignedToId }),
    },
    accessToken,
  );
}

export interface DependencyGraphNode {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  subsystem: string;
  assignee: { id: string; name: string } | null;
  isCriticalPath: boolean;
}

export interface DependencyGraphEdge {
  from: string;
  to: string;
  type: "blocks" | "relates";
}

export interface DependencyGraphResponse {
  nodes: DependencyGraphNode[];
  edges: DependencyGraphEdge[];
  criticalPath: string[];
}

export async function fetchDependencyGraph(
  accessToken?: string,
  subsystemId?: string,
): Promise<DependencyGraphResponse> {
  const url = new URL("/tasks/dependency-graph", baseUrl);
  if (subsystemId) url.searchParams.set("subsystemId", subsystemId);
  try {
    return await request<DependencyGraphResponse>(
      url.pathname + url.search,
      undefined,
      accessToken,
    );
  } catch (error) {
    throw error;
  }
}
