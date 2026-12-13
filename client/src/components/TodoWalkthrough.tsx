import { useState, type ReactNode } from "react";
import { RepeatIcon } from "./Icons";

interface ExampleList {
  title?: string;
  reset?: string;
  todos: { text: string; done?: boolean }[];
}

/** A picture of what a version looks like with some to-dos in it. Nothing in it can be used. */
function Example({ label, lists }: { label: string; lists: ExampleList[] }) {
  return (
    <div className="todo-example" role="img" aria-label={label}>
      {lists.map((list) => (
        <div key={list.title ?? label}>
          {list.title && <strong>{list.title}</strong>}
          {list.reset && (
            <p className="todo-reset">
              <RepeatIcon />
              {list.reset}
            </p>
          )}
          <ul className="todo-list">
            {list.todos.map(({ text, done = false }) => (
              <li key={text} className={done ? "todo-row done" : "todo-row"}>
                <span className="todo-label">
                  <input type="checkbox" checked={done} readOnly tabIndex={-1} />
                  <span className="todo-text">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

const STEPS: { title: string; text: string; picture?: ReactNode }[] = [
  {
    title: "Two ways to do to-dos",
    text: "We're trying out two versions. Switch between Simple and Lists at the top of this page. Each one keeps its own to-dos.",
  },
  {
    title: "Simple",
    text: "One checklist. Type a to-do, tap +, then tick it off when it's done. Tap × to delete it.",
    picture: (
      <Example
        label="Example of the simple checklist"
        lists={[
          {
            todos: [
              { text: "Buy groceries", done: true },
              { text: "Call the dentist" },
              { text: "Return library books" },
            ],
          },
        ]}
      />
    ),
  },
  {
    title: "Lists",
    text: "Tap New list and name it, such as Daily or Future Goals. A list can uncheck itself every day, week or month. Tap Edit to change or delete it.",
    picture: (
      <Example
        label="Example of two named lists, Daily and Future Goals"
        lists={[
          {
            title: "Daily",
            reset: "Resets every day",
            todos: [{ text: "Drink water", done: true }, { text: "Stretch" }],
          },
          { title: "Future Goals", todos: [{ text: "Learn Spanish" }, { text: "Run a 5K" }] },
        ]}
      />
    ),
  },
  {
    title: "Tell us which you like",
    text: "After you've opened both, a short question appears at the bottom of the page.",
  },
];

/** A few steps explaining the two to-do versions. */
export function TodoWalkthrough({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const isLast = step === STEPS.length - 1;

  return (
    <div className="sheet-backdrop walkthrough">
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="walkthrough-title">
        <p className="form-note">
          Step {step + 1} of {STEPS.length}
        </p>
        <h2 id="walkthrough-title">{STEPS[step].title}</h2>
        <p className="shared-event-detail">{STEPS[step].text}</p>
        {STEPS[step].picture}

        <div className="form-buttons">
          {!isLast && (
            <button type="button" className="button-plain" onClick={onClose}>
              Skip
            </button>
          )}
          <span className="spacer" />
          {step > 0 && (
            <button type="button" className="button-plain" onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
          <button
            type="button"
            className="button-primary"
            onClick={() => (isLast ? onClose() : setStep(step + 1))}
          >
            {isLast ? "Got it" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
