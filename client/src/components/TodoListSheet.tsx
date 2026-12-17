import { useState, type FormEvent } from "react";
import { RESET_OPTIONS, type ResetRule, type TodoList } from "../todos";

interface TodoListSheetProps {
  /** The list being edited, or null when making a new one. */
  list: TodoList | null;
  onSave: (title: string, reset: ResetRule) => void;
  onDelete: () => void;
  onClose: () => void;
}

/** A bottom sheet for optionally naming a to-do list and choosing when it resets. */
export function TodoListSheet({ list, onSave, onDelete, onClose }: TodoListSheetProps) {
  const [title, setTitle] = useState(list?.title ?? "");
  const [reset, setReset] = useState<ResetRule>(list?.reset ?? "never");

  const handleSubmit = (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    onSave(title.trim(), reset);
  };

  const handleDelete = () => {
    if (window.confirm("Delete this list and its to-dos?")) {
      onDelete();
    }
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form
        className="sheet"
        onSubmit={handleSubmit}
        onClick={(clickEvent) => clickEvent.stopPropagation()}
      >
        <h2>{list ? "Edit list" : "New list"}</h2>

        <label>
          Title
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Name (optional)"
            maxLength={50}
            autoFocus
          />
        </label>

        <label>
          Reset checkmarks
          <select value={reset} onChange={(e) => setReset(e.target.value as ResetRule)}>
            {RESET_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <div className="form-buttons">
          {list && (
            <button type="button" className="button-danger" onClick={handleDelete}>
              Delete
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="button-plain" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button-primary">
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
