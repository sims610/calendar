import express from 'express';
import type { Request, Response } from 'express';
import { authenticateToken } from './authRouter.ts';
import type { EndpointDoc } from './authRouter.ts';
import { resetRules, syncTodos } from '../database/database.ts';
import type { ResetRule, SyncedTodo, SyncedTodoList } from '../database/database.ts';

const todoRouter = Object.assign(express.Router(), {
  docs: [
    {
      method: 'POST',
      path: '/api/todo/sync',
      requiresAuth: true,
      description:
        'Save to-do lists and to-dos changed on a device (matched by id, newer updatedAt wins) and get back every one changed since the cursor from the last sync. Leave since out to get everything',
      example: `curl -X POST localhost:3000/api/todo/sync -H 'Authorization: Bearer abc123' -H 'Content-Type: application/json' -d '{"since":null, "lists":[{"id":"untitled", "title":"", "reset":"never", "position":0, "updatedAt":1, "deleted":false}], "todos":[{"id":"0b6f1c9e-4a8e-4f8a-9d2e-1f2a3b4c5d6e", "listId":"untitled", "text":"Milk", "done":false, "period":null, "position":0, "updatedAt":1, "deleted":false}]}'`,
      response: {
        lists: [{ id: 'untitled', title: '', reset: 'never', position: 0, updatedAt: 1, deleted: false }],
        todos: [],
        cursor: '2026-10-22 14:03:11.482',
      },
    },
  ] as EndpointDoc[],
});

todoRouter.use(authenticateToken);

/** Most lists, and most to-dos, one sync request takes. Devices with more send several requests. */
const maxRecordsPerSync = 500;
const cursorPattern = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

/** The fields every record has, or null if any are missing or malformed. */
function readRecord(value: unknown) {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const body = value as Record<string, unknown>;
  const { id, position, updatedAt, deleted } = body;
  if (
    typeof id !== 'string' ||
    id.length === 0 ||
    id.length > 36 ||
    !Number.isSafeInteger(position) ||
    !Number.isSafeInteger(updatedAt) ||
    (updatedAt as number) <= 0 ||
    typeof deleted !== 'boolean'
  ) {
    return null;
  }
  return { body, record: { id, position: position as number, updatedAt: updatedAt as number, deleted } };
}

function readList(value: unknown): SyncedTodoList | null {
  const read = readRecord(value);
  if (!read) {
    return null;
  }
  const { title, reset } = read.body;
  if (typeof title !== 'string' || title.length > 255 || !resetRules.includes(reset as ResetRule)) {
    return null;
  }
  return { ...read.record, title, reset: reset as ResetRule };
}

function readTodo(value: unknown): SyncedTodo | null {
  const read = readRecord(value);
  if (!read) {
    return null;
  }
  const { listId, text, done, period } = read.body;
  if (
    typeof listId !== 'string' ||
    listId.length > 36 ||
    typeof text !== 'string' ||
    text.length > 1000 ||
    typeof done !== 'boolean' ||
    (period !== null && (typeof period !== 'string' || !datePattern.test(period)))
  ) {
    return null;
  }
  return { ...read.record, listId, text, done, period };
}

todoRouter.post('/sync', async (req: Request, res: Response) => {
  const { lists, todos, since = null } = req.body ?? {};
  if (
    !Array.isArray(lists) ||
    !Array.isArray(todos) ||
    lists.length > maxRecordsPerSync ||
    todos.length > maxRecordsPerSync
  ) {
    res.status(400).json({ message: `lists and todos must be lists of at most ${maxRecordsPerSync}` });
    return;
  }
  if (since !== null && (typeof since !== 'string' || !cursorPattern.test(since))) {
    res.status(400).json({ message: 'since must be a cursor from an earlier sync, or null' });
    return;
  }
  const syncedLists = lists.map(readList);
  const syncedTodos = todos.map(readTodo);
  if (syncedLists.includes(null) || syncedTodos.includes(null)) {
    res.status(400).json({ message: 'a list or to-do is missing something or malformed' });
    return;
  }
  res.json(
    await syncTodos(req.user!.id, syncedLists as SyncedTodoList[], syncedTodos as SyncedTodo[], since),
  );
});

export { todoRouter };
