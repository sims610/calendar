import { useCallback, useEffect, useState } from "react";
import { todayKey } from "../dateUtils";
import {
  applyResets,
  currentPeriod,
  getFocusedList,
  listName,
  loadTodoLists,
  saveFocusedList,
  UNTITLED_ID,
  type ResetRule,
  type Todo,
  type TodoList,
} from "../todos";
import { onTodosSynced, saveTodoLists } from "../todoSync";
import { MenuIcon, PlusIcon } from "./Icons";
import { TodoListSection } from "./TodoListSection";
import { TodoListSheet } from "./TodoListSheet";
import { TodoMenu } from "./TodoMenu";

interface TodoPageProps {
  /** The signed-in user's id, or undefined when signed out. Each has their own lists. */
  userId?: string;
  /** Called after a change that should reach the account. */
  onChanged: () => void;
}

/** Shown when there are no lists, so a to-do can be added without making one first. */
const STARTER_LIST: TodoList = { id: UNTITLED_ID, title: "", reset: "never", todos: [] };

/**
 * The To-do tab: every list, or one the user chose to focus on. Lists can be named, and can uncheck
 * themselves every day, week or month.
 */
export function TodoPage({ userId, onChanged }: TodoPageProps) {
  const [lists, setLists] = useState(() => applyResets(loadTodoLists(userId), todayKey()));
  const [focus, setFocus] = useState(() => getFocusedList(userId));
  const [menuOpen, setMenuOpen] = useState(false);
  /** The list being edited, "new" while making one, or null when the sheet is closed. */
  const [editing, setEditing] = useState<TodoList | "new" | null>(null);

  const focused = lists.find((list) => list.id === focus);
  const shown = focused ? [focused] : lists.length > 0 ? lists : [STARTER_LIST];

  const changeFocus = (listId: string | null) => {
    saveFocusedList(userId, listId);
    setFocus(listId);
  };

  /** The saved lists, which syncing or another tab may have changed, with any due resets. */
  const reload = useCallback(() => setLists(applyResets(loadTodoLists(userId), todayKey())), [userId]);

  /**
   * Changes the saved lists. Any reset that's due is applied first, so a change made just after
   * midnight isn't wiped by it.
   */
  const update = (change: (current: TodoList[]) => TodoList[]) => {
    const updated = change(applyResets(loadTodoLists(userId), todayKey()));
    const toUpload = saveTodoLists(userId, updated);
    setLists(updated);
    if (toUpload) {
      onChanged();
    }
  };

  useEffect(() => onTodosSynced(reload), [reload]);

  // Resets while the page is left open overnight, or brought back to the front the next day.
  useEffect(() => {
    const timer = window.setInterval(reload, 30_000);
    document.addEventListener("visibilitychange", reload);
    window.addEventListener("storage", reload);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", reload);
      window.removeEventListener("storage", reload);
    };
  }, [reload]);

  /** The starter list is only saved once something is added to it. */
  const changeTodos = (listId: string, change: (todos: Todo[]) => Todo[]) =>
    update((current) =>
      (current.length > 0 ? current : [STARTER_LIST]).map((list) =>
        list.id === listId ? { ...list, todos: change(list.todos) } : list,
      ),
    );

  const saveList = (title: string, reset: ResetRule) => {
    const period = currentPeriod(reset, todayKey());
    if (editing === "new") {
      const id = crypto.randomUUID();
      update((current) => [...current, { id, title, reset, period, todos: [] }]);
      // Otherwise the new list would be hidden behind the focused one.
      if (focused) {
        changeFocus(id);
      }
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
      if (editing.id === focus) {
        changeFocus(null);
      }
    }
    setEditing(null);
  };

  const newList = () => {
    setMenuOpen(false);
    setEditing("new");
  };

  return (
    <div className="settings todo-page">
      <header className="header">
        <button
          type="button"
          className="todo-menu-button"
          onClick={() => setMenuOpen(true)}
          aria-label="Choose a list"
          aria-expanded={menuOpen}
        >
          <MenuIcon />
        </button>
        <h1 className="header-title">{focused ? listName(focused) : "To-do"}</h1>
      </header>

      <main className="settings-content">
        {shown.map((list) => (
          <TodoListSection
            key={list.id}
            list={list}
            onChangeTodos={(change) => changeTodos(list.id, change)}
            onEdit={lists.length > 0 ? () => setEditing(list) : undefined}
          />
        ))}

        {!focused && (
          <button type="button" className="todo-new-list" onClick={newList}>
            <PlusIcon size={20} />
            New list
          </button>
        )}
      </main>

      {menuOpen && (
        <TodoMenu
          lists={lists}
          focusedId={focused?.id ?? null}
          onFocus={(listId) => {
            changeFocus(listId);
            setMenuOpen(false);
          }}
          onNewList={newList}
          onClose={() => setMenuOpen(false)}
        />
      )}

      {editing && (
        <TodoListSheet
          list={editing === "new" ? null : editing}
          onSave={saveList}
          onDelete={deleteList}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
