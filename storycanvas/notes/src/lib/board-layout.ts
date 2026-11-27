// Small board rules shared by the canvas and the board orchestrator: card stacking, when a press
// becomes a drag, where a dropped card may land, and where a moved card is placed.
//
// Pure and import-free (types only) so `node --test tests/board-layout.test.mjs` can load it directly.
import type { StoryNode } from "./types";

/**
 * Highest stacking value a card is ever drawn at. Above it: drawn lines (45), the selected
 * card (50), and the floating Delete/Unlink controls (60). Saved values above this stay as
 * they are in the data; they're only drawn at this height.
 */
export const MAX_CARD_Z = 40;

/** The stacking value a card is drawn at (never above the board's own controls). */
export function displayZIndex(z: number | undefined): number {
  return Math.min(z ?? 1, MAX_CARD_Z);
}

/** A new card goes on top of the cards already on its board, capped at MAX_CARD_Z. */
export function nextZIndex(nodes: StoryNode[]): number {
  let max = 0;
  for (const n of nodes) if (!n.parentId && typeof n.zIndex === "number" && Number.isFinite(n.zIndex)) max = Math.max(max, n.zIndex);
  return Math.max(1, Math.min(MAX_CARD_Z, max + 1));
}

/** Screen pixels a pressed card must travel before it starts moving (a plain click never moves it). */
export const DRAG_START_PX = 4;

export function pastDragThreshold(dx: number, dy: number, px = DRAG_START_PX): boolean {
  return Math.hypot(dx, dy) >= px;
}

const isDecoration = (n: StoryNode) => n.type === "shape" || n.type === "drawing" || n.type === "line";
const BOARD_TYPES = new Set(["folder", "character", "location"]);

export type DropTarget = { id: string; kind: "list" | "board" };

/**
 * What a card being dragged would drop into, with its top-left at (x, y). `node` is the card as
 * it was when the drag began. The card's CENTER must land on the target (brushing an edge never
 * swallows it), and a target the card was already sitting on (its center inside it) when the
 * drag began is ignored — so a card that only overlapped a list after a near miss can still be
 * dragged into it.
 *
 * Any normal card can go into a list; decorations (shapes, drawings, lines) can't, and a list
 * never goes into a list (a list inside a list can't be opened or filled).
 */
export function findDropTarget(node: StoryNode, x: number, y: number, nodes: StoryNode[]): DropTarget | null {
  if (node.parentId || isDecoration(node)) return null;
  const inside = (t: StoryNode, px: number, py: number) => px > t.x && px < t.x + t.width && py > t.y && py < t.y + t.height;
  const startCx = node.x + node.width / 2, startCy = node.y + node.height / 2;
  const cx = x + node.width / 2, cy = y + node.height / 2;
  const others = nodes.filter((t) => t.id !== node.id && !t.parentId && t.type !== "line" && !inside(t, startCx, startCy) && inside(t, cx, cy));
  const list = node.type !== "list" ? others.find((t) => t.type === "list") : undefined;
  if (list) return { id: list.id, kind: "list" };
  const board = others.find((t) => BOARD_TYPES.has(t.type ?? ""));
  return board ? { id: board.id, kind: "board" } : null;
}

/**
 * The first free spot for a w×h card scanning from the board's top-left (left to right, then
 * down), so a card moved onto another board is in view when that board opens. Section frames and
 * cards inside lists don't count as taken space. Falls back to just below everything.
 */
export function topLeftFreeSpot(nodes: StoryNode[], w: number, h: number, opts: { start?: number; step?: number; cols?: number; rows?: number; gap?: number } = {}): { x: number; y: number } {
  const { start = 80, step = 40, cols = 24, rows = 60, gap = 16 } = opts;
  const taken = nodes.filter((n) => !n.parentId && n.type !== "line" && !(n.type === "shape" && n.shape?.kind === "frame"));
  const free = (x: number, y: number) => !taken.some((n) => x < n.x + n.width + gap && x + w + gap > n.x && y < n.y + n.height + gap && y + h + gap > n.y);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = start + c * step, y = start + r * step;
      if (free(x, y)) return { x, y };
    }
  }
  const below = taken.reduce((m, n) => Math.max(m, n.y + n.height), start);
  return { x: start, y: below + step };
}
