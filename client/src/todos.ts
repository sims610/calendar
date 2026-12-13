// The user's to-do lists, saved in localStorage so they work offline.
// They stay on this device: to-dos don't sync to the account.

import { startOfMonth, startOfWeek } from "./dateUtils";

export interface Todo {
  id: string;
  text: string;
  done: boolean;
}

/** How often a list's to-dos are unchecked again. Weeks start on Sunday. */
export type ResetRule = "never" | "daily" | "weekly" | "monthly";

export const RESET_OPTIONS: { value: ResetRule; label: string }[] = [
  { value: "never", label: "Never" },
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week (Sunday)" },
  { value: "monthly", label: "Every month (on the 1st)" },
];

export interface TodoList {
  id: string;
  title: string;
  reset: ResetRule;
  /** The first day of the day, week or month the checkmarks belong to. Missing if it never resets. */
  period?: string;
  todos: Todo[];
}

/** The first day of the day, week or month that `today` is in, going by the list's reset rule. */
export function currentPeriod(reset: ResetRule, today: string): string | undefined {
  switch (reset) {
    case "never":
      return undefined;
    case "daily":
      return today;
    case "weekly":
      return startOfWeek(today);
    case "monthly":
      return startOfMonth(today);
  }
}

/**
 * Unchecks the lists whose day, week or month has ended since they were last used. The app can't
 * run while closed, so this is applied when it's next looked at. Returns the same array if no list
 * was due.
 */
export function applyResets(lists: TodoList[], today: string): TodoList[] {
  let changed = false;
  const updated = lists.map((list) => {
    const period = currentPeriod(list.reset, today);
    // "YYYY-MM-DD" strings sort like dates. A clock set backwards doesn't reset anything.
    if (!period || (list.period && list.period >= period)) {
      return list;
    }
    changed = true;
    return { ...list, period, todos: list.todos.map((todo) => ({ ...todo, done: false })) };
  });
  return changed ? updated : lists;
}

/** One set of lists per user, plus one for when signed out, so people sharing a device keep their own. */
const listsKey = (userId?: string) => `todoLists:${userId ?? ""}`;
export function getTodoLists(userId?: string): TodoList[] {
  try {
    const saved = localStorage.getItem(listsKey(userId));
    return saved ? (JSON.parse(saved) as TodoList[]) : [];
  } catch {
    return [];
  }
}

export function saveTodoLists(userId: string | undefined, lists: TodoList[]) {
  try {
    localStorage.setItem(listsKey(userId), JSON.stringify(lists));
  } catch {
    // Kept for now; the app just won't remember it next time.
  }
}

/** Where the simple version keeps its one list, per user like `listsKey`. */
const todosKey = (userId?: string) => `todos:${userId ?? ""}`;

export function getTodos(userId?: string): Todo[] {
  try {
    const saved = localStorage.getItem(todosKey(userId));
    return saved ? (JSON.parse(saved) as Todo[]) : [];
  } catch {
    return [];
  }
}

export function saveTodos(userId: string | undefined, todos: Todo[]) {
  try {
    localStorage.setItem(todosKey(userId), JSON.stringify(todos));
  } catch {
    // Kept for now; the app just won't remember it next time.
  }
}
