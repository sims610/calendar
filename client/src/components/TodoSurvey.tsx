import { useState, type FormEvent } from "react";
import type { Account } from "../account";
import * as api from "../api";
import { hasSentSurvey, saveSentSurvey, TODO_VERSIONS, type TodoVersion } from "../todoTrial";

interface TodoSurveyProps {
  account: Account | null;
  onGoToSignIn: () => void;
}

/** Asks which to-do version the user likes better. Answers arrive with the feature suggestions. */
export function TodoSurvey({ account, onGoToSignIn }: TodoSurveyProps) {
  const [choice, setChoice] = useState<TodoVersion | null>(null);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(() => (account ? hasSentSurvey(account.user.id) : false));

  const handleSubmit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    if (!account || !choice) {
      return;
    }
    setError("");
    setSending(true);
    const name = TODO_VERSIONS.find((option) => option.id === choice)?.name;
    const why = comment.trim();
    try {
      await api.suggestFeature(account.token, `To-do survey: I like ${name} better.${why && `\n${why}`}`);
      saveSentSurvey(account.user.id);
      setSent(true);
    } catch (caught) {
      setError(
        caught instanceof api.ApiError
          ? caught.message
          : "Couldn't reach the server. Check your connection and try again.",
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="settings-section account-card">
      <h2 className="account-title">Which do you like better?</h2>
      {sent ? (
        <p className="settings-placeholder">Thanks, your answer was sent.</p>
      ) : !account ? (
        <>
          <p className="settings-placeholder">Sign in to send your answer.</p>
          <button type="button" className="button-primary account-submit" onClick={onGoToSignIn}>
            Sign in
          </button>
        </>
      ) : (
        <form className="account-form" onSubmit={handleSubmit}>
          <div className="todo-switch" role="group" aria-label="The version you like better">
            {TODO_VERSIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={choice === option.id}
                onClick={() => setChoice(option.id)}
              >
                {option.name}
              </button>
            ))}
          </div>
          <label>
            Why? (optional)
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              // Leaves room for the line that says which version was chosen.
              maxLength={api.MAX_SUGGESTION_LENGTH - 100}
              rows={3}
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="button-primary account-submit" disabled={sending || !choice}>
            {sending ? "Sending…" : "Send"}
          </button>
        </form>
      )}
    </section>
  );
}
