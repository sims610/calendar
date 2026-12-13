// Remembers, on this device, how far the user is through trying the two to-do versions.

export type TodoVersion = "simple" | "lists";

export const TODO_VERSIONS: { id: TodoVersion; name: string }[] = [
  { id: "simple", name: "Simple" },
  { id: "lists", name: "Lists" },
];

const VERSION_KEY = "todoVersion";
const TRIED_KEY = "todoTried";
const WALKTHROUGH_KEY = "todoWalkthroughSeen";
const surveyKey = (userId: string) => `todoSurveySent:${userId}`;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The app just won't remember it next time.
  }
}

/** The version last shown, starting with the simple one. */
export function getTodoVersion(): TodoVersion {
  return read(VERSION_KEY) === "lists" ? "lists" : "simple";
}

export function getTriedVersions(): string[] {
  return read(TRIED_KEY)?.split(",") ?? [];
}

/** Also counts the version as tried. */
export function saveTodoVersion(version: TodoVersion) {
  write(VERSION_KEY, version);
  write(TRIED_KEY, [...new Set([...getTriedVersions(), version])].join(","));
}

export const hasSeenWalkthrough = () => read(WALKTHROUGH_KEY) !== null;
export const saveSeenWalkthrough = () => write(WALKTHROUGH_KEY, "yes");

export const hasSentSurvey = (userId: string) => read(surveyKey(userId)) !== null;
export const saveSentSurvey = (userId: string) => write(surveyKey(userId), "yes");
