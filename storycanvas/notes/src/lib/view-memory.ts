// Remembers each board's zoom and scroll (per story + board), so leaving a board and coming back
// shows it exactly where you left it. Kept in memory for this tab, and in localStorage so it
// survives a reload. Only a viewing convenience: nothing here is saved to the story.
//
// Pure apart from the optional storage argument, so tests can pass their own.
export interface BoardView { zoom: number; left: number; top: number }

const STORAGE_KEY = "bibliarch-notes:views";
const MAX_ENTRIES = 200;
const memory = new Map<string, BoardView>();
let loaded = false;

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function viewKey(storyId: string, canvasType: string): string {
  return `${storyId}|${canvasType}`;
}

function valid(v: unknown): v is BoardView {
  const b = v as BoardView;
  return !!b && [b.zoom, b.left, b.top].every((n) => typeof n === "number" && Number.isFinite(n)) && b.zoom > 0;
}

function loadOnce(storage: StorageLike | null) {
  if (loaded) return;
  loaded = true;
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [k, v] of Object.entries(parsed)) if (valid(v)) memory.set(k, v);
  } catch {
    /* unreadable or blocked storage: memory only */
  }
}

export function recallView(key: string, storage: StorageLike | null = defaultStorage()): BoardView | null {
  loadOnce(storage);
  return memory.get(key) ?? null;
}

export function rememberView(key: string, view: BoardView, storage: StorageLike | null = defaultStorage()) {
  if (!valid(view)) return;
  loadOnce(storage);
  memory.delete(key); // re-insert so the newest are kept when trimming
  memory.set(key, view);
  while (memory.size > MAX_ENTRIES) memory.delete(memory.keys().next().value as string);
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(memory)));
  } catch {
    /* full or blocked storage: memory only */
  }
}

/** For tests. */
export function resetViewMemory() {
  memory.clear();
  loaded = false;
}
