import { useState, type FormEvent } from "react";
import { getTodos, saveTodos, type Todo } from "../todos";
import { CloseIcon, PlusIcon } from "./Icons";

interface TodoPageProps {
  /** The signed-in user's id, or undefined when signed out. Each has their own list. */
  userId?: string;
}

/** A simple checklist: add to-dos, tick them off and delete them. */
export function TodoPage({ userId }: TodoPageProps) {
  const [todos, setTodos] = useState(() => getTodos(userId));
  const [text, setText] = useState("");

  const update = (updated: Todo[]) => {
    saveTodos(userId, updated);
    setTodos(updated);
  };

  const addTodo = (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    const trimmed = text.trim();
    if (trimmed) {
      update([...todos, { id: crypto.randomUUID(), text: trimmed, done: false }]);
      setText("");
    }
  };

  const setDone = (id: string, done: boolean) =>
    update(todos.map((todo) => (todo.id === id ? { ...todo, done } : todo)));

  return (
    <div className="settings">
      <header className="header">
        <h1 className="header-title">To-do</h1>
      </header>

      <main className="settings-content">
        <form className="todo-form" onSubmit={addTodo}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Add a to-do"
            aria-label="New to-do"
            maxLength={200}
          />
          <button type="submit" className="button-primary todo-add" aria-label="Add to-do">
            <PlusIcon />
          </button>
        </form>

        {todos.length === 0 ? (
          <p className="settings-placeholder">Nothing to do yet.</p>
        ) : (
          <ul className="todo-list">
            {todos.map((todo) => (
              <li key={todo.id} className={todo.done ? "todo-row done" : "todo-row"}>
                <label className="todo-label">
                  <input
                    type="checkbox"
                    checked={todo.done}
                    onChange={(e) => setDone(todo.id, e.target.checked)}
                  />
                  <span className="todo-text">{todo.text}</span>
                </label>
                <button
                  type="button"
                  className="todo-delete"
                  onClick={() => update(todos.filter((other) => other.id !== todo.id))}
                  aria-label={`Delete ${todo.text}`}
                >
                  <CloseIcon size={20} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
