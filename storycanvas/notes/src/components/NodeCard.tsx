"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import {
  FileText,
  MapPin,
  Folder,
  BookOpen,
  Archive,
  Box,
  List as ListIcon,
  Image as ImageIcon,
  StickyNote,
  Flag,
  Users,
  ChevronRight,
  X,
  Plus,
  Lock,
  Upload,
  CornerRightDown,
  SlidersHorizontal,
  Trash2,
  Pencil,
  Link2,
  Unlink2,
} from "lucide-react";
import type { NodeType, StoryNode } from "@/lib/types";
import type { BoardActions, LockedNodeInfo } from "./CanvasView";
import RelationshipEditor from "./RelationshipEditor";
import TypeIcon from "./TypeIcon";
import CustomTypeIcon from "./CustomTypeIcon";
import { getImageUrl, IMAGE_TYPES } from "@/lib/storage";
import { ChartPie } from "lucide-react";
import DrawingCard from "./DrawingCard";
import ShapeCard from "./ShapeCard";
import ChartBody from "./ChartBody";
import { useCharacterLink, type LinkInfo } from "@/lib/use-character-link";
import { displayZIndex } from "@/lib/board-layout";
import { useCanvasStore } from "@/lib/store";

const FOLDER_ICONS = { folder: Folder, book: BookOpen, archive: Archive, box: Box } as const;

// A floor under rendered size for the types that carry real body content —
// found on Stella's own real board, where cards with a small stored height
// (some pre-existing data, some just dragged small) read as cramped
// fragments stacked edge to edge rather than normal-looking cards. Only
// clamps the on-screen size; the stored node.width/height are untouched.
const MIN_RENDER_SIZE: Partial<Record<NodeType, { w: number; h: number }>> = {
  text: { w: 240, h: 120 },
  event: { w: 240, h: 120 },
  // A relationship map needs real room — at the old 600×400 default it
  // could still read as a handful of overlapping "blobs" rather than a
  // legible mini canvas once there were more than a few characters.
  "relationship-canvas": { w: 480, h: 360 },
};

/** The box a card actually occupies on screen (stored size, floored as above) — what alignment snapping lines up. */
export function renderedSize(node: StoryNode): { w: number; h: number } {
  const min = MIN_RENDER_SIZE[node.type ?? "text"];
  return min ? { w: Math.max(node.width, min.w), h: Math.max(node.height, min.h) } : { w: node.width, h: node.height };
}

// What a list's "+" can add. No "List": a list inside a list shows as a plain row that can't be
// opened or filled.
const TYPE_ADD_CHOICES: { type: NodeType; label: string }[] = [
  { type: "character", label: "Character" },
  { type: "location", label: "Location" },
  { type: "text", label: "Text card" },
  { type: "folder", label: "Folder" },
  { type: "compact-text", label: "Sticky note" },
];

/** How long typing pauses before the words are written into the board (and so get autosaved). */
const DRAFT_PUSH_MS = 400;

const isTouch = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
// Whether the card was already selected when this finger came down (pressing selects it).
let pressedSelected = false;
let pressAt = { x: 0, y: 0 };
const notePress = (e: { currentTarget: Element; clientX: number; clientY: number }) => {
  pressedSelected = !!e.currentTarget.closest("[data-selected]");
  pressAt = { x: e.clientX, y: e.clientY };
};
// On cards that open, double-click means "open" (it used to start renaming the name you
// double-clicked, which is why getting into a profile felt hard). Renaming moved to a slow
// second click on a selected card's name; it waits out the double-click window first.
let pendingEdit: ReturnType<typeof setTimeout> | null = null;
function cancelPendingEdit() {
  if (pendingEdit) clearTimeout(pendingEdit);
  pendingEdit = null;
}
function schedulePendingEdit(fn: () => void) {
  cancelPendingEdit();
  pendingEdit = setTimeout(() => {
    pendingEdit = null;
    fn();
  }, 320);
}

// Drawings and shapes have no card chrome at all — they draw their own. Dispatched here, before
// any hooks run, so CardNode's hooks are always called in the same order.
export default function NodeCard(props: Parameters<typeof CardNode>[0]) {
  const { node } = props;
  if (node.type === "drawing" || node.type === "shape") {
    const Own = node.type === "drawing" ? DrawingCard : ShapeCard;
    const { selected, actions, onMouseDownMove, onMouseDownResize, onSelect, onOpenInspector, readOnly, lockedBy } = props;
    return <Own node={node} selected={selected} actions={actions} onMouseDownMove={onMouseDownMove} onMouseDownResize={onMouseDownResize} onSelect={onSelect} onOpenInspector={onOpenInspector} readOnly={readOnly} lockedBy={lockedBy} />;
  }
  return <CardNode {...props} />;
}

