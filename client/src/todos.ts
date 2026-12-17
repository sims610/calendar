// The user's to-do lists, saved in localStorage so they work offline. This is the working copy:
// todoSync.ts keeps it the same as the signed-in account in the background.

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

/** The list for to-dos added without naming one. */
export const UNTITLED_ID = "untitled";

export const listName = (list: TodoList) => list.title || "To-do";

/** One set of lists per user, plus one for when signed out, so people sharing a device keep their own. */
const listsKey = (userId?: string) => `todoLists:${userId ?? ""}`;

/**
 * Where the old simple version kept its one checklist. It's only ever read, so nothing saved
 * there is lost.
 */
const simpleKey = (userId?: string) => `todos:${userId ?? ""}`;

/** The ids of the simple to-dos already copied into the lists. */
const importedKey = (userId?: string) => `todosImported:${userId ?? ""}`;

export function readJson<T>(key: string): T | null {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : null;
  } catch {
    return null;
  }
}

const readArray = <T>(key: string): T[] => readJson<T[]>(key) ?? [];

/** False if it couldn't be saved. */
export function write(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    // Kept for now; the app just won't remember it next time.
    return false;
  }
}

/** Saves the lists as they are. For changes the user makes, use saveTodoLists in todoSync.ts. */
export const writeTodoLists = (userId: string | undefined, lists: TodoList[]) =>
  write(listsKey(userId), JSON.stringify(lists));

/**
 * The user's lists. To-dos from the old simple version are first copied into the untitled list.
 * Each is copied only once, so one that's deleted afterwards doesn't come back.
 */
export function loadTodoLists(userId?: string): TodoList[] {
  const lists = readArray<TodoList>(listsKey(userId));
  const imported = new Set(readArray<string>(importedKey(userId)));
  const fresh = readArray<Todo>(simpleKey(userId)).filter((todo) => !imported.has(todo.id));
  if (fresh.length === 0) {
    return lists;
  }

  const present = new Set(lists.flatMap((list) => list.todos.map((todo) => todo.id)));
  const missing = fresh.filter((todo) => !present.has(todo.id));
  let merged = lists;
  if (missing.length > 0) {
    merged = lists.some((list) => list.id === UNTITLED_ID)
      ? lists.map((list) =>
          list.id === UNTITLED_ID ? { ...list, todos: [...list.todos, ...missing] } : list,
        )
      : [...lists, { id: UNTITLED_ID, title: "", reset: "never", todos: missing }];
  }

  // Only marked as copied once the copy is safely saved.
  if (writeTodoLists(userId, merged)) {
    write(importedKey(userId), JSON.stringify([...imported, ...fresh.map((todo) => todo.id)]));
  }
  return merged;
}

/** The list the page is focused on, or null when it shows them all. */
const focusKey = (userId?: string) => `todoFocus:${userId ?? ""}`;

export function getFocusedList(userId?: string): string | null {
  try {
    return localStorage.getItem(focusKey(userId)) || null;
  } catch {
    return null;
  }
}

export const saveFocusedList = (userId: string | undefined, listId: string | null) =>
  write(focusKey(userId), listId ?? "");
