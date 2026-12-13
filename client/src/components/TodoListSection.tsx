import { useState, type FormEvent } from "react";
import type { ResetRule, Todo, TodoList } from "../todos";
import { CloseIcon, PlusIcon, RepeatIcon } from "./Icons";

const RESET_TEXT: Record<Exclude<ResetRule, "never">, string> = {
  daily: "every day",
  weekly: "every Sunday",
  monthly: "on the 1st of every month",
};

interface TodoListSectionProps {
  list: TodoList;
  onChangeTodos: (change: (todos: Todo[]) => Todo[]) => void;
  /** Opens the list's title and reset settings. */
  onEdit: () => void;
}

/** One list on the To-do page: its title, its to-dos and a box to add another. */
export function TodoListSection({ list, onChangeTodos, onEdit }: TodoListSectionProps) {
  const [text, setText] = useState("");

  const addTodo = (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    const trimmed = text.trim();
    if (trimmed) {
      onChangeTodos((todos) => [...todos, { id: crypto.randomUUID(), text: trimmed, done: false }]);
      setText("");
    }
  };

  const setDone = (id: string, done: boolean) =>
    onChangeTodos((todos) => todos.map((todo) => (todo.id === id ? { ...todo, done } : todo)));

  return (
    <section className="todo-section">
      <div className="todo-section-header">
        <h2 className="account-title">{list.title}</h2>
        <button type="button" className="todo-edit" onClick={onEdit} aria-label={`Edit ${list.title}`}>
          Edit
        </button>
      </div>

      {list.reset !== "never" && (
        <p className="todo-reset">
          <RepeatIcon />
          Resets {RESET_TEXT[list.reset]}
        </p>
      )}

      <ul className="todo-list">
        {list.todos.map((todo) => (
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
              onClick={() => onChangeTodos((todos) => todos.filter((other) => other.id !== todo.id))}
              aria-label={`Delete ${todo.text}`}
            >
              <CloseIcon size={20} />
            </button>
          </li>
        ))}
      </ul>

      <form className="todo-form" onSubmit={addTodo}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a to-do"
          aria-label={`New to-do in ${list.title}`}
          maxLength={200}
        />
        <button type="submit" className="button-primary todo-add" aria-label={`Add to ${list.title}`}>
          <PlusIcon />
        </button>
      </form>
    </section>
  );
}