function CardNode({
  node,
  allNodes,
  allCharacters,
  selected,
  actions,
  onMouseDownMove,
  onMouseDownResize,
  onSelect,
  onStartConnect,
  onOpenInspector,
  readOnly = false,
  lockedBy,
}: {
  node: StoryNode;
  allNodes: StoryNode[];
  allCharacters: { id: string; name: string; profileImageUrl?: string }[];
  selected: boolean;
  actions: BoardActions;
  onMouseDownMove: (e: MouseEvent) => void;
  onMouseDownResize: (e: MouseEvent) => void;
  onSelect: () => void;
  onStartConnect: (e: MouseEvent) => void;
  onOpenInspector: (anchor: { x: number; y: number }) => void;
  readOnly?: boolean;
  lockedBy?: LockedNodeInfo;
}) {
  const [editing, setEditing] = useState<"text" | "content" | "title" | "summary" | "durationText" | null>(null);
  const [draft, setDraft] = useState("");

  // Two-tier coloring: a node's own "sub color" (node.color, set from the
  // inspector) wins when set; otherwise every card falls back to the
  // story's "main color" (the --color-node-default custom property the
  // palette system writes — see lib/color-palette.ts).
  const accent = node.color || "var(--color-node-default)";
  const type = node.type ?? "text";
  // A linked card shows (and opens) its original; a link whose original was deleted can't open.
  const link = useCharacterLink(node);
  const shown = link?.shown ?? node;
  const missing = !!link && !link.original;
  const isOpenable = !missing && (type === "folder" || type === "location" || type === "character" || (type === "event" && !!node.linkedCanvasId));
  const open = () => {
    cancelPendingEdit();
    actions.openNode(link?.original ?? node);
  };
  const pinnedLocked = node.settings?.locked;
  // Three distinct reasons editing can't start here: this card is pinned
  // locked by its owner, someone else is editing it right now (field lock
  // broadcast), or this viewer has read-only access to the whole story.
  const editBlocked = pinnedLocked || readOnly || !!lockedBy;

  // Words being typed are written into the board while you type (after a short pause, and right
  // away if the tab is hidden or closed), so closing the tab mid-sentence can't lose them. The
  // whole edit is still one undo step: see finishDraft in StoryBoard.
  const session = useRef<{ field: NonNullable<typeof editing>; original: string; pushed: string | null; latest: string } | null>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  function pushDraft() {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = null;
    const s = session.current;
    if (!s || !actionsRef.current.draftNode || s.latest === (s.pushed ?? s.original)) return;
    s.pushed = s.latest;
    actionsRef.current.draftNode(node.id, { [s.field]: s.latest } as Partial<StoryNode>);
  }
  function updateDraft(value: string) {
    setDraft(value);
    if (!session.current) return;
    session.current.latest = value;
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(pushDraft, DRAFT_PUSH_MS);
  }
  useEffect(() => {
    if (!editing) return;
    const flushNow = () => {
      pushDraft();
      void useCanvasStore.getState().flushAll();
    };
    const onVisibility = () => document.visibilityState === "hidden" && flushNow();
    window.addEventListener("pagehide", flushNow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flushNow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  // Unmounted mid-edit (board switched, card removed): keep what was typed, as one undo step.
  useEffect(
    () => () => {
      const s = session.current;
      if (draftTimer.current) clearTimeout(draftTimer.current);
      session.current = null;
      if (!s) return;
      const a = actionsRef.current;
      const patch = { [s.field]: s.latest } as Partial<StoryNode>;
      if (s.pushed !== null && a.finishDraft) a.finishDraft(node.id, { [s.field]: s.original } as Partial<StoryNode>, patch);
      else if (s.latest !== s.original) a.editNode(node.id, patch);
      a.unlockNode(node.id);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  function startEdit(field: typeof editing) {
    if (editBlocked || !field) return;
    const value = (shown[field as keyof StoryNode] as string) ?? "";
    setDraft(value);
    setEditing(field);
    session.current = { field, original: value, pushed: null, latest: value };
    actions.lockNode(node.id, field);
  }
  function commitEdit() {
    const s = session.current;
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = null;
    session.current = null;
    if (editing) {
      const patch = { [editing]: draft } as Partial<StoryNode>;
      if (s && s.pushed !== null && actions.finishDraft) actions.finishDraft(node.id, { [s.field]: s.original } as Partial<StoryNode>, patch);
      else actions.editNode(node.id, patch);
    }
    setEditing(null);
    actions.unlockNode(node.id);
  }

  const edit = { editing, draft, setDraft: updateDraft, startEdit, commitEdit, onOpen: isOpenable ? open : undefined };
  const minSize = MIN_RENDER_SIZE[type];
  const renderWidth = minSize ? Math.max(node.width, minSize.w) : node.width;
  const renderHeight = minSize ? Math.max(node.height, minSize.h) : node.height;

  return (
    <div
      data-node-id={node.id}
      data-selected={selected || undefined}
      onMouseDown={(e) => {
        if (editing || e.button !== 0) return;
        if ((e.target as HTMLElement).closest('input, textarea, select, button, [contenteditable="true"]')) return;
        // A move gesture must not also start the browser's native text selection.
        e.preventDefault();
        onMouseDownMove(e);
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onDoubleClick={(e) => {
        // Double-click anywhere on a folder/character/location card opens it.
        if (!isOpenable || editing) return;
        if ((e.target as HTMLElement).closest('input, textarea, select, button, [contenteditable="true"]')) return;
        e.stopPropagation();
        open();
      }}
      title={isOpenable && selected ? "Double-click to open" : undefined}
      className={`${type === "table" ? "table-node" : "rounded-2xl emboss"} absolute flex flex-col transition-shadow ${missing ? "border-dashed opacity-80" : ""} ${
        selected ? (type === "table" ? "outline outline-2 outline-gold-500" : "shadow-card-hover ring-2 ring-gold-500") : ""
      }`}
      style={{
        left: node.x,
        top: node.y,
        width: renderWidth,
        height: renderHeight,
        zIndex: selected ? 50 : displayZIndex(node.zIndex),
        cursor: editBlocked ? "default" : "var(--cursor-grab)",
      }}
    >
      {/* Clips body content (image corners, long text) to the card's rounded
          shape — kept separate from the outer div so badges/handles that
          deliberately sit partway outside the card (the lock badge, the
          connector dot) aren't clipped along with it. Found by actually
          looking at a locked-node screenshot: the badge was cut in half. */}
      <div className={`flex h-full min-h-0 flex-1 flex-col ${type === "table" ? "" : "overflow-hidden rounded-2xl"}`}>
        {/* Image and table nodes ARE their content — no accent bar, no
            title chrome, full bleed. Everything else keeps the header
            strip (a table's own header row already carries the color). */}
        {type !== "image" && type !== "table" && <div className="h-[3px] w-full flex-none" style={{ background: accent }} />}

        {selected && !readOnly && (
          <div className="absolute right-0 bottom-full mb-1 z-10 flex items-center gap-1" data-node-controls>
            {pinnedLocked && <Lock size={11} className="text-ink-500" />}
            {isOpenable && !editBlocked && (
              <button
                title="Rename"
                aria-label="Rename"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  startEdit(type === "event" ? "title" : "text");
                }}
                className="rounded-full bg-editor-raised/80 p-1 text-ink-500 hover:bg-bibliarch-blue/15 hover:text-bibliarch-blue"
              >
                <Pencil size={12} />
              </button>
            )}
            {/* The explicit, deliberate trigger for the style panel — it
                used to open the instant ANY card was selected (including
                mid-drag), popping up far from wherever you'd clicked.
                Found by actually using it: it felt random and unwanted. */}
            <button
              title="Style this card"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                const r = e.currentTarget.getBoundingClientRect();
                onOpenInspector({ x: r.left, y: r.bottom + 6 });
              }}
              className="rounded-full bg-editor-raised/80 p-1 text-ink-500 hover:bg-bibliarch-blue/15 hover:text-bibliarch-blue"
            >
              <SlidersHorizontal size={12} />
            </button>
            <button
              title="Delete card (Del) — it goes to Recently deleted"
              aria-label="Delete card"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                actions.deleteNode(node.id);
              }}
              className="flex items-center gap-1 rounded-full bg-editor-raised/80 px-1.5 py-1 text-[11px] font-semibold text-ink-500 hover:bg-bibliarch-rose/15 hover:text-bibliarch-rose"
            >
              <Trash2 size={12} /> Delete
            </button>
          </div>
        )}

        {/* Navigation shares the body row; never add height or rewrite saved sizes for it. */}
        <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {type === "character" || type === "location" ? (
            <NameRow node={shown} typeColor={accent} link={link} {...edit} />
          ) : type === "folder" ? (
            <FolderBody node={node} {...edit} />
          ) : type === "list" ? (
            <ListBody node={node} allNodes={allNodes} actions={actions} readOnly={readOnly} {...edit} />
          ) : type === "table" ? (
            <TableBody node={node} actions={actions} showControls={selected && !editBlocked} readOnly={editBlocked} />
          ) : type === "relationship-canvas" ? (
            <>
              <TitleRow icon={<Users size={13} />} node={node} {...edit} />
              <RelationshipEditor node={node} allCharacters={allCharacters} onChange={(patch) => actions.editNode(node.id, patch)} readOnly={readOnly} />
            </>
          ) : type === "chart" ? (
            <>
              <TitleRow icon={<ChartPie size={13} />} node={node} {...edit} />
              <ChartBody node={node} actions={actions} selected={selected} readOnly={editBlocked} />
            </>
          ) : type === "image" ? (
            <ImageBody node={node} actions={actions} blocked={editBlocked} />
          ) : type === "compact-text" ? (
            <StickyBody node={node} {...edit} />
          ) : type === "event" ? (
            <EventBody node={node} {...edit} />
          ) : (
            <TextBody node={node} {...edit} />
          )}
        </div>

        {isOpenable && (
          // A real button shape (it used to read as plain blue text); bigger on touch screens.
          <button
            aria-label={`Open ${shown.text || shown.title || "Untitled"}`}
            title="Open (or double-click the card)"
            data-tour="open-card"
            data-open-card
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              open();
            }}
            className="mr-2.5 flex flex-none self-center items-center justify-center gap-0.5 rounded-full border border-bibliarch-blue/25 bg-bibliarch-blue/10 py-1 pl-2.5 pr-1.5 text-[12px] font-semibold text-bibliarch-blue hover:border-transparent hover:bg-bibliarch-blue hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-bibliarch-blue"
          >
            Open <ChevronRight size={15} />
          </button>
        )}
        </div>
      </div>

      {lockedBy && (
        <div className="pop-in absolute -top-2.5 left-2 z-10 flex items-center gap-1 rounded-full solid-chip px-2 py-0.5 text-[10px] shadow-card">
          <Lock size={9} />
          {lockedBy.username} is editing
        </div>
      )}

      {selected && type !== "line" && !readOnly && (
        <>
          <div
            onMouseDown={onStartConnect}
            title="Drag this gold dot onto another card to link them"
            className="absolute -right-2 top-1/2 h-4 w-4 -translate-y-1/2 cursor-crosshair rounded-full border-2 border-white bg-gold-500"
          />
          <div title="Resize card" onMouseDown={onMouseDownResize} className="absolute -bottom-3 -right-3 h-3 w-3 cursor-nwse-resize rounded-sm border-b-2 border-r-2 border-ink-500/40" />
        </>
      )}
    </div>
  );
}

