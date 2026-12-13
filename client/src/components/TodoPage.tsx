import { useEffect, useState } from "react";
import type { Account } from "../account";
import { SimpleTodos } from "./SimpleTodos";
import { TodoLists } from "./TodoLists";
import { TodoSurvey } from "./TodoSurvey";
import { TodoWalkthrough } from "./TodoWalkthrough";
import {
  getTriedVersions,
  getTodoVersion,
  hasSeenWalkthrough,
  saveSeenWalkthrough,
  saveTodoVersion,
  TODO_VERSIONS,
} from "../todoTrial";

interface TodoPageProps {
  /** The signed-in account, or null when signed out. */
  account: Account | null;
  onGoToSignIn: () => void;
}

/** The To-do tab while two versions are being tried out, with a walkthrough and a survey. */
export function TodoPage({ account, onGoToSignIn }: TodoPageProps) {
  const [version, setVersion] = useState(getTodoVersion);
  const [showWalkthrough, setShowWalkthrough] = useState(() => !hasSeenWalkthrough());
  const userId = account?.user.id;

  useEffect(() => {
    saveTodoVersion(version);
  }, [version]);

  const closeWalkthrough = () => {
    saveSeenWalkthrough();
    setShowWalkthrough(false);
  };

  // Includes the version showing now, which may not be saved yet.
  const triedBoth = new Set([...getTriedVersions(), version]).size === TODO_VERSIONS.length;

  return (
    <div className="settings todo-page">
      <header className="header">
        <h1 className="header-title">To-do</h1>
        <button type="button" className="todo-help" onClick={() => setShowWalkthrough(true)}>
          How it works
        </button>
      </header>

      <main className="settings-content">
        <div className="todo-switch" role="group" aria-label="To-do version">
          {TODO_VERSIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={version === option.id}
              onClick={() => setVersion(option.id)}
            >
              {option.name}
            </button>
          ))}
        </div>

        {version === "simple" ? <SimpleTodos userId={userId} /> : <TodoLists userId={userId} />}

        {triedBoth && <TodoSurvey account={account} onGoToSignIn={onGoToSignIn} />}
      </main>

      {showWalkthrough && <TodoWalkthrough onClose={closeWalkthrough} />}
    </div>
  );
}
