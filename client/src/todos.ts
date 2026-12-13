// The user's to-do list, saved in localStorage so it works offline.
// It stays on this device: to-dos don't sync to the account.

export interface Todo {
  id: string;
  text: string;
  done: boolean;
}

/** One list per user, plus one for when signed out, so people sharing a device keep their own. */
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