type EditProps = {
  editing: "text" | "content" | "title" | "summary" | "durationText" | null;
  draft: string;
  setDraft: (s: string) => void;
  startEdit: (f: "text" | "content" | "title" | "summary" | "durationText") => void;
  commitEdit: () => void;
  /** Set on cards that open: double-click opens instead of renaming. */
  onOpen?: () => void;
};

function EditableField({
  node,
  field,
  editing,
  draft,
  setDraft,
  startEdit,
  commitEdit,
  onOpen,
  as = "input",
  className = "",
  placeholder = "",
}: EditProps & { node: StoryNode; field: "text" | "content" | "title" | "summary" | "durationText"; as?: "input" | "textarea"; className?: string; placeholder?: string }) {
  const value = (node[field] as string) ?? "";
  if (editing === field) {
    return as === "textarea" ? (
      <textarea
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitEdit}
        onMouseDown={(e) => e.stopPropagation()}
        className={`w-full resize-none border-none bg-transparent text-[12.5px] leading-snug text-ink-700 outline-none ${className}`}
      />
    ) : (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitEdit}
        onKeyDown={(e) => e.key === "Enter" && commitEdit()}
        onMouseDown={(e) => e.stopPropagation()}
        className={`w-full border-none bg-transparent outline-none ${className}`}
      />
    );
  }
  const Tag = as === "textarea" ? "p" : "span";
  return (
    <Tag
      onDoubleClick={(e) => {
        if (onOpen) return; // the card itself opens on double-click
        e.stopPropagation();
        startEdit(field);
      }}
      onPointerDown={notePress}
      onClick={(e) => {
        if (!pressedSelected) return;
        // Phones have no reliable double-click: the first tap selects the card, the next one edits.
        if (isTouch()) {
          e.stopPropagation();
          startEdit(field);
          return;
        }
        // A drag that ends on the name is not a click to rename.
        if (!onOpen || Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) > 4) return;
        e.stopPropagation();
        schedulePendingEdit(() => startEdit(field));
      }}
      className={`${className} ${value ? "" : "text-ink-500/50"}`}
    >
      {value || (isTouch() ? placeholder?.replace("Double-click", "Tap twice") : placeholder)}
    </Tag>
  );
}

