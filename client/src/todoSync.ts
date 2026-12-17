// Keeps track of what about the to-dos still has to reach the account, and merges in what comes
// back. Every list and every to-do syncs on its own, so changes made on two devices are both kept.
// The lists themselves stay saved as they always were (see todos.ts); what syncing needs to know
// about them is saved alongside. sync.ts does the talking to the server.

import type { SyncedTodo, SyncedTodoList, TodoSyncResult } from "./api";
import { todayKey } from "./dateUtils";
import {
  applyResets,
  currentPeriod,
  loadTodoLists,
  readJson,
  UNTITLED_ID,
  write,
  writeTodoLists,
  type Todo,
  type TodoList,
} from "./todos";

/** What's known about one list or to-do. */
interface Meta {
  /** When it last changed, in ms. The newer copy wins. */
  updatedAt: number;
  /** Where it sorts among its neighbors. */
  position: number;
  /** Changed here and not yet confirmed by the server. */
  dirty: boolean;
  /** Deleted here, and the server still has to hear about it. */
  deleted?: boolean;
}

interface SyncState {
  /** Where the last sync left off, or null to fetch everything. */
  cursor: string | null;
  lists: Record<string, Meta>;
  todos: Record<string, Meta>;
}

const stateKey = (userId: string) => `todoSync:${userId}`;

const readState = (userId: string): SyncState =>
  readJson<SyncState>(stateKey(userId)) ?? { cursor: null, lists: {}, todos: {} };

const writeState = (userId: string, state: SyncState) => write(stateKey(userId), JSON.stringify(state));

/** A list nobody has named or given a schedule, like the one quick to-dos go into. */
const isPlain = (list: TodoList) => !list.title && list.reset === "never";

/** A time for a change made now that also beats whatever was there, even if a clock is off. */
const after = (previous?: number) => Math.max(Date.now(), (previous ?? 0) + 1);

/** The lists with any resets that are due. */
const currentLists = (userId?: string) => applyResets(loadTodoLists(userId), todayKey());

// A to-do's checkmark belongs to its list's period, so a schedule change counts as a change to it.
const todoSignature = (list: TodoList, todo: Todo) =>
  JSON.stringify([list.id, todo.text, todo.done, todo.done ? list.period : null]);

/**
 * Saves lists the user changed, noting what needs uploading. Unchecking done by a reset isn't a
 * change, since every device works that out for itself. Returns true if there's something new to
 * upload.
 */
export function saveTodoLists(userId: string | undefined, lists: TodoList[]): boolean {
  if (!userId) {
    writeTodoLists(userId, lists);
    return false;
  }
  const previous = currentLists(userId);
  const state = readState(userId);
  let changed = false;

  const note = (records: Record<string, Meta>, id: string, position: number, updatedAt?: number) => {
    const meta = records[id];
    records[id] = {
      position: meta?.position ?? position,
      updatedAt: updatedAt ?? after(meta?.updatedAt),
      dirty: true,
    };
    changed = true;
  };
  const noteDeleted = (records: Record<string, Meta>, id: string) => {
    records[id] = {
      position: records[id]?.position ?? 0,
      updatedAt: after(records[id]?.updatedAt),
      dirty: true,
      deleted: true,
    };
    changed = true;
  };

  const oldLists = new Map(previous.map((list) => [list.id, list]));
  const oldTodos = new Map(
    previous.flatMap((list) => list.todos.map((todo) => [todo.id, todoSignature(list, todo)] as const)),
  );
  const now = Date.now();

  lists.forEach((list, listIndex) => {
    const old = oldLists.get(list.id);
    if (!old) {
      // A new plain list gets the oldest time there is, so it never renames the account's one.
      const startsPlain = isPlain(list) && !state.lists[list.id];
      note(state.lists, list.id, now + listIndex, startsPlain ? 1 : undefined);
    } else if (old.title !== list.title || old.reset !== list.reset) {
      note(state.lists, list.id, listIndex);
    }
    list.todos.forEach((todo, todoIndex) => {
      const signature = oldTodos.get(todo.id);
      if (signature === undefined) {
        note(state.todos, todo.id, now + todoIndex);
      } else if (signature !== todoSignature(list, todo)) {
        note(state.todos, todo.id, todoIndex);
      }
    });
  });

  const listIds = new Set(lists.map((list) => list.id));
  const todoIds = new Set(lists.flatMap((list) => list.todos.map((todo) => todo.id)));
  previous.filter((list) => !listIds.has(list.id)).forEach((list) => noteDeleted(state.lists, list.id));
  [...oldTodos.keys()].filter((id) => !todoIds.has(id)).forEach((id) => noteDeleted(state.todos, id));

  writeTodoLists(userId, lists);
  writeState(userId, state);
  return changed;
}

