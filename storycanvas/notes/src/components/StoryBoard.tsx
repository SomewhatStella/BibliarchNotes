"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useCanvasStore } from "@/lib/store";
import { saveBeforeLeaving } from "@/lib/workspace-navigation";
import { newNode } from "@/lib/node-factory";
import { uploadNodeImage } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";
import { getStoryAccess, type StoryRole } from "@/lib/collaboration";
import { useRealtimeCanvas, useStoryCoordination, usePresence, type LockedNode } from "@/lib/realtime";
import { exportStory, loadStoryDoc, type ExportFormat } from "@/lib/export";
import { migrateLegacyImages } from "@/lib/migrate-images";
import { applyPaletteToDOM, isDefaultPalette, normalizePalette, type ColorPalette } from "@/lib/color-palette";
import type { ConnectionType, NodeType, StoryConnection, StoryNode } from "@/lib/types";
import CanvasView, { type CanvasViewport, type BoardActions } from "./CanvasView";
import { BookOpen, IdCard } from "lucide-react";
import Toolbar from "./Toolbar";
import Sidebar from "./Sidebar";
import SettingsPopup from "./SettingsPopup";
import NodeInspector from "./NodeInspector";
import ShareDialog from "./ShareDialog";
import FeedbackModal from "./FeedbackModal";
import PaletteEditor from "./PaletteEditor";
import CustomTypesDialog from "./CustomTypesDialog";
import { instantiateTemplate, snapshotInteriors, type CustomTemplate } from "@/lib/custom-templates";
import { boardTemplateKey, instantiateBoardTemplate } from "@/lib/board-templates";
import { useBoardHistory } from "@/lib/use-board-history";
import { boardOf, maybeSnapshot, markRestored, recordDeletedNode, type DeletedRecord, type SnapshotRecord } from "@/lib/safety-net";
import { captureDeleted } from "@/lib/restore";
import RecentlyDeletedPanel from "./RecentlyDeletedPanel";
import VersionHistoryPanel from "./VersionHistoryPanel";
import { generateId } from "@/lib/node-factory";
import { shapeDefaults } from "@/lib/shapes";
import { BOARD_TEMPLATES, templateBounds, type BoardTemplateKey } from "@/lib/family-tree";
import type { ShapeKind } from "@/lib/types";
import { boardKeyOf, findNode, linkFields, linkedEdits } from "@/lib/character-links";
import { nextZIndex, topLeftFreeSpot } from "@/lib/board-layout";
import { recallView, rememberView, viewKey } from "@/lib/view-memory";
import { persistRegistryMigration } from "@/lib/use-shared-relationships";
import LinkCharacterDialog from "./LinkCharacterDialog";
import TutorialTour, { tourSeen } from "./TutorialTour";
import EmptyBoardHint from "./EmptyBoardHint";
import { boardPicture, downloadBlob, safeFileName } from "@/lib/board-image";
import { storyTemplates } from "@/lib/story-templates";
import { tidyTemplateNodes } from "@/lib/board-templates";
import { findBoardPath, promptGuardKey, promptNoteTitle } from "@/lib/prompt-target";

type Crumb = { canvasType: string; label: string };