function TitleRow({ icon, node, ...edit }: { icon: React.ReactNode; node: StoryNode } & EditProps) {
  return (
    <div className="flex items-center gap-1.5 px-3 pt-2.5">
      <span className="text-ink-500/70">{icon}</span>
      <EditableField node={node} field="text" {...edit} className="truncate font-display text-[13.5px] font-semibold text-ink-900" placeholder="Untitled" />
    </div>
  );
}

function TextBody({ node, ...edit }: { node: StoryNode } & EditProps) {
  return (
    <>
      <TitleRow icon={<FileText size={13} />} node={node} {...edit} />
      <EditableField node={node} field="content" as="textarea" {...edit} className="flex-1 px-3 pb-2.5" placeholder="Double-click to write…" />
    </>
  );
}

function FolderBody({ node, ...edit }: { node: StoryNode } & EditProps) {
  const Icon = FOLDER_ICONS[(node.settings?.icon ?? "folder") as keyof typeof FOLDER_ICONS] ?? Folder;
  return (
    <>
      <TitleRow icon={node.customTemplateId ? <CustomTypeIcon displayType="folder" size={15} /> : <Icon size={13} />} node={node} {...edit} />
      <EditableField node={node} field="content" as="textarea" {...edit} className="flex-1 px-3 pb-2.5" placeholder="What belongs in here…" />
    </>
  );
}