/**
 * Lists and to-dos saved before syncing have never been uploaded and have no time of change, so
 * they get the oldest one: anything changed since wins over them.
 */
function adopt(userId: string, state: SyncState): void {
  let lists = loadTodoLists(userId);
  // Two devices' plain lists can safely become one. One that has a name or schedule gets its own
  // id first, so it can't be merged into another device's.
  if (lists.some((list) => list.id === UNTITLED_ID && !isPlain(list) && !state.lists[list.id])) {
    lists = lists.map((list) => (list.id === UNTITLED_ID ? { ...list, id: crypto.randomUUID() } : list));
    writeTodoLists(userId, lists);
  }
  lists.forEach((list, listIndex) => {
    state.lists[list.id] ??= { position: listIndex, updatedAt: 1, dirty: true };
    list.todos.forEach((todo, todoIndex) => {
      state.todos[todo.id] ??= { position: todoIndex, updatedAt: 1, dirty: true };
    });
  });
}

export type TodoChange =
  | { kind: "list"; record: SyncedTodoList }
  | { kind: "todo"; record: SyncedTodo };

/**
 * Everything waiting to be uploaded, in the order to send it: lists before their to-dos, and
 * deleted lists after their deleted to-dos.
 */
export function collectTodoChanges(userId: string): TodoChange[] {
  const state = readState(userId);
  adopt(userId, state);
  writeState(userId, state);

  const listChanges: TodoChange[] = [];
  const todoChanges: TodoChange[] = [];
  const deletedLists: TodoChange[] = [];

  for (const list of loadTodoLists(userId)) {
    const meta = state.lists[list.id];
    if (meta.dirty) {
      const { id, title, reset } = list;
      const { position, updatedAt } = meta;
      listChanges.push({ kind: "list", record: { id, title, reset, position, updatedAt, deleted: false } });
    }
    for (const { id, text, done } of list.todos) {
      const { position, updatedAt, dirty } = state.todos[id];
      if (dirty) {
        const period = done ? (list.period ?? null) : null;
        const record = { id, listId: list.id, text, done, period, position, updatedAt, deleted: false };
        todoChanges.push({ kind: "todo", record });
      }
    }
  }

  for (const [id, { position, updatedAt, deleted }] of Object.entries(state.todos)) {
    if (deleted) {
      const record = { id, listId: "", text: "", done: false, period: null, position, updatedAt, deleted };
      todoChanges.push({ kind: "todo", record });
    }
  }
  for (const [id, { position, updatedAt, deleted }] of Object.entries(state.lists)) {
    if (deleted) {
      const record = { id, title: "", reset: "never" as const, position, updatedAt, deleted };
      deletedLists.push({ kind: "list", record });
    }
  }
  return [...listChanges, ...todoChanges, ...deletedLists];
}

/** Marks changes as saved on the server, unless they changed again while uploading. */
export function markTodosSynced(userId: string, sent: TodoChange[]): void {
  const state = readState(userId);
  for (const { kind, record } of sent) {
    const records = kind === "list" ? state.lists : state.todos;
    const meta = records[record.id];
    if (!meta || meta.updatedAt !== record.updatedAt) {
      continue;
    }
    if (meta.deleted) {
      delete records[record.id];
    } else {
      meta.dirty = false;
    }
  }
  writeState(userId, state);
}

export const getTodoCursor = (userId: string) => readState(userId).cursor;

const listeners = new Set<() => void>();

