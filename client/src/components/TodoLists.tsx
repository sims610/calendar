import { useCallback, useEffect, useState } from "react";
import { todayKey } from "../dateUtils";
import { applyResets, currentPeriod, getTodoLists, saveTodoLists, type ResetRule, type TodoList } from "../todos";
import { PlusIcon } from "./Icons";
import { TodoListSection } from "./TodoListSection";
import { TodoListSheet } from "./TodoListSheet";

interface TodoListsProps {
  /** The signed-in user's id, or undefined when signed out. Each has their own lists. */
  userId?: string;
}

/** To-do lists the user names, each optionally unchecking itself every day, week or month. */
export function TodoLists({ userId }: TodoListsProps) {
  const [lists, setLists] = useState(() => applyResets(getTodoLists(userId), todayKey()));
  /** The list being edited, "new" while making one, or null when the sheet is closed. */
  const [editing, setEditing] = useState<TodoList | "new" | null>(null);

  useEffect(() => {
    saveTodoLists(userId, lists);
  }, [userId, lists]);

  /** Applies any reset that's due first, so a change made just after midnight isn't wiped by it. */
  const update = useCallback((change: (current: TodoList[]) => TodoList[]) => {
    setLists((current) => change(applyResets(current, todayKey())));
  }, []);

  // Resets while the page is left open overnight, or brought back to the front the next day.
  useEffect(() => {
    const reset = () => update((current) => current);
    const timer = window.setInterval(reset, 30_000);
    document.addEventListener("visibilitychange", reset);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", reset);
    };
  }, [update]);

  const saveList = (title: string, reset: ResetRule) => {
    const period = currentPeriod(reset, todayKey());
    if (editing === "new") {
      update((current) => [...current, { id: crypto.randomUUID(), title, reset, period, todos: [] }]);
    } else if (editing) {
      update((current) =>
        current.map((list) =>
          list.id !== editing.id
            ? list
            : // A new schedule counts from now, so changing it doesn't uncheck anything straight away.
              { ...list, title, reset, period: reset === list.reset ? list.period : period },
        ),
      );
    }
    setEditing(null);
  };

  const deleteList = () => {
    if (editing && editing !== "new") {
      update((current) => current.filter((list) => list.id !== editing.id));
    }
    setEditing(null);
  };

  return (
    <>
        {lists.length === 0 && (
          <p className="settings-placeholder">Make a list, such as Daily or Future Goals.</p>
        )}

        {lists.map((list) => (
          <TodoListSection
            key={list.id}
            list={list}
            onChangeTodos={(change) =>
              update((current) =>
                current.map((other) =>
                  other.id === list.id ? { ...other, todos: change(other.todos) } : other,
                ),
              )
            }
            onEdit={() => setEditing(list)}
          />
        ))}

        <button type="button" className="todo-new-list" onClick={() => setEditing("new")}>
          <PlusIcon size={20} />
          New list
        </button>

      {editing && (
        <TodoListSheet
          list={editing === "new" ? null : editing}
          onSave={saveList}
          onDelete={deleteList}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