function StickyBody({ node, ...edit }: { node: StoryNode } & EditProps) {
  return (
    <div className="flex h-full items-center gap-1.5 px-3">
      <StickyNote size={12} className="flex-none text-ink-500/60" />
      <EditableField node={node} field="text" {...edit} className="truncate text-[12.5px] font-semibold text-ink-900" placeholder="Untitled" />
    </div>
  );
}

function EventBody({ node, ...edit }: { node: StoryNode } & EditProps) {
  return (
    <>
      <div className="flex items-center gap-1.5 px-3 pt-2.5">
        <Flag size={13} className="text-ink-500/70" />
        <EditableField node={node} field="title" {...edit} className="truncate font-display text-[13.5px] font-semibold text-ink-900" placeholder="Untitled event" />
      </div>
      {node.durationText !== undefined && (
        <EditableField node={node} field="durationText" {...edit} className="mx-3 mt-0.5 font-mono text-[10.5px] text-ink-500" placeholder="when…" />
      )}
      <EditableField node={node} field="summary" as="textarea" {...edit} className="flex-1 px-3 pb-2.5 text-[12.5px] leading-snug text-ink-700" placeholder="What happens…" />
    </>
  );
}

function NameRow({ node, typeColor, link, ...edit }: { node: StoryNode; typeColor: string; link?: LinkInfo | null } & EditProps) {
  const shape = node.settings?.picture_shape === "square" ? "rounded-md" : node.settings?.picture_shape === "rounded" ? "rounded-xl" : "rounded-full";
  const portrait = getImageUrl(node.profileImageUrl);
  const missing = !!link && !link.original;
  const kind = node.type === "location" ? "place" : "character";
  return (
    <div className="flex h-full items-center gap-2.5 px-2.5">
      <div className={`flex h-10 w-10 flex-none items-center justify-center ${shape} text-[11px] font-semibold text-white`} style={{ background: missing ? "#8b8b8b" : typeColor }}>
        {missing ? (
          <Unlink2 size={16} />
        ) : portrait ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={portrait} alt="" className={`h-full w-full object-cover ${shape}`} />
        ) : node.type === "location" ? (
          node.locationIcon || <MapPin size={16} />
        ) : (
          (node.text || "?").slice(0, 2).toUpperCase()
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        {missing ? (
          <span className="truncate font-display text-[13.5px] font-semibold text-ink-500 line-through">{node.text || "Untitled"}</span>
        ) : (
          <EditableField node={node} field="text" {...edit} className="truncate font-display text-[13.5px] font-semibold text-ink-900" placeholder="Untitled" />
        )}
        {link && (
          <span
            className={`flex min-w-0 items-center gap-1 text-[10.5px] ${missing ? "text-bibliarch-rose" : "text-ink-500"}`}
            title={missing ? `The original ${kind} was deleted. Delete this link, or undo the delete.` : `A link to ${node.text || "this " + kind} on ${link.board}. Edits show everywhere.`}
          >
            <Link2 size={10} className="flex-none" />
            <span className="truncate">{missing ? `Missing ${kind}: original deleted` : `from ${link.board}`}</span>
          </span>
        )}
        {/* A taller link card has room for the original's summary too. */}
        {link?.original && node.content?.trim() && node.height >= 96 && (
          <span className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-ink-700">{node.content}</span>
        )}
      </div>
    </div>
  );
}

// The image IS the node — no header, no padding, no background box. Fills
// the card exactly, edge to edge, clipped to its rounded corners by the
// parent wrapper. A caption, if there is one, sits as a small legible
// overlay at the bottom rather than a separate chrome row.
function ImageBody({ node, actions, blocked }: { node: StoryNode; actions: BoardActions; blocked: boolean }) {
  const url = getImageUrl(node.imageUrl);
  const [busy, setBusy] = useState(false);
  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = ""; // picking the same file again (after a failed try) must still count
    if (!file) return;
    setBusy(true);
    try {
      await actions.uploadNodeImage(node.id, file);
    } finally {
      setBusy(false);
    }
  }
  // The image IS the node — no caption, no fade, nothing drawn over it.
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt="" draggable={false} className="h-full w-full" style={{ objectFit: node.settings?.image_fit || "cover" }} />
    );
  }
  return (
    <label
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        // A view-only board says why, instead of opening a picker that can't do anything.
        if (blocked || busy) {
          e.preventDefault();
          if (blocked) actions.explainReadOnly?.();
        }
      }}
      aria-busy={busy || undefined}
      className={`flex h-full w-full flex-col items-center justify-center gap-1.5 bg-ink-900/4 text-ink-500 ${busy ? "cursor-progress" : "cursor-pointer"}`}
    >
      <ImageIcon size={18} />
      <span className="flex items-center gap-1 text-[11.5px]">
        {busy ? "Uploading…" : <><Upload size={12} /> Click to add an image</>}
      </span>
      {/* Only kinds the picture store accepts; Safari then turns iPhone HEIC photos into JPEG itself. */}
      <input type="file" accept={IMAGE_TYPES.join(",")} className="sr-only" tabIndex={-1} onChange={onPick} />
    </label>
  );
}

