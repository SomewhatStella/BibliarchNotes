// The whole story as one outline, ready to be written out as Word, PDF, Markdown or plain text
// (lib/export.ts does the writing). Pure: no database, no DOM, so it can be tested directly.
//
// Every board is included: the main board, then every folder, character, location and event
// board inside it, however deep, including ones inside lists. A board is found by its link
// (linkedCanvasId) OR by the automatic name older stories use ("folder-canvas-<card id>"); the
// old export only followed links, which is why most folders were missing.
import type { CanvasRow, RelationshipRegistry, StoryNode } from "@/lib/types";
import { memberIdsOf, tiesAmong } from "@/lib/relationship-registry";
import { chartSummary } from "@/lib/charts";

export type Block =
  /** A folder, character, location or event (with a board). level 1 = on the main board. */
  | { kind: "heading"; level: number; text: string; depth: number }
  /** A bold line naming a list, table, map or section on a board. */
  | { kind: "label"; text: string; depth: number }
  /** A card. `label` (its title) is shown bold before the text. */
  | { kind: "para"; text: string; label?: string; depth: number }
  | { kind: "bullets"; items: { text: string; label?: string }[]; depth: number }
  | { kind: "table"; columns: string[]; rows: string[][]; depth: number }
  /** Small italic aside, e.g. "Linked card". */
  | { kind: "note"; text: string; depth: number };

export interface StoryDoc {
  title: string;
  blocks: Block[];
}

const OPENABLE = new Set(["folder", "character", "location"]);
const KIND_NAME: Record<string, string> = { folder: "Folder", character: "Character", location: "Location", event: "Event" };
const MAX_LEVEL = 6;

/** The board a card opens, by the same rule the board itself uses (StoryBoard openNode). */
export function boardKeyOf(n: StoryNode): string | null {
  if (n.linkedCanvasId) return n.linkedCanvasId;
  if (n.type && OPENABLE.has(n.type)) return `${n.type}-canvas-${n.id}`;
  return null;
}

/** Cards can hold text pasted from the old rich editor; keep the words and line breaks, drop the tags. */
export function plain(s: string | undefined | null): string {
  if (!s) return "";
  let t = String(s).replace(/\r\n?/g, "\n");
  if (/<\/?(p|div|br|span|strong|em|b|i|u|ul|ol|li|h[1-6])[\s>/]/i.test(t)) {
    t = t
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
      .replace(/<li[^>]*>/gi, "• ")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&");
  }
  return t.replace(/\n{3,}/g, "\n\n").trim();
}

/** Top to bottom, then left to right, the way people read a board. */
function readingOrder(a: StoryNode, b: StoryNode): number {
  if (a.type === "event" && b.type === "event" && a.sequenceOrder != null && b.sequenceOrder != null && a.sequenceOrder !== b.sequenceOrder) {
    return a.sequenceOrder - b.sequenceOrder;
  }
  const row = (n: StoryNode) => Math.round((n.y ?? 0) / 80);
  return row(a) - row(b) || (a.x ?? 0) - (b.x ?? 0);
}

function titleOf(n: StoryNode): string {
  return plain(n.type === "event" ? n.title || n.text : n.text) || `Untitled ${(KIND_NAME[n.type ?? ""] ?? "card").toLowerCase()}`;
}

