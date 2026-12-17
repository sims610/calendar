import { listName, type TodoList } from "../todos";
import { CloseIcon, PlusIcon } from "./Icons";

interface TodoMenuProps {
  lists: TodoList[];
  /** The list being shown on its own, or null when showing them all. */
  focusedId: string | null;
  onFocus: (listId: string | null) => void;
  onNewList: () => void;
  onClose: () => void;
}

/** A side drawer for showing every to-do list or just one, and for making a new one. */
export function TodoMenu({ lists, focusedId, onFocus, onNewList, onClose }: TodoMenuProps) {
  return (
    <div className="sheet-backdrop todo-menu-backdrop" onClick={onClose}>
      <nav
        className="todo-menu"
        aria-label="To-do lists"
        onClick={(clickEvent) => clickEvent.stopPropagation()}
      >
        <div className="todo-menu-header">
          <h2>Lists</h2>
          <button type="button" className="todo-delete" onClick={onClose} aria-label="Close menu">
            <CloseIcon />
          </button>
        </div>

        <button
          type="button"
          className="todo-menu-item"
          aria-current={focusedId === null}
          onClick={() => onFocus(null)}
        >
          All lists
        </button>

        {lists.map((list) => {
          const open = list.todos.filter((todo) => !todo.done).length;
          return (
            <button
              key={list.id}
              type="button"
              className="todo-menu-item"
              aria-current={focusedId === list.id}
              onClick={() => onFocus(list.id)}
            >
              <span>{listName(list)}</span>
              <span className="todo-menu-count" aria-label={`${open} to do`}>
                {open}
              </span>
            </button>
          );
        })}

        <button type="button" className="todo-new-list" onClick={onNewList}>
          <PlusIcon size={20} />
          New list
        </button>
      </nav>
    </div>
  );
}
