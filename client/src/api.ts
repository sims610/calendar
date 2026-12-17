// Talks to the server. CI sets VITE_API_URL to the deployed one when it builds the site;
// everywhere else (`npm run dev`, `npm run build` + `npm run preview`) uses a local server.

import type { Account, User } from "./account";
import type { ResetRule } from "./todos";
import type { CalendarEvent } from "./types";

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3000").replace(/\/$/, "");

/** An event as the server stores it: no device-only fields. */
export type SyncedEvent = Omit<CalendarEvent, "id" | "ownerUserId" | "dirty">;

export interface SyncResult {
  /** The user's events that changed on the server since the cursor sent. */
  events: SyncedEvent[];
  /** Send this as `since` next time. Null while the user has no events. */
  cursor: string | null;
}

/** A request the server answered with an error, like a wrong password. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  // fetch only throws when the server can't be reached, e.g. offline.
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(response.status, result.message ?? "Something went wrong.");
  }
  return result as T;
}

export function register(name: string, email: string, password: string): Promise<Account> {
  return request("POST", "/api/auth", { name, email, password });
}

export function signIn(email: string, password: string): Promise<Account> {
  return request("PUT", "/api/auth", { email, password });
}

export async function signOut(token: string): Promise<void> {
  await request("DELETE", "/api/auth", undefined, token);
}

/** The account details to change. Changing the email or password needs `currentPassword`. */
export interface ProfileChanges {
  name?: string;
  email?: string;
  password?: string;
  currentPassword?: string;
}

/** Saves changes to the signed-in user's details and returns them as saved. */
export async function updateProfile(token: string, changes: ProfileChanges): Promise<User> {
  const { user } = await request<{ user: User }>("PUT", "/api/user", changes, token);
  return user;
}

export function syncEvents(token: string, events: SyncedEvent[], since: string | null): Promise<SyncResult> {
  return request("POST", "/api/event/sync", { events, since }, token);
}

/** What every to-do list and to-do carries between devices. */
interface SyncedTodoRecord {
  id: string;
  position: number;
  updatedAt: number;
  deleted: boolean;
}

export interface SyncedTodoList extends SyncedTodoRecord {
  title: string;
  reset: ResetRule;
}

export interface SyncedTodo extends SyncedTodoRecord {
  listId: string;
  text: string;
  done: boolean;
  /** The day, week or month the checkmark was made in, for lists that reset. */
  period: string | null;
}

export interface TodoSyncResult {
  lists: SyncedTodoList[];
  todos: SyncedTodo[];
  cursor: string | null;
}

export function syncTodos(
  token: string,
  lists: SyncedTodoList[],
  todos: SyncedTodo[],
  since: string | null,
): Promise<TodoSyncResult> {
  return request("POST", "/api/todo/sync", { lists, todos, since }, token);
}

/** The key the browser needs to subscribe to the server's push messages. */
export async function getPushKey(): Promise<string> {
  const { publicKey } = await request<{ publicKey: string }>("GET", "/api/push/key");
  return publicKey;
}

/** Asks the server to send this device reminders, `minutesBefore` events start in `timeZone`. */
export async function savePushSubscription(
  token: string,
  subscription: PushSubscriptionJSON,
  minutesBefore: number,
  timeZone: string,
): Promise<void> {
  await request("PUT", "/api/push", { subscription, minutesBefore, timeZone }, token);
}

/** A registered user, as the admin dashboard lists them. */
export interface UserSummary {
  id: string;
  name: string;
  email: string;
}

/** Every registered user. Only works with an admin's token. */
export async function getUsers(token: string): Promise<UserSummary[]> {
  const { users } = await request<{ users: UserSummary[] }>("GET", "/api/admin/users", undefined, token);
  return users;
}

/** A feature someone asked for, as the admin list shows it. */
export interface FeatureSuggestion {
  id: number;
  text: string;
  /** When it was sent, as an ISO string. */
  createdAt: string;
  /** Who sent it. */
  user: UserSummary;
}

/** The longest suggestion the server accepts. */
export const MAX_SUGGESTION_LENGTH = 1000;

export async function suggestFeature(token: string, text: string): Promise<void> {
  await request("POST", "/api/suggestion", { text }, token);
}

/** Every feature suggestion, newest first. Only works with an admin's token. */
export async function getFeatureSuggestions(token: string): Promise<FeatureSuggestion[]> {
  const { suggestions } = await request<{ suggestions: FeatureSuggestion[] }>(
    "GET",
    "/api/admin/suggestions",
    undefined,
    token,
  );
  return suggestions;
}

export async function deletePushSubscription(token: string, endpoint: string): Promise<void> {
  await request("DELETE", "/api/push", { endpoint }, token);
}

/** Someone the user is connected to, or has a request with. */
export interface Connection {
  id: string;
  status: "pending" | "accepted";
  /** Whether the other person sent the request (incoming) or the user did (outgoing). */
  direction: "incoming" | "outgoing";
  /** The other person. */
  user: UserSummary;
}

/** An event of someone the user is connected to. Read-only, and never saved on the device. */
export type SharedEvent = SyncedEvent & { ownerUserId: string };

/** A shared event ready to show, along with who it belongs to. */
export type NamedSharedEvent = SharedEvent & { ownerName: string };

export function getConnections(token: string): Promise<Connection[]> {
  return request("GET", "/api/connection", undefined, token);
}

/** Asks to connect with whoever has that email. If they already asked, this connects the two. */
export function requestConnection(token: string, email: string): Promise<Connection> {
  return request("POST", "/api/connection", { email }, token);
}

export async function acceptConnection(token: string, id: string): Promise<void> {
  await request("PUT", `/api/connection/${encodeURIComponent(id)}/accept`, undefined, token);
}

/** Declines a request, cancels one the user sent, or removes a connection. */
export async function deleteConnection(token: string, id: string): Promise<void> {
  await request("DELETE", `/api/connection/${encodeURIComponent(id)}`, undefined, token);
}

export function getSharedEvents(token: string): Promise<SharedEvent[]> {
  return request("GET", "/api/connection/events", undefined, token);
}