// A real table: ruled cells on every side, a shaded header row tinted from
// the node's own color, zebra striping, and row/column delete affordances
// — not the bare borderless input grid this used to be.
function TableBody({ node, actions, showControls, readOnly = false }: { node: StoryNode; actions: BoardActions; showControls: boolean; readOnly?: boolean }) {
  const rows = node.tableData && node.tableData.length > 0 ? node.tableData : [{ "Column A": "", "Column B": "" }];
  const columns = Object.keys(rows[0] ?? {});
  const accent = node.color || "var(--color-node-default)";
  // Every edit builds on the rows as last written, not the ones captured at
  // render: dragging the grow handle adds a row AND a column in one event,
  // and with the render-time copy the column add silently dropped the row.
  const latest = useRef(rows);
  latest.current = rows;

  function commit(nextRows: Record<string, string>[]) {
    latest.current = nextRows;
    actions.editNode(node.id, { tableData: nextRows });
  }
  function cols() {
    return Object.keys(latest.current[0] ?? {});
  }
  function setCell(r: number, col: string, value: string) {
    commit(latest.current.map((row, i) => (i === r ? { ...row, [col]: value } : row)));
  }
  function addRow() {
    const blank = Object.fromEntries(cols().map((c) => [c, ""]));
    commit([...latest.current, blank]);
  }
  function removeRow(r: number) {
    commit(latest.current.filter((_, i) => i !== r));
  }
  function addColumn() {
    // The old "Column + next letter" reused an existing name after a delete (A, C → "Column C")
    // and blanked that column's contents. Pick a name that isn't taken.
    const taken = new Set(cols());
    let i = taken.size;
    let nextCol = "";
    do nextCol = `Column ${i < 26 ? String.fromCharCode(65 + i) : i + 1}`;
    while (taken.has(nextCol) && ++i < 1000);
    commit(latest.current.map((row) => ({ ...row, [nextCol]: "" })));
  }
  function removeColumn(col: string) {
    if (cols().length <= 1) return;
    commit(latest.current.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => k !== col))));
  }
  function renameColumn(oldName: string, newName: string): boolean {
    if (!newName || newName === oldName) return false;
    // Renaming onto an existing column merged the two and lost one column's text.
    if (cols().includes(newName)) return false;
    commit(
      latest.current.map((row) => {
        const entries = Object.entries(row).map(([k, v]) => (k === oldName ? [newName, v] : [k, v]));
        return Object.fromEntries(entries) as Record<string, string>;
      })
    );
    return true;
  }

  // The table IS the node — no title bar, no margin around it, matching
  // the image treatment. Its own header row carries the "this is a table"
  // signal already; nothing else needs to.
  return (
    <div className="relative flex h-full flex-col">
      <div className="scrollbar-thin flex-1 overflow-auto">
        <table className="h-full w-full flex-none border-collapse text-[11.5px]" style={node.columnWidths ? { tableLayout: "fixed" } : undefined}>
        {/* Saved column widths (percent, as storycanvas stored them); the last col is the row-delete control. */}
        {node.columnWidths && (
          <colgroup>
            {columns.map((c) => <col key={c} style={{ width: `${node.columnWidths![c] ?? 100 / columns.length}%` }} />)}
            <col style={{ width: 24 }} />
          </colgroup>
        )}
        {/* Template tables (e.g. a character's details) use internal names like col1/col2; storycanvas never showed those as headings.
            They stay hidden even while the card is selected: popping a header row in on the first click shoved every
            row down ~28px under the cursor, so the click meant for one cell landed in another (feedback item 12). */}
        {!columns.every((c) => /^col\d+$/.test(c)) && node.settings?.show_header_row !== false && (
        <thead className="h-7">
          <tr>
            {columns.map((col) => (
              <ColumnHeader key={col} name={col} accent={accent} onRename={(n) => renameColumn(col, n)} onRemove={() => removeColumn(col)} canRemove={columns.length > 1 && !readOnly} readOnly={readOnly} />
            ))}
            <th className="w-6 border-b" style={{ borderColor: accent, background: `color-mix(in oklab, ${accent} 16%, var(--editor-card-bg, white))` }} />
          </tr>
        </thead>
        )}
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} className="group" style={{ background: r % 2 ? "rgba(0,0,0,0.018)" : "transparent" }}>
              {columns.map((col, c) => (
                <td
                  key={col}
                  className="px-2 py-1 text-ink-700"
                  style={{ borderBottom: "1px solid rgba(0,0,0,0.08)", borderRight: c < columns.length - 1 ? "1px solid rgba(0,0,0,0.08)" : undefined }}
                >
                  <TableCell
                    value={row[col] ?? ""}
                    readOnly={readOnly}
                    onChange={(v) => setCell(r, col, v)}
                    onFocus={() => actions.lockNode(node.id, "tableData")}
                    onBlur={() => actions.unlockNode(node.id)}
                  />
                </td>
              ))}
              <td className="border-b border-l border-ink-900/8 text-center">
                {!readOnly && (
                  <button
                    title="Delete row"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => removeRow(r)}
                    className="touch-show-x text-ink-500/0 hover:text-bibliarch-rose group-hover:text-ink-500/60"
                  >
                    <X size={11} />
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
        </table>
      </div>
      {showControls && <TableGrowHandle accent={accent} onAddRow={addRow} onAddColumn={addColumn} />}
    </div>
  );
}