/** Calls `listener` whenever the server changes the saved lists. Returns how to stop. */
export function onTodosSynced(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Merges what the server sent into the saved lists. A change here that's newer and not uploaded yet
 * is kept. A list deleted elsewhere stays if it still has to-dos that the delete didn't cover, so
 * nothing the other device never saw is lost. Returns true if a list was kept that way, and so has
 * to be uploaded again.
 */
export function applyTodoChanges(userId: string, result: TodoSyncResult): boolean {
  const today = todayKey();
  const state = readState(userId);
  const before = currentLists(userId);
  let lists = before.map((list) => ({ ...list, todos: [...list.todos] }));
  let kept = false;

  const wins = (meta: Meta | undefined, updatedAt: number) => !(meta?.dirty && meta.updatedAt >= updatedAt);
  const synced = ({ position, updatedAt }: SyncedTodoList | SyncedTodo): Meta => ({
    position,
    updatedAt,
    dirty: false,
  });

  for (const record of result.lists) {
    const { id, title, reset, deleted } = record;
    if (deleted || !wins(state.lists[id], record.updatedAt)) {
      continue;
    }
    const list = lists.find((other) => other.id === id);
    if (!list) {
      lists.push({ id, title, reset, period: currentPeriod(reset, today), todos: [] });
    } else {
      if (list.reset !== reset) {
        list.period = currentPeriod(reset, today);
      }
      list.title = title;
      list.reset = reset;
    }
    state.lists[id] = synced(record);
  }

  for (const record of result.todos) {
    const { id, listId, text, deleted } = record;
    if (!wins(state.todos[id], record.updatedAt)) {
      continue;
    }
    if (deleted) {
      for (const list of lists) {
        list.todos = list.todos.filter((todo) => todo.id !== id);
      }
      delete state.todos[id];
      continue;
    }
    const list = lists.find((other) => other.id === listId);
    if (!list) {
      // Its list was deleted here. Whoever still has it will send the list and to-do again.
      continue;
    }
    // A checkmark from an earlier day, week or month than the list is in has been reset.
    const current = currentPeriod(list.reset, today);
    const done = record.done && (!current || (record.period ?? "") >= current);
    const index = list.todos.findIndex((todo) => todo.id === id);
    if (index === -1) {
      list.todos.push({ id, text, done });
    } else {
      list.todos[index] = { id, text, done };
    }
    state.todos[id] = synced(record);
  }

  for (const record of result.lists) {
    const { id, deleted } = record;
    const meta = state.lists[id];
    if (!deleted || !wins(meta, record.updatedAt)) {
      continue;
    }
    const list = lists.find((other) => other.id === id);
    if (list && list.todos.length > 0) {
      state.lists[id] = {
        position: meta?.position ?? record.position,
        updatedAt: after(record.updatedAt),
        dirty: true,
      };
      for (const todo of list.todos) {
        const todoMeta = state.todos[todo.id];
        const position = todoMeta?.position ?? 0;
        state.todos[todo.id] = { position, updatedAt: after(todoMeta?.updatedAt), dirty: true };
      }
      kept = true;
    } else {
      lists = lists.filter((other) => other.id !== id);
      delete state.lists[id];
    }
  }

  // The same order on every device.
  const byPosition = (records: Record<string, Meta>) => (a: { id: string }, b: { id: string }) =>
    (records[a.id]?.position ?? 0) - (records[b.id]?.position ?? 0) || a.id.localeCompare(b.id);
  lists.sort(byPosition(state.lists));
  for (const list of lists) {
    list.todos.sort(byPosition(state.todos));
  }

  // The cursor only moves once what it covers is saved.
  if (writeTodoLists(userId, lists)) {
    state.cursor = result.cursor;
    writeState(userId, state);
  }
  if (JSON.stringify(lists) !== JSON.stringify(before)) {
    listeners.forEach((listener) => listener());
  }
  return kept;
}

/** The lists made while signed out that are worth offering to an account. */
const anonymousLists = () => loadTodoLists().filter((list) => !isPlain(list) || list.todos.length > 0);

export const countAnonymousTodoLists = () => anonymousLists().length;

/**
 * Moves the lists made while signed out into the user's, so the next sync uploads them. A copy of
 * what was there is kept on the device.
 */
export function claimAnonymousTodoLists(userId: string): void {
  const claimed = anonymousLists();
  // Without a safe copy first, they're left where they are.
  if (claimed.length === 0 || !write(`todoListsBackup:${Date.now()}`, JSON.stringify(claimed))) {
    return;
  }
  const lists = loadTodoLists(userId).map((list) => ({ ...list }));
  for (const list of claimed) {
    const plain = list.id === UNTITLED_ID && isPlain(list);
    const same = plain ? lists.find((other) => other.id === UNTITLED_ID) : undefined;
    if (same) {
      same.todos = [...same.todos, ...list.todos.filter((todo) => !same.todos.some((t) => t.id === todo.id))];
    } else {
      // A new id if it would collide, or be merged into a plain list on another device.
      const needsId = lists.some((other) => other.id === list.id) || (list.id === UNTITLED_ID && !plain);
      lists.push(needsId ? { ...list, id: crypto.randomUUID() } : list);
    }
  }
  saveTodoLists(userId, lists);
  // Only cleared once the user's copy is certainly saved.
  const saved = new Set(loadTodoLists(userId).flatMap((list) => list.todos.map((todo) => todo.id)));
  if (claimed.every((list) => list.todos.every((todo) => saved.has(todo.id)))) {
    writeTodoLists(undefined, []);
  }
}
