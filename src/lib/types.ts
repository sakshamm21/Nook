export type Priority = 0 | 1 | 2 | 3;
export type TaskStatus = "todo" | "done" | "dropped";

export interface Subtask {
  id: number;
  taskId: number;
  title: string;
  done: boolean;
  sort: number;
}

export interface Task {
  id: number;
  title: string;
  notes: string;
  listId: number | null;
  status: TaskStatus;
  priority: Priority;
  dueAt: number | null;
  dueHasTime: boolean;
  remindAt: number | null;
  reminded: boolean;
  /** "daily" | "weekdays" | "weekly" | "monthly" | "every:<N>" (days) */
  recurrence: string | null;
  isTop3: boolean;
  top3Date: string | null;
  sort: number;
  createdAt: number;
  completedAt: number | null;
  updatedAt: number;
  tags: string[];
  subtasks: Subtask[];
}

export interface TaskList {
  id: number;
  name: string;
  color: string;
  icon: string;
  sort: number;
}

export interface FocusSession {
  id: number;
  taskId: number | null;
  startedAt: number;
  durationSec: number;
  completed: boolean;
}

export interface NewTask {
  title: string;
  notes?: string;
  listId?: number | null;
  priority?: Priority;
  dueAt?: number | null;
  dueHasTime?: boolean;
  remindAt?: number | null;
  recurrence?: string | null;
  tags?: string[];
}

export type Settings = Record<string, string>;