// While a cell has focus it shows what you're typing, not the stored value
// coming back through a re-render — so a save, a collaborator's broadcast or
// an undo elsewhere can't reset the caret or swallow keystrokes mid-word.
function TableCell({ value, readOnly, onChange, onFocus, onBlur }: { value: string; readOnly: boolean; onChange: (v: string) => void; onFocus: () => void; onBlur: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      value={draft ?? value}
      readOnly={readOnly}
      onFocus={() => {
        if (readOnly) return;
        setDraft(value);
        onFocus();
      }}
      onChange={(e) => {
        if (readOnly) return;
        setDraft(e.target.value);
        onChange(e.target.value);
      }}
      onBlur={() => {
        if (draft === null) return;
        setDraft(null);
        onBlur();
      }}
      onMouseDown={(e) => e.stopPropagation()}
      className="w-full bg-transparent outline-none"
    />
  );
}

// A spreadsheet-style fill handle, replacing separate "+row"/"+column"
// buttons — drag down for a row, right for a column, diagonally for both,
// one add per ~28/90px crossed.
function TableGrowHandle({ accent, onAddRow, onAddColumn }: { accent: string; onAddRow: () => void; onAddColumn: () => void }) {
  const dragRef = useRef<{ x: number; y: number; rows: number; cols: number } | null>(null);

  function onMouseDown(e: MouseEvent<HTMLDivElement>) {
    e.stopPropagation();
    e.preventDefault();
    dragRef.current = { x: e.clientX, y: e.clientY, rows: 0, cols: 0 };
    function onMove(ev: globalThis.MouseEvent) {
      const d = dragRef.current;
      if (!d) return;
      const wantRows = Math.max(0, Math.floor((ev.clientY - d.y) / 28));
      const wantCols = Math.max(0, Math.floor((ev.clientX - d.x) / 90));
      while (d.rows < wantRows) {
        onAddRow();
        d.rows++;
      }
      while (d.cols < wantCols) {
        onAddColumn();
        d.cols++;
      }
    }
    function onUp() {
      dragRef.current = null;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  // Bottom-LEFT, not bottom-right — every card already has its own
  // whole-card resize handle in that corner (NodeCard.tsx), which sits on
  // top in DOM stacking order and silently ate every drag meant for this
  // one when both lived in the same spot. Found by actually dragging it.
  return (
    <div
      onMouseDown={onMouseDown}
      title="Drag down for a row, right for a column"
      className="absolute -bottom-6 left-0 flex h-5 w-5 cursor-nwse-resize items-center justify-center rounded-md text-white shadow-card"
      style={{ background: accent }}
    >
      <CornerRightDown size={12} />
    </div>
  );
}

function ColumnHeader({
  name,
  accent,
  onRename,
  onRemove,
  canRemove,
  readOnly = false,
}: {
  name: string;
  accent: string;
  onRename: (n: string) => boolean;
  onRemove: () => void;
  canRemove: boolean;
  readOnly?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <th
      className="group border-b px-2 py-1 text-left font-semibold text-ink-900"
      style={{ borderColor: accent, background: `color-mix(in oklab, ${accent} 16%, var(--editor-card-bg, white))` }}
    >
      <div className="flex items-center gap-1">
        <input
          ref={ref}
          defaultValue={name}
          readOnly={readOnly}
          onBlur={(e) => {
            // A refused rename (empty, or a name another column has) snaps back instead of lingering.
            if (!onRename(e.target.value.trim())) e.target.value = name;
          }}
          onMouseDown={(e) => e.stopPropagation()}
          className="w-full min-w-0 flex-1 bg-transparent outline-none"
        />
        {canRemove && (
          <button
            onMouseDown={(e) => e.stopPropagation()}
            onClick={onRemove}
            className="touch-show-x flex-none text-ink-500/0 hover:text-bibliarch-rose group-hover:text-ink-500/60"
          >
            <X size={10} />
          </button>
        )}
      </div>
    </th>
  );
}

function ListBody({
  node,
  allNodes,
  actions,
  readOnly = false,
  ...edit
}: { node: StoryNode; allNodes: StoryNode[]; actions: BoardActions; readOnly?: boolean } & EditProps) {
  const [addingMember, setAddingMember] = useState(false);
  const children = (node.childIds ?? []).map((id) => allNodes.find((n) => n.id === id)).filter(Boolean) as StoryNode[];
  const grid = node.layoutMode === "grid" || node.layoutMode === "two-columns";

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-3 pt-2.5">
        <div className="flex items-center gap-1.5">
          <ListIcon size={13} className="text-ink-500/70" />
          <EditableField node={node} field="text" {...edit} className="truncate font-display text-[13.5px] font-semibold text-ink-900" placeholder="Untitled" />
        </div>
        {!readOnly && (
        <button
          title="Add list member"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            setAddingMember(!addingMember);
          }}
          className="mr-6 flex-none rounded-full p-0.5 text-ink-500 hover:bg-ink-900/5"
        >
          <Plus size={14} />
        </button>
        )}
      </div>
      {addingMember && !readOnly && (
        <div onMouseDown={(e) => e.stopPropagation()} className="mx-3 mt-1 flex flex-wrap gap-1">
          {TYPE_ADD_CHOICES.map((c) => (
            <button
              key={c.type}
              onClick={() => {
                actions.addMemberToList(node.id, c.type);
                setAddingMember(false);
              }}
              className="rounded-md bg-ink-900/5 px-1.5 py-0.5 text-[10.5px] text-ink-700 hover:bg-ink-900/10"
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      <div className={`scrollbar-thin mt-1.5 flex-1 overflow-auto px-2 pb-2 ${grid ? "grid grid-cols-2 gap-1.5" : "flex flex-col gap-1"}`}>
        {children.map((child) => (
          <ListMemberRow key={child.id} child={child} actions={actions} readOnly={readOnly} />
        ))}
        {children.length === 0 && !addingMember && <p className="px-1 text-[11.5px] text-ink-500/60">{readOnly ? "Empty" : "Empty — + to add a card, or drag one in."}</p>}
      </div>
    </div>
  );
}

const LIST_OPENABLE = new Set<NodeType>(["folder", "location", "character"]);

// A member reads as its own small node — the type's real icon in a colored
// badge, not a generic bullet — and openable types (folder/location/
// character) actually open on click, the same as their full-size cousins.
function ListMemberRow({ child: member, actions, readOnly = false }: { child: StoryNode; actions: BoardActions; readOnly?: boolean }) {
  // A linked card in a list shows and opens its original, like it does on the board.
  const link = useCharacterLink(member);
  const child = link?.shown ?? member;
  const [renaming, setRenaming] = useState(false);
  const [val, setVal] = useState(child.text);
  const portrait = getImageUrl(child.profileImageUrl);
  const accent = child.color || "var(--color-node-default)";
  const openable = LIST_OPENABLE.has(child.type ?? "text") && !(link && !link.original);
  // A single click opens after a short pause, so a double-click on the name can rename instead
  // (opening at once unmounted the row before the second click landed).
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelOpen = () => {
    if (openTimer.current) clearTimeout(openTimer.current);
    openTimer.current = null;
  };
  useEffect(() => cancelOpen, []);

  return (
    <div
      className={`group flex flex-none items-center gap-2.5 rounded-xl border border-ink-900/8 bg-editor-raised px-3 py-3 shadow-card ${openable ? "cursor-pointer hover:border-ink-900/20 hover:shadow-card-hover" : ""}`}
      onClick={(e) => {
        if (!openable) return;
        cancelOpen();
        if (e.detail > 1) return; // the second click of a double-click
        const target = link?.original ?? member;
        openTimer.current = setTimeout(() => {
          openTimer.current = null;
          actions.openNode(target);
        }, 260);
      }}
      title={link ? (link.original ? `Linked from ${link.board}` : "The original was deleted") : undefined}
    >
      <div className="flex h-9 w-9 flex-none items-center justify-center overflow-hidden rounded-lg text-white" style={{ background: accent }}>
        {child.type === "character" && portrait ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={portrait} alt="" className="h-full w-full object-cover" />
        ) : (
          <TypeIcon type={child.type} size={18} />
        )}
      </div>
      {renaming ? (
        <input
          autoFocus
          value={val}
          onChange={(e) => setVal(e.target.value)}
          onBlur={() => {
            actions.editNode(child.id, { text: val });
            setRenaming(false);
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="flex-1 truncate bg-transparent text-[13.5px] outline-none"
        />
      ) : (
        <span
          onDoubleClick={(e) => {
            if (readOnly) return;
            e.stopPropagation();
            cancelOpen();
            setRenaming(true);
          }}
          onPointerDown={notePress}
          onClick={(e) => {
            if (readOnly || !isTouch() || !pressedSelected) return;
            e.stopPropagation();
            cancelOpen();
            setRenaming(true);
          }}
          className="flex-1 truncate font-display text-[13.5px] font-semibold text-ink-900"
        >
          {child.text || "Untitled"}
        </span>
      )}
      {openable && <ChevronRight size={15} className="flex-none text-ink-500/40" />}
      {!readOnly && (
        <button
          title="Take out of the list"
          aria-label="Take out of the list"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            actions.removeFromList(member.id);
          }}
          className="touch-show-x flex-none text-ink-500/0 group-hover:text-ink-500/60 hover:!text-bibliarch-rose"
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
}
