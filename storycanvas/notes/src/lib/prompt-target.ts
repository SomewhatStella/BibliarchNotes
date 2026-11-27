// "Add today's prompt to a story": the section picker on the dashboard and the board path the story
// page opens to put the prompt there. Pure (no imports), so tests/prompt-target.test.mjs can load it.

/** One row of the `story_sections` RPC. */
export type SectionRow = { canvas_type: string; label: string | null; parent: string | null; kind: string };
export type SectionKind = "main" | "folder" | "character" | "location" | "event";
/** A section in display order: depth 0 is the main board, its cards' boards are depth 1, and so on. */
export type Section = { canvasType: string; label: string; kind: SectionKind; depth: number };

const KINDS = new Set(["folder", "character", "location", "event"]);

/**
 * The sections reachable from the main board, depth first, in the RPC's row order. Rows that can't be
 * reached from main are left out; a board listed twice (or a card pointing back up the tree) is shown once.
 */
export function buildSectionTree(rows: readonly SectionRow[]): Section[] {
  const children = new Map<string, SectionRow[]>();
  for (const r of rows) {
    if (!r || typeof r.canvas_type !== "string" || !r.canvas_type || r.canvas_type === "main" || typeof r.parent !== "string") continue;
    const list = children.get(r.parent) ?? [];
    list.push(r);
    children.set(r.parent, list);
  }
  const out: Section[] = [{ canvasType: "main", label: "Main board", kind: "main", depth: 0 }];
  const seen = new Set(["main"]);
  // Iterative, so a very deep (or hostile) tree can't overflow the stack.
  const stack: { row: SectionRow; depth: number }[] = [];
  const push = (parent: string, depth: number) => {
    const kids = children.get(parent) ?? [];
    for (let i = kids.length - 1; i >= 0; i--) stack.push({ row: kids[i]!, depth });
  };
  push("main", 1);
  while (stack.length) {
    const { row, depth } = stack.pop()!;
    if (seen.has(row.canvas_type)) continue;
    seen.add(row.canvas_type);
    const kind = (KINDS.has(row.kind) ? row.kind : "folder") as SectionKind;
    out.push({ canvasType: row.canvas_type, label: row.label?.trim() || "Untitled", kind, depth });
    push(row.canvas_type, depth + 1);
  }
  return out;
}

type BoardNode = { id: string; type?: string; linkedCanvasId?: string | null };

/** The board a card opens, by the same rule as StoryBoard's openNode; null for cards that open nothing. */
export function boardTargetOf(node: BoardNode): string | null {
  if (node.type !== "folder" && node.type !== "character" && node.type !== "location" && !(node.type === "event" && node.linkedCanvasId)) return null;
  return node.linkedCanvasId || `${node.type}-canvas-${node.id}`;
}

/**
 * The cards to open, in order, to get from the main board to `target`: [] for the main board itself,
 * null when no loaded board has a card that leads there. Breadth first, so the shortest path wins.
 */
export function findBoardPath<N extends BoardNode>(canvases: Record<string, { nodes: readonly N[] } | undefined>, target: string): N[] | null {
  if (target === "main") return [];
  const via = new Map<string, { from: string; node: N }>();
  const seen = new Set(["main"]);
  const queue = ["main"];
  while (queue.length) {
    const board = queue.shift()!;
    for (const node of canvases[board]?.nodes ?? []) {
      const next = node ? boardTargetOf(node) : null;
      if (!next || seen.has(next)) continue;
      seen.add(next);
      via.set(next, { from: board, node });
      if (next === target) {
        const path: N[] = [];
        for (let at = target; at !== "main"; ) {
          const step = via.get(at)!;
          path.unshift(step.node);
          at = step.from;
        }
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

/** The note's title, as "Start a story with it" used to write it. */
/** "November 27, 2026" for a 'YYYY-MM-DD' day, or "" if it isn't one. */
export function promptDateLabel(day: string | null | undefined): string {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  const d = new Date(day + "T12:00:00Z");
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" }).format(d);
}

/** The note's title: dated, so it still makes sense on later days. */
export function promptNoteTitle(kind: string, day?: string | null): string {
  const k = (kind || "writing").toLowerCase();
  const date = promptDateLabel(day);
  return date ? `Prompt for ${date} (${k})` : `Writing prompt (${k})`;
}

/** The story page link that adds the prompt to `board` (relative to the Notes basePath). */
export function promptHref(storyId: string, prompt: { text: string; kind: string }, board: string, day?: string): string {
  return `/story/${storyId}?prompt=${encodeURIComponent(prompt.text)}&promptKind=${encodeURIComponent(prompt.kind)}&board=${encodeURIComponent(board)}${day ? `&promptDay=${encodeURIComponent(day)}` : ""}`;
}

/** sessionStorage key that stops the same prompt being added to the same board twice. */
export function promptGuardKey(storyId: string, board: string, text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `bibliarch-notes:prompt-added:${storyId}:${board}:${(h >>> 0).toString(36)}`;
}
