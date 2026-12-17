interface MigratePromptProps {
  /** How many events and to-do lists were made on this device while signed out. */
  eventCount: number;
  todoListCount: number;
  onAdd: () => void;
  onNotNow: () => void;
}

const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** Offers to move what was made while signed out into the account that just signed in. */
export function MigratePrompt({ eventCount, todoListCount, onAdd, onNotNow }: MigratePromptProps) {
  const found = [
    eventCount > 0 && counted(eventCount, "event"),
    todoListCount > 0 && counted(todoListCount, "to-do list"),
  ]
    .filter(Boolean)
    .join(" and ");

  return (
    <div className="sheet-backdrop" onClick={onNotNow}>
      <div className="sheet" onClick={(clickEvent) => clickEvent.stopPropagation()}>
        <h2>Found {found} on this device</h2>
        <p className="form-note">
          Add them to your account to see them on all your devices. If you don't, they stay on
          this device and show again when you sign out.
        </p>

        <div className="choice-buttons">
          <button type="button" className="button-primary" onClick={onAdd}>
            Add to my account
          </button>
          <button type="button" className="button-plain" onClick={onNotNow}>
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