export default function StoryBoard({ storyId, storyTitle, userId }: { storyId: string; storyTitle: string; userId: string }) {
  const router = useRouter();
  const store = useCanvasStore();
  const [crumbs, setCrumbs] = useState<Crumb[]>([{ canvasType: "main", label: storyTitle }]);
  const viewport = useRef<CanvasViewport>({x:0,y:0,width:800,height:600});
  const onViewportChange = useCallback((next: CanvasViewport) => { viewport.current = next; }, []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedConnId, setSelectedConnId] = useState<string | null>(null);
  // Decoupled from selectedId on purpose — the inspector used to pop open
  // the instant any card was selected (even mid-drag), landing somewhere
  // unrelated to what was clicked. It now opens only from a card's own
  // explicit "style" button, anchored to that button's screen position.
  const [inspectorAnchor, setInspectorAnchor] = useState<{ nodeId: string; x: number; y: number } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  // "Moved X into Y" with Undo, after dropping a card onto a folder or character.
  // `stepId` is that drop's undo step; the button only shows while it's still the latest step.
  // `open` adds an "Open <board>" button that goes to where the card was moved.
  const [dropNotice, setDropNotice] = useState<{ text: string; stepId: number | null; open?: { label: string; target: StoryNode; from: string; nodeId: string; spot: { x: number; y: number } } } | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  useEffect(() => {
    if (!dropNotice) return;
    const t = setTimeout(() => setDropNotice(null), 6000);
    return () => clearTimeout(t);
  }, [dropNotice]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [connectMode, setConnectMode] = useState(false);
  const [gridSize, setGridSize] = useState(20);
  const [snap, setSnap] = useState(true);
  const [smartSnap, setSmartSnap] = useState(true);
  const [penMode, setPenMode] = useState(false);

  const [access, setAccess] = useState<{ isOwner: boolean; role: StoryRole } | null>(null);
  const [username, setUsername] = useState("");
  const [lockedNodes, setLockedNodes] = useState<Record<string, LockedNode>>({});
  const [kicked, setKicked] = useState(false);

  // The role decides whether anything may be written. Until it's known the board is read-only
  // and the store writes nothing (a viewer's refused saves used to loop "Couldn't save" forever).
  const applyAccess = useCallback(
    (a: { isOwner: boolean; role: StoryRole }) => {
      setAccess(a);
      useCanvasStore.getState().setCanEdit?.(storyId, a.role === "owner" || a.role === "editor");
      return a;
    },
    [storyId]
  );
  // A lookup that fails (offline, an overloaded database) is retried, and never read as "no access".
  // At first open the board stays read-only until the answer arrives, with a notice if it doesn't;
  // a later re-check that fails keeps the role already known.
  const [accessProblem, setAccessProblem] = useState(false);
  const checkAccess = useCallback(
    async (firstOpen: boolean) => {
      const waits = [1000, 3000, 8000];
      for (let attempt = 0; ; attempt++) {
        try {
          const a = applyAccess(await getStoryAccess(storyId));
          setAccessProblem(false);
          return a;
        } catch (err) {
          console.warn("Couldn't check access to this story:", err);
          if (attempt >= waits.length) break;
          await new Promise((r) => setTimeout(r, waits[attempt]));
        }
      }
      if (firstOpen) setAccessProblem(true);
      return null;
    },
    [storyId, applyAccess]
  );

  useEffect(() => {
    const loaded = store.loadStory(storyId);
    const role = checkAccess(true);
    Promise.all([loaded, role]).then(([, a]) => {
      // Only someone who can save may rewrite cards: for a viewer this was a refused write.
      if (!a || (a.role !== "owner" && a.role !== "editor")) return;
      // Legacy nodes carrying a base64 image instead of a storage path blow
      // past the Realtime broadcast cap on every unrelated edit — found on
      // a real board with manga-panel moodboard images. Self-heals quietly,
      // once, in the background.
      const canvases = useCanvasStore.getState().canvases;
      migrateLegacyImages(canvases, (canvasType, nodeId, field, path) => {
        // Housekeeping, not the user's edit: Ctrl+Z must never put the base64 back.
        store.withoutHistory(() => store.updateNode(canvasType, nodeId, { [field]: path }));
      });
    });
    createClient()
      .from("profiles")
      .select("username")
      .eq("id", userId)
      .single()
      .then(({ data }) => setUsername(data?.username ?? "Someone"));

    const prefs = localStorage.getItem("bibliarch-notes:prefs");
    if (prefs) {
      try {
        const p = JSON.parse(prefs);
        if (p.gridSize) setGridSize(p.gridSize);
        if (typeof p.snap === "boolean") setSnap(p.snap);
        if (typeof p.smartSnap === "boolean") setSmartSnap(p.smartSnap);
        if (typeof p.sidebarCollapsed === "boolean") setSidebarCollapsed(p.sidebarCollapsed);
      } catch {
        /* ignore malformed local prefs */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyId]);

  useEffect(() => {
    localStorage.setItem("bibliarch-notes:prefs", JSON.stringify({ gridSize, snap, smartSnap, sidebarCollapsed }));
  }, [gridSize, snap, smartSnap, sidebarCollapsed]);

  // Flush any pending save when leaving the page/tab — the live app's own
  // bug history has a navigation-vs-autosave data-loss entry; don't repeat it.
  useEffect(() => {
    function onBeforeUnload() {
      store.flushAll();
    }
    // Phones (iOS Safari especially) often skip beforeunload; these fire when the tab is
    // switched away from or closed.
    function onHidden() {
      if (document.visibilityState === "hidden") store.flushAll();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", onBeforeUnload);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", onBeforeUnload);
      document.removeEventListener("visibilitychange", onHidden);
      store.flushAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentCanvasType = crumbs[crumbs.length - 1]!.canvasType;
  const currentCanvas = store.canvases[currentCanvasType];
  // Cheap scan over a handful of boards' worth of nodes — not worth fighting
  // exhaustive-deps over a memo whose only input is the store itself.
  const allCharacters = store.getAllCharacters();
  const saveStatus = store.saveStatus[currentCanvasType] ?? "idle";
  // Read-only until the role is known, for viewers, and once the database refuses a save.
  const saveRefused = store.editable?.[storyId] === false;
  const readOnly = !access || (access.role !== "owner" && access.role !== "editor") || saveRefused;
  // Said out loud whenever something is refused because the board is view-only.
  const readOnlyReason = accessProblem
    ? "Bibliarch couldn't check that you can edit this story, so it's view-only for now. Press Try again below."
    : !access
      ? "Still checking that you can edit this story. Try again in a moment."
      : saveRefused
        ? "This board couldn't be saved, so it's view-only for now. Reload the page; if that doesn't help, sign out and back in."
        : "You can only view this story, so it can't be changed here.";
  const isOwner = access?.isOwner ?? false;

  // Fold old per-map relationship ties into the story-wide registry once the story is loaded
  // (editors only: a viewer can't save). Re-runs after a reconnect reload; a no-op when done.
  useEffect(() => {
    if (access && (access.role === "owner" || access.role === "editor") && !store.loading) useCanvasStore.getState().withoutHistory(persistRegistryMigration); // a load-time import, not an undoable edit
  }, [access, store.loading]);

  // First visit: the guided tour opens by itself, once. Not for automated test browsers.
  useEffect(() => {
    if (store.loading || tourSeen() || navigator.webdriver) return;
    const t = setTimeout(() => setTourOpen(true), 700);
    return () => clearTimeout(t);
  }, [store.loading]);

  // The story's palette lives on the main canvas row, shared with every
  // collaborator. Applied as CSS custom properties — see lib/color-palette.ts.
  const rawPalette = store.canvases["main"]?.palette;
  const palette = useMemo(() => normalizePalette(rawPalette), [rawPalette]);
  const defaultPalette = isDefaultPalette(palette);
  useEffect(() => {
    applyPaletteToDOM(palette);
    // Normalization is display-only. Viewing or changing Appearance must
    // never rewrite a collaborator's legacy or custom palette.
  }, [palette]);

  // ── live collaboration ────────────────────────────────────────────────
  const currentCanvasTypeRef = useRef(currentCanvasType);
  currentCanvasTypeRef.current = currentCanvasType;

  const { broadcastChange, broadcastNodeLock, broadcastNodeUnlock, connectionStatus } = useRealtimeCanvas(
    storyId,
    currentCanvasType,
    // Merged card by card (never a whole-board replace), so a collaborator's
    // change can't wipe my unsaved edit to a different card.
    (data) => store.applyRemoteChange(data.canvasType ?? currentCanvasTypeRef.current, data),
    (lock) => setLockedNodes((prev) => ({ ...prev, [lock.nodeId]: lock })),
    ({ nodeId }) =>
      setLockedNodes((prev) => {
        const next = { ...prev };
        delete next[nodeId];
        return next;
      }),
    // Fires on every successful subscribe, not just a genuine reconnect
    // after a drop — including the very first connect right after a local
    // add. A bare loadStory() here would replace the whole in-memory store
    // from the database before that add's debounced save had landed,
    // silently deleting it (found by actually driving the app: a just-added
    // card vanished a moment later). Flushing first means the reload can
    // never observe a state older than what's already on screen.
    async () => {
      await store.flushAll();
      store.loadStory(storyId);
    }
  );

  const coordination = useStoryCoordination(
    storyId,
    () => store.flushAll(),
    () => void checkAccess(false),
    () => setKicked(true),
    undefined
  );

  const { presenceState } = usePresence(storyId, currentCanvasType, username);

  // Sends only the cards changed since the last broadcast (plus the whole
  // board for older clients). Other boards aren't on this channel: their
  // changes are saved node by node and fetched fresh when someone opens them.
  function broadcastCurrent(canvasType: string) {
    const delta = useCanvasStore.getState().takeBroadcastDelta(canvasType);
    const live = useCanvasStore.getState().canvases[canvasType];
    if (delta && live && canvasType === currentCanvasTypeRef.current) broadcastChange(live.nodes, live.connections, { canvasType, delta });
  }

  // Undo/redo save and broadcast exactly like any other edit.
  function runHistory(direction: "undo" | "redo") {
    if (readOnly) return;
    const touched = direction === "undo" ? store.undo() : store.redo();
    touched.forEach(broadcastCurrent);
    setDropNotice(null);
  }
  useBoardHistory(!readOnly, () => runHistory("undo"), () => runHistory("redo"));

  // Re-read a board when navigating to it, so a board cached since page load
  // shows what collaborators have saved since (merged under unsaved edits).
  const syncedOnce = useRef(false);
  const freshlyOpened = useRef<string | null>(null);
  useEffect(() => {
    if (!syncedOnce.current) { syncedOnce.current = true; return; } // loadStory just fetched everything
    if (freshlyOpened.current === currentCanvasType) { freshlyOpened.current = null; return; } // openNode is already syncing it
    useCanvasStore.getState().syncBoard(currentCanvasType);
  }, [currentCanvasType]);

  // Reads the live store, not this render's copy: keyboard handlers can run with a stale closure.
  function findOwningCanvasType(nodeId: string): string | undefined {
    return Object.values(useCanvasStore.getState().canvases).find((c) => c.nodes.some((n) => n.id === nodeId))?.canvas_type;
  }

  const actions: BoardActions = {
    moveNode(id, x, y) {
      if (readOnly) return;
      const ct = findOwningCanvasType(id);
      if (ct) {
        store.updateNode(ct, id, { x, y });
        broadcastCurrent(ct);
      }
    },
    resizeNode(id, w, h) {
      if (readOnly) return;
      const ct = findOwningCanvasType(id);
      if (ct) {
        store.updateNode(ct, id, { width: w, height: h });
        broadcastCurrent(ct);
      }
    },
    editNode(id, patch) {
      if (readOnly) return;
      const ct = findOwningCanvasType(id);
      if (ct) {
        // Renaming a linked card renames the original (and its other links), and vice versa.
        for (const u of linkedEdits(store.canvases, id, patch)) store.updateNode(u.canvasType, u.nodeId, u.patch);
        store.updateNode(ct, id, patch);
        broadcastCurrent(ct);
      }
    },
    draftNode(id, patch) {
      if (readOnly) return;
      const ct = findOwningCanvasType(id);
      if (!ct) return;
      // Saved and broadcast like any edit, but not an undo step: finishDraft records the whole
      // typing session as one.
      store.withoutHistory(() => {
        for (const u of linkedEdits(store.canvases, id, patch)) store.updateNode(u.canvasType, u.nodeId, u.patch);
        store.updateNode(ct, id, patch);
      });
      broadcastCurrent(ct);
    },
    finishDraft(id, before, after) {
      if (readOnly) return;
      const ct = findOwningCanvasType(id);
      if (!ct) return;
      // Put the pre-edit text back quietly, then make the real edit, so one undo step goes from
      // the text before typing began to the final text. Both happen before any save or broadcast.
      store.withoutHistory(() => {
        for (const u of linkedEdits(useCanvasStore.getState().canvases, id, before)) store.updateNode(u.canvasType, u.nodeId, u.patch);
        store.updateNode(ct, id, before);
      });
      actions.editNode(id, after);
    },
    deleteNode(id) {
      if (readOnly) return;
      const ct = findOwningCanvasType(id);
      if (ct) {
        // Kept for 30 days in Recently deleted, so a mistaken delete is never silent and final.
        // The live board, so Recently deleted keeps what the card says now (not a stale render).
        const captured = captureDeleted(boardOf(useCanvasStore.getState().canvases[ct]!), id);
        store.deleteNode(ct, id);
        broadcastCurrent(ct);
        if (captured) void recordDeletedNode(storyId, ct, captured.node, captured.members, captured.connections);
      }
      setSelectedId((s) => (s === id ? null : s));
      setInspectorAnchor((a) => (a?.nodeId === id ? null : a));
    },
    openNode(node: StoryNode) {
      if (node.type !== "folder" && node.type !== "character" && node.type !== "location" && !(node.type === "event" && node.linkedCanvasId)) return;
      // Legacy Storycanvas uses stable type-canvas-node IDs without links.
      const canvasType = node.linkedCanvasId || `${node.type}-canvas-${node.id}`;
      let opened: Promise<boolean> | undefined;
      if (!store.canvases[canvasType]) {
        store.ensureCanvas(canvasType);
        // "Not in my store" isn't "never made": a collaborator may have made it
        // since I loaded. Only a board the SERVER has no row for gets its
        // template (character profile, planner folders…), with ids fixed per
        // board so two people opening it at once can't stack two templates.
        const key = readOnly ? null : boardTemplateKey(canvasType, node);
        freshlyOpened.current = canvasType;
        opened = store.syncBoard(canvasType, key ? () => instantiateBoardTemplate(key, canvasType) : null).then((filled) => {
          if (filled) broadcastCurrent(canvasType);
          return filled;
        });
      }
      setCrumbs((cr) => [...cr, { canvasType, label: node.text || node.title || "Untitled" }]);
      setSelectedId(null);
      setSelectedConnId(null);
      setInspectorAnchor(null);
      return opened;
    },
    addConnection(from, to, type: ConnectionType) {
      if (readOnly) return;
      const conn: StoryConnection = { id: `conn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, from, to, type };
      store.addConnection(currentCanvasType, conn);
      broadcastCurrent(currentCanvasType);
    },
    deleteConnection(id) {
      if (readOnly) return;
      store.deleteConnection(currentCanvasType, id);
      broadcastCurrent(currentCanvasType);
      setSelectedConnId((s) => (s === id ? null : s));
    },
    addMemberToList(listId, type) {
      if (readOnly) return;
      const child = newNode(type, { parentId: listId });
      store.addNode(currentCanvasType, child);
      store.updateNode(currentCanvasType, listId, {
        childIds: [...(currentCanvas?.nodes.find((n) => n.id === listId)?.childIds ?? []), child.id],
      });
      broadcastCurrent(currentCanvasType);
    },
    addExistingCharacterToList() {
      // storycanvas has no separate character roster — a "character" only
      // exists as a node, so this is intentionally unused here. Kept on the
      // interface for BoardActions parity; NodeCard's list "+" only offers
      // "new card" choices in this app.
    },
    removeFromList(childId) {
      if (readOnly) return;
      const ct = findOwningCanvasType(childId);
      if (!ct) return;
      const canvas = store.canvases[ct]!;
      store.updateNode(ct, childId, { parentId: "" });
      const parent = canvas.nodes.find((n) => n.childIds?.includes(childId));
      if (parent) store.updateNode(ct, parent.id, { childIds: parent.childIds!.filter((id) => id !== childId) });
      broadcastCurrent(ct);
    },
    moveIntoList(listId, nodeId) {
      if (readOnly) return;
      const ct = findOwningCanvasType(nodeId);
      if (!ct) return;
      const list = store.canvases[ct]!.nodes.find((n) => n.id === listId);
      if (!list || list.childIds?.includes(nodeId)) return;
      store.updateNode(ct, nodeId, { parentId: listId });
      store.updateNode(ct, listId, { childIds: [...(list.childIds ?? []), nodeId] });
      broadcastCurrent(ct);
      setSelectedId(null);
    },
    moveIntoBoard(targetId, nodeId) {
      if (readOnly) return;
      const ct = findOwningCanvasType(nodeId);
      if (!ct) return;
      const canvas = store.canvases[ct]!;
      const dropped = canvas.nodes.find((n) => n.id === targetId);
      const node = canvas.nodes.find((n) => n.id === nodeId);
      if (!dropped || !node) return;
      // A linked card opens its original's board, so that's where the card goes. A link whose
      // original was deleted has no board to open: refuse instead of hiding the card somewhere.
      const target = dropped.refNodeId ? findNode(store.canvases, dropped.refNodeId)?.node : dropped;
      const targetName = dropped.text || dropped.title || "that card";
      if (!target) {
        setDropNotice({ text: `Can't move into “${targetName}”: the original it links to was deleted`, stepId: null });
        return;
      }
      // Same board key the Open button uses, so the card shows up where the user will look.
      const boardKey = boardKeyOf(target);
      const board = store.ensureCanvas(boardKey);
      // Near the top-left of that board, where the view starts, and on top of what's there.
      const spot = topLeftFreeSpot(board.nodes, node.width, node.height);
      // A list travels with its members.
      const members = (node.childIds ?? []).map((id) => canvas.nodes.find((n) => n.id === id)).filter(Boolean) as StoryNode[];
      store.addNode(boardKey, { ...node, ...spot, zIndex: nextZIndex(board.nodes) });
      members.forEach((m) => store.addNode(boardKey, m));
      members.forEach((m) => store.deleteNode(ct, m.id));
      store.deleteNode(ct, nodeId);
      broadcastCurrent(ct);
      setSelectedId(null);
      setDropNotice({
        text: `Moved “${node.text || node.title || "card"}” into ${targetName}`,
        stepId: useCanvasStore.getState().undoTopId,
        open: { label: targetName, target, from: ct, nodeId, spot },
      });
    },
    async uploadNodeImage(nodeId, file) {
      if (readOnly) return setDropNotice({ text: readOnlyReason, stepId: null });
      const result = await uploadNodeImage(file, nodeId);
      if (result && "path" in result) actions.editNode(nodeId, { imageUrl: result.path });
      else setDropNotice({ text: result?.problem ?? "The picture couldn't be uploaded. Try again in a moment.", stepId: null });
    },
    explainReadOnly() {
      setDropNotice({ text: readOnlyReason, stepId: null });
    },
    lockNode(nodeId, field) {
      if (readOnly) return;
      broadcastNodeLock(nodeId, field, username);
    },
    unlockNode(nodeId) {
      broadcastNodeUnlock(nodeId);
    },
    moveNodes(moves) {
      if (readOnly || !moves.length) return;
      const ct = findOwningCanvasType(moves[0]!.id);
      if (!ct) return;
      // One broadcast for the whole group, not one per card.
      moves.forEach(({ id, ...patch }) => store.updateNode(ct, id, patch.linePoints ? patch : { x: patch.x, y: patch.y }));
      broadcastCurrent(ct);
    },
    addNode(node) {
      if (readOnly) return;
      store.addNode(currentCanvasType, onTop(node));
      broadcastCurrent(currentCanvasType);
    },
  };

  // A new card is stacked on top of the cards already on this board (capped below the board's own
  // lines and controls; see lib/board-layout.ts).
  function onTop(node: StoryNode): StoryNode {
    node.zIndex = nextZIndex(currentCanvas?.nodes ?? []);
    return node;
  }

  // Goes to the board a card was just moved into, scrolled so the card is in view, and selects it.
  function openMovedCard(open: NonNullable<NonNullable<typeof dropNotice>["open"]>) {
    const key = viewKey(storyId, boardKeyOf(open.target));
    const zoom = recallView(key)?.zoom ?? (window.innerWidth <= 700 ? 0.6 : 1);
    rememberView(key, { zoom, left: Math.max(0, (open.spot.x - 40) * zoom), top: Math.max(0, (open.spot.y - 40) * zoom) });
    actions.openNode(open.target);
    setSelectedId(open.nodeId);
    setDropNotice(null);
  }

  // Insert in the visible camera area, not below distant/offscreen content.
  function insertionPosition(node: StoryNode) {
    const vp = viewport.current;
    const left = Math.max(0, vp.x + 16);
    const top = Math.max(0, vp.y + 16);
    const right = Math.max(left, vp.x + vp.width - node.width - 16);
    const bottom = Math.max(top, vp.y + vp.height - node.height - 16);
    const center = {x: (left + right) / 2, y: (top + bottom) / 2};
    // Section frames sit behind cards, so they never count as taken space — otherwise one big frame
    // left no "free" spot and new cards landed on top of existing ones.
    const visible = (currentCanvas?.nodes ?? []).filter(n => !n.parentId && !(n.type === "shape" && n.shape?.kind === "frame") && n.type !== "line" && n.x < vp.x + vp.width && n.y < vp.y + vp.height && n.x + n.width > vp.x && n.y + n.height > vp.y);
    const free = (x: number, y: number) => !visible.some(n => x < n.x + n.width + 12 && x + node.width + 12 > n.x && y < n.y + n.height + 12 && y + node.height + 12 > n.y);
    if (free(center.x, center.y)) return center;
    for (let y = top; y <= bottom; y += 32) {
      for (let x = left; x <= right; x += 32) if (free(x, y)) return {x, y};
    }
    // No room in view: put it just below everything on the board (never on top of another card)
    // and scroll the view there, so the new card is still right in front of you.
    const all = (currentCanvas?.nodes ?? []).filter(n => !n.parentId && n.type !== "line" && !(n.type === "shape" && n.shape?.kind === "frame"));
    const spot = {x: Math.max(40, Math.min(...all.map(n => n.x))), y: Math.max(...all.map(n => n.y + n.height)) + 60};
    scrollIntoView(spot);
    return spot;
  }
  function scrollIntoView(spot: {x: number; y: number}) {
    const ground = document.querySelector<HTMLElement>(".canvas-ground");
    const vp = viewport.current;
    if (!ground) return;
    const zoom = ground.clientWidth / Math.max(1, vp.width);
    requestAnimationFrame(() => ground.scrollTo({left: Math.max(0, (spot.x - 40) * zoom), top: Math.max(0, (spot.y - 40) * zoom), behavior: "smooth"}));
  }
  function addNode(type: NodeType, props?: Partial<StoryNode>) {
    if (!currentCanvas || readOnly) return;
    const node = onTop(newNode(type, props));
    Object.assign(node, insertionPosition(node));
    if (type === "line") {
      // A 200px arrow across the middle of the view; drag its three handles to bend and aim it.
      const vp = viewport.current;
      const cx = Math.max(110, Math.round(vp.x + vp.width / 2)), cy = Math.max(10, Math.round(vp.y + vp.height / 2));
      Object.assign(node, { x: cx, y: cy, linePoints: { start: { x: cx - 100, y: cy }, middle: { x: cx, y: cy }, end: { x: cx + 100, y: cy } }, lineStyle: { color: "#000000", width: 2 } });
    }
    setConnectMode(false);
    setPenMode(false);
    setInspectorAnchor(null);
    store.addNode(currentCanvasType, node);
    broadcastCurrent(currentCanvasType);
    setSelectedId(node.id);
  }

  function addShape(kind: ShapeKind, orientation?: "horizontal" | "vertical") {
    if (!currentCanvas || readOnly) return;
    const node = onTop(newNode("shape", shapeDefaults(kind, orientation)));
    Object.assign(node, insertionPosition(node));
    setConnectMode(false);
    setPenMode(false);
    setInspectorAnchor(null);
    store.addNode(currentCanvasType, node);
    broadcastCurrent(currentCanvasType);
    setSelectedId(node.id);
  }

  // Drops a starting layout (family tree…) into the top-left of the view, with an Undo.
  function insertTemplate(key: BoardTemplateKey) {
    if (!currentCanvas || readOnly) return;
    const template = BOARD_TEMPLATES.find((t) => t.key === key);
    if (!template) return;
    const vp = viewport.current;
    const made = template.build(generateId);
    const box = templateBounds(made.nodes);
    // Top-left of the view if that's empty; otherwise below everything already on the board, so a
    // template never lands on top of existing cards — then scroll the view to it.
    const taken = (currentCanvas.nodes ?? []).filter((n) => !n.parentId && n.type !== "line");
    const overlaps = (x: number, y: number) => taken.some((n) => x < n.x + n.width && x + box.w > n.x && y < n.y + n.height && y + box.h > n.y);
    let tx = Math.max(0, vp.x + 40), ty = Math.max(0, vp.y + 40);
    let scrollToIt = false;
    if (overlaps(tx, ty)) {
      tx = Math.max(40, Math.min(...taken.map((n) => n.x)));
      ty = Math.max(...taken.map((n) => n.y + n.height)) + 120;
      scrollToIt = true;
    }
    const dx = Math.round(tx - box.x), dy = Math.round(ty - box.y);
    const nodes = made.nodes.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy }));
    const ct = currentCanvasType;
    // The whole layout is one undo step, so the notice's Undo (and Ctrl+Z) removes all of it at once.
    store.beginGesture();
    nodes.forEach((n) => store.addNode(ct, n));
    made.connections.forEach((c) => store.addConnection(ct, c));
    const stepId = useCanvasStore.getState().undoTopId;
    store.endGesture();
    broadcastCurrent(ct);
    if (scrollToIt) scrollIntoView({ x: tx, y: ty });
    setConnectMode(false);
    setPenMode(false);
    setInspectorAnchor(null);
    setSelectedId(null);
    setDropNotice({
      text: `Added a ${template.label.toLowerCase()} — double-click a name to rename it`,
      stepId,
    });
  }

  function createTypeInstance(template: CustomTemplate) {
    if (readOnly || !currentCanvas) return;
    const instance = instantiateTemplate({...template, interiors: template.interiors ?? snapshotInteriors(template.nodes, store.canvases)});
    for (const [key, board] of Object.entries(instance.interiors)) {
      store.ensureCanvas(key);
      board.nodes.forEach(n => store.addNode(key, n));
      board.connections.forEach(c => store.addConnection(key, c));
    }
    const node = newNode(template.displayType, {text:template.name,content:template.bio||'',title:template.name,summary:template.bio||'',profileImageUrl:template.profileImageUrl,locationIcon:template.customIcon,linkedCanvasId:instance.canvasType,customTemplateId:template.id});
    onTop(node);
    Object.assign(node, insertionPosition(node));
    setConnectMode(false);
    setInspectorAnchor(null);
    store.addNode(currentCanvasType,node);
    broadcastCurrent(currentCanvasType);
    setSelectedId(node.id);
    setTypesOpen(false);
  }

  function linkExisting(original: StoryNode) {
    if (readOnly || !currentCanvas) return;
    const node = onTop(newNode(original.type ?? "character", linkFields(original)));
    Object.assign(node, insertionPosition(node));
    setConnectMode(false);
    setInspectorAnchor(null);
    store.addNode(currentCanvasType, node);
    broadcastCurrent(currentCanvasType);
    setSelectedId(node.id);
    setLinkOpen(false);
  }

  // Fills an empty main board with the story planner (the same folders a new story can start with). One undo step.
  function fillWithPlanner() {
    const planner = storyTemplates.find((t) => t.id === "basic");
    if (!planner || readOnly || currentCanvasType !== "main") return;
    store.beginGesture();
    for (const n of tidyTemplateNodes(planner.nodes)) store.addNode("main", n);
    for (const [ct, board] of Object.entries(planner.subCanvases ?? {})) {
      if (store.canvases[ct]?.nodes.length) continue;
      store.ensureCanvas(ct);
      for (const n of tidyTemplateNodes(board.nodes)) store.addNode(ct, n);
    }
    store.endGesture();
    broadcastCurrent("main");
  }

  async function handleExportPicture(): Promise<string | null> {
    if (!currentCanvas?.nodes.length) return "This board is empty. Add a card first.";
    // No selection handles or style panel in the picture.
    setSelectedId(null);
    setSelectedConnId(null);
    setInspectorAnchor(null);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const label = crumbs[crumbs.length - 1]!.label;
    const title = crumbs.length > 1 ? `${storyTitle} · ${label}` : storyTitle;
    const blob = await boardPicture(currentCanvas, title);
    if (!blob) return "This board is empty. Add a card first.";
    const name = `${safeFileName(title)}.png`;
    downloadBlob(name, blob);
    return `Saved “${name}” to your downloads.`;
  }

  /** The whole story — every board and every folder inside folders — as Word, PDF, Markdown or text. */
  async function handleExport(format: ExportFormat): Promise<string> {
    // Boards open in this tab may hold edits that haven't reached the database yet.
    const doc = await loadStoryDoc(storyId, storyTitle, useCanvasStore.getState().canvases);
    if (doc.blocks.length === 0) return "This story is empty. Add a card first.";
    return exportStory(doc, format, safeFileName(storyTitle));
  }

  async function restoreDeletedCard(rec: DeletedRecord): Promise<boolean> {
    const ok = await store.restoreCard(rec.canvas_type, rec);
    if (ok) broadcastCurrent(rec.canvas_type);
    void markRestored(rec.id);
    return ok;
  }

  async function restoreVersion(snap: SnapshotRecord) {
    const live = useCanvasStore.getState().canvases[snap.canvas_type];
    // The board as it is now becomes a version too, so the restore can itself be undone from any device.
    if (live) await maybeSnapshot(storyId, snap.canvas_type, boardOf(live), { force: true, reason: "before restore" });
    store.replaceBoard(snap.canvas_type, { nodes: snap.nodes ?? [], connections: snap.connections ?? [] });
    broadcastCurrent(snap.canvas_type);
    setSelectedId(null);
    setHistoryOpen(false);
  }

  function handleSetPalette(next: ColorPalette) {
    store.setPalette(next);
    broadcastCurrent("main");
  }

  function goToCrumb(index: number) {
    setCrumbs((cr) => cr.slice(0, index + 1));
    setSelectedId(null);
    setSelectedConnId(null);
    setInspectorAnchor(null);
  }

  // Any dialog of this board open: Backspace/Delete must not reach the selected card behind it.
  const dialogOpenRef = useRef(false);
  dialogOpenRef.current = settingsOpen || shareOpen || feedbackOpen || paletteOpen || typesOpen || linkOpen || tourOpen || trashOpen || historyOpen;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        if (dialogOpenRef.current || document.querySelector('[role="dialog"], [aria-modal="true"], dialog[open]')) return;
        if (selectedId) actions.deleteNode(selectedId);
        else if (selectedConnId) actions.deleteConnection(selectedConnId);
      }
      // Enter opens the selected folder/character/place (a link opens its original).
      if (e.key === "Enter" && selectedId && tag !== "BUTTON" && tag !== "SELECT") {
        const n = currentCanvas?.nodes.find((x) => x.id === selectedId);
        const target = n?.refNodeId ? findNode(store.canvases, n.refNodeId)?.node : n;
        if (target) actions.openNode(target);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, selectedConnId, currentCanvasType, readOnly]);

  // ── today's prompt from the dashboard ("Add to a story") ─────────────
  // /story/<id>?prompt=…&promptKind=…&board=<canvas_type>: once the story and the role have loaded,
  // open that section the way clicking through its cards would, then add the prompt there as a note.
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  // Follow a book or Activities link only after access and every board have loaded.
  const [profileId, setProfileId] = useState("");
  useEffect(() => { setProfileId(new URLSearchParams(location.search).get("linkProfile") || ""); }, []);
  const openedCharacter = useRef(false);
  useEffect(() => {
    if (openedCharacter.current || !access || store.loading || store.loadError || store.storyId !== storyId) return;
    const id = new URLSearchParams(location.search).get("character");
    if (!id) return;
    openedCharacter.current = true;
    const found = findNode(store.canvases, id);
    if (found?.node.type !== "character" || found.node.refNodeId) {
      setDropNotice({ text: "This character is no longer on the board.", stepId: null });
      return;
    }
    const path = findBoardPath(store.canvases, found.canvasType);
    for (const ancestor of path ?? []) actionsRef.current.openNode(ancestor);
    actionsRef.current.openNode(found.node);
  }, [access, store.loading, store.loadError, store.storyId, store.canvases, storyId]);
  const addNodeRef = useRef(addNode);
  addNodeRef.current = addNode;
  const promptHandled = useRef(false);
  const [promptDrop, setPromptDrop] = useState<{ canvasType: string; title: string; text: string; notice?: string } | null>(null);
  useEffect(() => {
    if (promptHandled.current || store.loading || store.loadError || !access) return;
    const params = new URLSearchParams(window.location.search);
    const text = params.get("prompt")?.trim();
    if (!text) return;
    promptHandled.current = true;
    const board = params.get("board") || "main";
    const title = promptNoteTitle(params.get("promptKind") || "Writing", params.get("promptDay"));
    // A refresh (or Back) must not add it again.
    router.replace(`/story/${storyId}`);
    if (readOnly) {
      setDropNotice({ text: "You can only view this story, so today\u2019s prompt wasn\u2019t added.", stepId: null });
      return;
    }
    // Strict mode, or the effect running twice: the same prompt goes on the same board once.
    const key = promptGuardKey(storyId, board, text);
    try {
      if (sessionStorage.getItem(key)) {
        setDropNotice({ text: "Today’s prompt is already in that section.", stepId: null });
        return;
      }
      sessionStorage.setItem(key, String(Date.now()));
    } catch {
      /* storage blocked: the ref above still stops a second add in this page */
    }
    void (async () => {
      let path = findBoardPath(useCanvasStore.getState().canvases, board);
      // Every board is loaded up front, but one a collaborator made since then isn't in memory yet.
      if (!path) {
        await useCanvasStore.getState().loadStory(storyId);
        path = findBoardPath(useCanvasStore.getState().canvases, board);
      }
      setCrumbs((cr) => cr.slice(0, 1));
      let opened: unknown;
      for (const node of path ?? []) opened = actionsRef.current.openNode(node);
      await opened; // a never-opened section gets its template before the note lands
      setPromptDrop({ canvasType: path ? board : "main", title, text, notice: path ? undefined : "That section wasn\u2019t found, so the prompt is on the main board." });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.loading, store.loadError, access, readOnly]);
  // Added once that board is on screen and has reported its view, so the note lands in the middle of it.
  useEffect(() => {
    if (!promptDrop || currentCanvasType !== promptDrop.canvasType || !currentCanvas) return;
    const t = setTimeout(() => {
      addNodeRef.current("text", { text: promptDrop.title, content: promptDrop.text });
      if (promptDrop.notice) setDropNotice({ text: promptDrop.notice, stepId: null });
      setPromptDrop(null);
    }, 80);
    return () => clearTimeout(t);
  }, [promptDrop, currentCanvasType, currentCanvas]);

  if (kicked) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-2 bg-parchment-50 text-center">
        <p className="font-display text-[16px] font-semibold text-ink-900">Your access to this project ended</p>
        <button onClick={() => router.push("/dashboard")} className="mt-2 text-[13px] text-bibliarch-blue">
          Back to your stories
        </button>
      </div>
    );
  }

  if (store.loading || !currentCanvas) {
    return <div className="flex h-screen items-center justify-center text-ink-500">Opening the board…</div>;
  }
  if (store.loadError) {
    return <div className="flex h-screen items-center justify-center text-bibliarch-rose">{store.loadError}</div>;
  }

  async function followCharacterLink(event: React.MouseEvent<HTMLDivElement>) {
    const anchor = (event.target as Element).closest("a");
    if (!anchor || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    const href = anchor.href;
    const saved = await saveBeforeLeaving(() => store.flushAll(), () => useCanvasStore.getState().saveStatus);
    if (!saved) {
      setDropNotice({ text: "Your edits haven’t saved yet. Check the board before leaving.", stepId: null });
      return;
    }
    window.location.assign(href);
  }

  const picked = currentCanvas.nodes.find(n => n.id === selectedId && n.type === "character");
  const character = picked
    ? (picked.refNodeId ? findNode(store.canvases, picked.refNodeId)?.node : picked)
    : currentCanvasType !== "main" ? Object.values(store.canvases).flatMap(c => c.nodes)
        .find(n => n.type === "character" && !n.refNodeId && boardKeyOf(n) === currentCanvasType) : undefined;
  const inspectorNode = inspectorAnchor ? currentCanvas.nodes.find((n) => n.id === inspectorAnchor.nodeId) : undefined;


  return (
    <div className="notes-board-shell flex h-screen bg-parchment-50" data-default-palette={defaultPalette}>
      <Sidebar
        onManageTypes={() => setTypesOpen(true)}
        onAddNode={addNode}
        connectMode={connectMode}
        onToggleConnectMode={() => { setPenMode(false); setConnectMode((v) => !v); }}
        penMode={penMode}
        onTogglePenMode={() => { setConnectMode(false); setSelectedId(null); setInspectorAnchor(null); setPenMode((v) => !v); }}
        onAddShape={addShape}
        onInsertTemplate={insertTemplate}
        onBackToDashboard={() => router.push("/dashboard")}
        readOnly={readOnly}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={() => setSidebarCollapsed((v) => !v)}
        onLinkExisting={() => setLinkOpen(true)}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Toolbar
          crumbs={crumbs}
          onCrumb={goToCrumb}
          readOnly={readOnly}
          onOpenShare={() => setShareOpen(true)}
          onOpenPalette={() => setPaletteOpen(true)}
          onOpenFeedback={() => setFeedbackOpen(true)}
          onExport={handleExport}
          onExportPicture={handleExportPicture}
          onOpenSettings={() => setSettingsOpen(true)}
          saveStatus={saveStatus}
          canUndo={store.canUndo}
          canRedo={store.canRedo}
          onUndo={() => runHistory("undo")}
          onRedo={() => runHistory("redo")}
          onOpenTrash={() => setTrashOpen(true)}
          onOpenHistory={() => setHistoryOpen(true)}
          connectionStatus={connectionStatus}
          presence={Object.values(presenceState)}
          onOpenTutorial={() => setTourOpen(true)}
        />
        <div className="editor-workspace relative min-h-0 flex-1">
          <div className="editor-canvas">
          <CanvasView
            key={currentCanvasType}
            viewKey={viewKey(storyId, currentCanvasType)}
            canvas={currentCanvas}
            onViewportChange={onViewportChange}
            allCharacters={allCharacters}
            selectedId={selectedId}
            onSelect={(id) => {
              setSelectedId(id);
              if (!id) setInspectorAnchor(null);
            }}
            selectedConnId={selectedConnId}
            onSelectConnection={setSelectedConnId}
            actions={actions}
            gridSize={gridSize}
            snap={snap}
            readOnly={readOnly}
            lockedNodes={lockedNodes}
            connectMode={connectMode}
            onExitConnectMode={() => setConnectMode(false)}
            penMode={penMode}
            onExitPenMode={() => setPenMode(false)}
            smartSnap={smartSnap}
            onToggleSmartSnap={() => setSmartSnap((v) => !v)}
            onOpenInspector={(nodeId, anchor) => setInspectorAnchor({ nodeId, ...anchor })}
          />
          </div>
          {!readOnly && !tourOpen && !penMode && !connectMode && currentCanvas.nodes.length === 0 && (
            <EmptyBoardHint onAdd={addNode} onPlanner={currentCanvasType === "main" ? fillWithPlanner : undefined} />
          )}
          {accessProblem && (
            <div role="alert" className="pop-in absolute bottom-24 left-1/2 z-30 flex max-w-[92%] -translate-x-1/2 items-center gap-3 rounded-2xl solid-chip px-4 py-2 text-[12.5px] shadow-card">
              Couldn&rsquo;t check that you can edit this story, so it&rsquo;s view-only for now. Nothing is lost.
              <button onClick={() => { setAccessProblem(false); void checkAccess(true); }} className="flex-none rounded-full bg-white/20 px-2.5 py-0.5 text-[12px] font-semibold">Try again</button>
            </div>
          )}
          {dropNotice && (
            <div role="status" className="pop-in absolute bottom-12 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full solid-chip px-4 py-2 text-[12.5px] shadow-card">
              {dropNotice.text}
              {dropNotice.open && dropNotice.open.from === currentCanvasType && (
                <button onClick={() => openMovedCard(dropNotice.open!)} className="rounded-full bg-white/20 px-2.5 py-0.5 text-[12px] font-semibold">
                  Open {dropNotice.open.label}
                </button>
              )}
              {dropNotice.stepId !== null && store.undoTopId === dropNotice.stepId && (
                <button onClick={() => runHistory("undo")} className="rounded-full bg-white/20 px-2.5 py-0.5 text-[12px] font-semibold">Undo</button>
              )}
            </div>
          )}
          {inspectorNode && !readOnly && (
            <NodeInspector
              node={inspectorNode}
              anchor={inspectorAnchor!}
              onChange={(patch) => actions.editNode(inspectorNode.id, patch)}
              onDelete={() => actions.deleteNode(inspectorNode.id)}
              onClose={() => setInspectorAnchor(null)}
            />
          )}
        </div>
        {profileId && !character && <p className="bg-white px-3 py-2 text-sm text-ink-800">
          Select a character on the board to link their Activities profile. <button className="underline" onClick={()=>setProfileId("")}>Cancel</button>
        </p>}
        {character && (
          <div className="flex flex-none items-center gap-1 border-t border-ink-200 bg-white px-2 py-1 text-xs text-ink-800" aria-label="Character links" role="group" onClick={followCharacterLink}>
            <strong className="min-w-0 flex-1 truncate">{character.text || "Character"}</strong>
            <a className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-2 text-bibliarch-blue font-semibold hover:bg-ink-100"
               href={"/books#"+new URLSearchParams({mentions:storyId,character:character.id})}>
              <BookOpen size={15} /> Book mentions
            </a>
            <a className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-2 text-bibliarch-blue font-semibold hover:bg-ink-100"
               onClick={()=>{
                 try { sessionStorage.setItem("bibliarch.connect."+userId+":"+JSON.stringify([storyId,character.id]),character.text||""); } catch { /* Name is optional. */ }
               }}
               href={"/oc-studio/index.html#/connect?"+new URLSearchParams({story:storyId,character:character.id,...(profileId?{profile:profileId}:{})})}>
              <IdCard size={15} /> {profileId ? "Link profile" : "Activities"}
            </a>
          </div>
        )}
      </div>
      {settingsOpen && <SettingsPopup gridSize={gridSize} setGridSize={setGridSize} snap={snap} setSnap={setSnap} onClose={() => setSettingsOpen(false)} />}
      {typesOpen && !readOnly && <CustomTypesDialog canvas={currentCanvas} canvases={store.canvases} onCreate={createTypeInstance} onClose={() => setTypesOpen(false)} />}
      {paletteOpen && <PaletteEditor palette={palette} onChange={handleSetPalette} onClose={() => setPaletteOpen(false)} />}
      {shareOpen && (
        <ShareDialog
          storyId={storyId}
          storyTitle={storyTitle}
          isOwner={isOwner}
          onClose={() => setShareOpen(false)}
          onLeave={() => router.push("/dashboard")}
          onCollaboratorRemoved={coordination?.broadcastCollaboratorRemoved}
          onRoleChanged={coordination?.broadcastRoleChange}
        />
      )}
      {feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}
      {trashOpen && (
        <RecentlyDeletedPanel storyId={storyId} canvases={store.canvases} readOnly={readOnly} onRestore={restoreDeletedCard} onClose={() => setTrashOpen(false)} />
      )}
      {historyOpen && (
        <VersionHistoryPanel
          storyId={storyId}
          canvasType={currentCanvasType}
          boardLabel={crumbs[crumbs.length - 1]!.label}
          readOnly={readOnly}
          onRestore={restoreVersion}
          onClose={() => setHistoryOpen(false)}
        />
      )}
      {linkOpen && !readOnly && (
        <LinkCharacterDialog canvases={store.canvases} currentCanvasType={currentCanvasType} onPick={linkExisting} onClose={() => setLinkOpen(false)} />
      )}
      {tourOpen && <TutorialTour onClose={() => setTourOpen(false)} />}
    </div>
  );
}