export function buildStoryDoc(title: string, canvases: Map<string, CanvasRow>, registry?: RelationshipRegistry): StoryDoc {
  const blocks: Block[] = [];
  const seen = new Set<string>();

  function board(key: string, level: number, depth: number) {
    seen.add(key);
    const canvas = canvases.get(key);
    if (!canvas) return;
    const ids = new Set(canvas.nodes.map((n) => n.id));
    // A card whose list was deleted still belongs on the board, not nowhere.
    const top = canvas.nodes.filter((n) => !n.parentId || !ids.has(n.parentId)).sort(readingOrder);
    for (const n of top) card(n, canvas.nodes, level, depth);
  }

  /** A card that opens its own board: a heading, its words, then everything on its board. */
  function section(n: StoryNode, level: number, depth: number) {
    const key = boardKeyOf(n);
    blocks.push({ kind: "heading", level: Math.min(level, MAX_LEVEL), text: titleOf(n), depth });
    if (n.type === "event" && plain(n.durationText)) blocks.push({ kind: "note", text: plain(n.durationText), depth: depth + 1 });
    const body = plain(n.type === "event" ? n.summary : n.content);
    if (body) blocks.push({ kind: "para", text: body, depth: depth + 1 });
    if (!key || !canvases.has(key)) return;
    if (seen.has(key)) {
      blocks.push({ kind: "note", text: "Same board as written out above.", depth: depth + 1 });
      return;
    }
    board(key, level + 1, depth + 1);
  }

  function opensBoard(n: StoryNode): boolean {
    if (n.refNodeId) return false;
    if (n.type && OPENABLE.has(n.type)) return true;
    const key = boardKeyOf(n);
    return !!key && canvases.has(key);
  }

  function card(n: StoryNode, all: StoryNode[], level: number, depth: number) {
    if (n.relationshipRegistry) return; // the hidden story-wide list of ties
    const type = n.type ?? "text";

    if (n.refNodeId) {
      blocks.push({ kind: "note", text: `${titleOf(n)} (linked card; written out where the original lives)`, depth });
      return;
    }
    if (opensBoard(n)) {
      section(n, level, depth);
      return;
    }
    switch (type) {
      case "list": {
        const children = (n.childIds ?? []).map((id) => all.find((c) => c.id === id)).filter((c): c is StoryNode => !!c);
        if (plain(n.text)) blocks.push({ kind: "label", text: plain(n.text), depth });
        let run: { text: string; label?: string }[] = [];
        const flush = () => {
          if (run.length) blocks.push({ kind: "bullets", items: run, depth: depth + 1 });
          run = [];
        };
        for (const c of children) {
          if (opensBoard(c) || c.type === "list" || c.type === "table" || c.type === "relationship-canvas") {
            flush();
            card(c, all, level + 1, depth + 1);
          } else {
            const item = simple(c);
            if (item) run.push(item);
          }
        }
        flush();
        return;
      }
      case "table": {
        const rows = n.tableData ?? [];
        const columns = Object.keys(rows[0] ?? {});
        const body = rows.map((r) => columns.map((c) => plain(r[c]))).filter((r) => r.some(Boolean));
        if (!columns.length) return;
        blocks.push({ kind: "label", text: plain(n.text) || "Table", depth });
        blocks.push({ kind: "table", columns, rows: body, depth });
        return;
      }
      case "relationship-canvas": {
        const rel = n.relationshipData;
        // Ties are shared story-wide now (lib/relationship-registry.ts); the map's own list is a mirror.
        const ties = rel ? (registry ? tiesAmong(registry, memberIdsOf(n)) : rel.relationships) : [];
        if (!rel || !ties.length) return;
        const name = (id: string) => rel.selectedCharacters.find((c) => c.id === id)?.name ?? "?";
        blocks.push({ kind: "label", text: plain(n.text) || "Relationships", depth });
        blocks.push({
          kind: "bullets",
          items: ties.map((r) => ({ label: `${name(r.fromCharacterId)} & ${name(r.toCharacterId)}`, text: `${r.relationshipType}${r.label ? ` (${r.label})` : ""}` })),
          depth: depth + 1,
        });
        return;
      }
      case "chart":
        blocks.push({ kind: "para", label: plain(n.text) || "Chart", text: chartSummary(n.chart), depth });
        return;
      case "shape":
        // A section frame's name reads as a sub-heading; other shapes carry no words.
        if (n.shape?.kind === "frame" && plain(n.text)) blocks.push({ kind: "label", text: plain(n.text), depth });
        return;
      case "image":
        if (plain(n.text)) blocks.push({ kind: "note", text: `Picture: ${plain(n.text)}`, depth });
        return;
      case "line":
      case "drawing":
        return;
    }
    const item = simple(n);
    if (item) blocks.push({ kind: "para", ...item, depth });
  }

  /** An ordinary card as a title + words pair. */
  function simple(n: StoryNode): { text: string; label?: string } | null {
    if (n.type === "event") {
      const head = [plain(n.title || n.text), plain(n.durationText)].filter(Boolean).join(" · ");
      const body = plain(n.summary);
      return body ? { label: head || undefined, text: body } : head ? { text: head } : null;
    }
    if (n.type === "line" || n.type === "drawing" || n.type === "shape") return null;
    if (n.type === "image") return plain(n.text) ? { text: `Picture: ${plain(n.text)}` } : null;
    if (n.type === "chart") return { label: plain(n.text) || "Chart", text: chartSummary(n.chart) };
    const head = plain(n.text), body = plain(n.content);
    if (head && body) return { label: head, text: body };
    return head || body ? { text: head || body } : null;
  }

  board("main", 1, 0);

  // Anything not reached from the main board but still owned by a card that exists
  // (a card on a board nothing opens any more). Boards whose card was deleted stay out.
  const owners = new Map<string, StoryNode>();
  for (const c of canvases.values()) for (const n of c.nodes) {
    const key = boardKeyOf(n);
    if (key && !owners.has(key)) owners.set(key, n);
  }
  const strays = [...canvases.keys()].filter((k) => !seen.has(k) && owners.has(k) && (canvases.get(k)?.nodes.length ?? 0) > 0);
  if (strays.length) {
    blocks.push({ kind: "heading", level: 1, text: "Other boards", depth: 0 });
    for (const k of strays) if (!seen.has(k)) section(owners.get(k)!, 2, 1);
  }

  return { title: plain(title) || "Untitled story", blocks };
}
