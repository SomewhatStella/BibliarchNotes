// Ported from storycanvas's src/lib/hooks/useCollaboration.ts — the
// broadcast-based live-sync layer. Kept close to the original on purpose:
// this is the single riskiest part of the live app (echo-loop prevention via
// a loaded-before-subscribing userId, channel cleanup on every dependency
// change, Realtime's ~256KB broadcast cap) and it's already correct in
// production. Database saves remain the durability layer; these channels are
// purely for "what does the other person see right now."
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { StoryConnection, StoryNode } from "@/lib/types";
import type { BoardDelta } from "@/lib/node-merge";

const REALTIME_PAYLOAD_WARN_BYTES = 200 * 1024;

export type ConnectionStatus = "connected" | "connecting" | "disconnected";

export interface LockedNode {
  nodeId: string;
  odataUserId: string;
  username: string;
  field: string;
}

export interface PresenceState {
  odataUserId: string;
  username: string;
  color: string;
  lastSeen: number;
}

// ── Private channels ────────────────────────────────────────────────────
// All three channels are Realtime *private* channels: the server checks RLS on
// realtime.messages (supabase/migrations/20261127010000_private_realtime.sql) so only the
// story's owner and accepted collaborators can join, and only owners/editors can send board
// changes. Before that migration is applied every private join is refused — so a refused
// join is logged once and the channel is dropped (status "disconnected"), instead of the
// client rejoining over and over. Saving never depends on these channels.
type SupabaseBrowserClient = ReturnType<typeof createClient>;
const refusedTopics = new Set<string>();
const MAX_JOIN_ERRORS_BEFORE_GIVING_UP = 3;

function looksRefused(err: unknown): boolean {
  const text = err instanceof Error ? `${err.message} ${String((err as { cause?: unknown }).cause ?? "")}` : String(err ?? "");
  return /unauthori[sz]ed|permission|not allowed|forbidden|rls/i.test(text);
}

/** Realtime checks private channels against the signed-in user's JWT; make sure it has it. */
async function authorizeRealtime(supabase: SupabaseBrowserClient): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) await supabase.realtime.setAuth(data.session.access_token);
  } catch (err) {
    console.warn("Couldn't pass the sign-in to Realtime:", err);
  }
}

/**
 * Wraps a private channel's subscribe callback: a join the server refuses (or that keeps
 * erroring before it ever connected) removes the channel and reports "gave up" once.
 */
function guardPrivateJoin(supabase: SupabaseBrowserClient, channel: RealtimeChannel, topic: string, onGiveUp: () => void) {
  let connected = false;
  let errors = 0;
  let gaveUp = false;
  return (status: string, err?: unknown): boolean => {
    if (gaveUp) return true;
    if (status === "SUBSCRIBED") {
      connected = true;
      errors = 0;
      return false;
    }
    if (status !== "CHANNEL_ERROR") return false;
    errors++;
    if (looksRefused(err) || (!connected && errors >= MAX_JOIN_ERRORS_BEFORE_GIVING_UP)) {
      gaveUp = true;
      if (!refusedTopics.has(topic)) {
        refusedTopics.add(topic);
        console.warn(`Live updates unavailable for ${topic.split(":")[0]} (private channel refused — has the private-realtime migration been applied?). Saving still works.`, err);
      }
      void supabase.removeChannel(channel);
      onGiveUp();
      return true;
    }
    return false;
  };
}

const PRESENCE_COLORS = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#3b82f6", "#8b5cf6", "#ec4899", "#f43f5e", "#06b6d4"];
function randomColor() {
  return PRESENCE_COLORS[Math.floor(Math.random() * PRESENCE_COLORS.length)]!;
}

export function useRealtimeCanvas(
  storyId: string | null,
  canvasType: string,
  // `delta`/`canvasType` come from this app's clients (node-by-node merge);
  // older clients send only the whole board.
  onRemoteChange: (data: { nodes: StoryNode[]; connections: StoryConnection[]; userId: string; canvasType?: string; delta?: BoardDelta }) => void,
  onNodeLock?: (data: LockedNode) => void,
  onNodeUnlock?: (data: { nodeId: string; odataUserId: string }) => void,
  onReconnect?: () => void
) {
  const supabaseRef = useRef(createClient());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const userIdRef = useRef<string | null>(null);
  const [userIdLoaded, setUserIdLoaded] = useState(false);
  const onRemoteChangeRef = useRef(onRemoteChange);
  const onNodeLockRef = useRef(onNodeLock);
  const onNodeUnlockRef = useRef(onNodeUnlock);
  const onReconnectRef = useRef(onReconnect);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("connecting");

  useEffect(() => {
    onRemoteChangeRef.current = onRemoteChange;
  }, [onRemoteChange]);
  useEffect(() => {
    onNodeLockRef.current = onNodeLock;
  }, [onNodeLock]);
  useEffect(() => {
    onNodeUnlockRef.current = onNodeUnlock;
  }, [onNodeUnlock]);
  useEffect(() => {
    onReconnectRef.current = onReconnect;
  }, [onReconnect]);

  useEffect(() => {
    supabaseRef.current.auth.getUser().then(({ data }) => {
      userIdRef.current = data.user?.id ?? null;
      setUserIdLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!storyId) {
      setConnectionStatus("disconnected");
      return;
    }
    // Must wait for userId before subscribing — otherwise an early echo of
    // our own broadcast can't be filtered out and gets applied as if it came
    // from someone else.
    if (!userIdLoaded) {
      setConnectionStatus("connecting");
      return;
    }
    if (channelRef.current) {
      void supabaseRef.current.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    setConnectionStatus("connecting");
    // Only the FIRST SUBSCRIBED after an actual drop should trigger
    // onReconnect's resync — the very first connect for this channel is
    // redundant with (and can race) the page's own initial load. Scoped to
    // this effect run, so switching canvasType resets it correctly too.
    let everConnected = false;
    let cancelled = false;
    const supabase = supabaseRef.current;
    const topic = `canvas-collab:${storyId}:${canvasType}`;

    const channel = supabase
      .channel(topic, { config: { private: true } })
      .on("broadcast", { event: "canvas-update" }, (payload) => {
        if (payload.payload?.userId === userIdRef.current) return;
        onRemoteChangeRef.current({
          nodes: payload.payload?.nodes ?? [],
          connections: payload.payload?.connections ?? [],
          userId: payload.payload?.userId ?? "remote",
          canvasType: payload.payload?.canvasType,
          delta: payload.payload?.delta,
        });
      })
      .on("broadcast", { event: "node-lock" }, (payload) => {
        if (payload.payload?.odataUserId === userIdRef.current) return;
        onNodeLockRef.current?.({
          nodeId: payload.payload?.nodeId,
          odataUserId: payload.payload?.odataUserId,
          username: payload.payload?.username,
          field: payload.payload?.field,
        });
      })
      .on("broadcast", { event: "node-unlock" }, (payload) => {
        if (payload.payload?.odataUserId === userIdRef.current) return;
        onNodeUnlockRef.current?.({ nodeId: payload.payload?.nodeId, odataUserId: payload.payload?.odataUserId });
      });
    const gaveUp = guardPrivateJoin(supabase, channel, topic, () => {
      if (channelRef.current === channel) channelRef.current = null;
    });

    channelRef.current = channel;
    void authorizeRealtime(supabase).then(() => {
      if (cancelled) return;
      channel.subscribe((status, err) => {
        if (cancelled) return;
        if (gaveUp(status, err)) {
          setConnectionStatus("disconnected");
          return;
        }
        if (status === "SUBSCRIBED") {
          setConnectionStatus("connected");
          if (everConnected) onReconnectRef.current?.();
          everConnected = true;
        } else if (status === "CLOSED" || status === "CHANNEL_ERROR") {
          setConnectionStatus("disconnected");
        } else {
          setConnectionStatus("connecting");
        }
      });
    });
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
      if (channelRef.current === channel) channelRef.current = null;
      setConnectionStatus("disconnected");
    };
  }, [storyId, canvasType, userIdLoaded]);

  // The whole board still goes out for older clients that only understand
  // that; ours read `delta` and touch only the cards it names.
  const broadcastChange = useCallback((nodes: StoryNode[], connections: StoryConnection[], extra?: { canvasType: string; delta: BoardDelta }) => {
    if (!channelRef.current) return;
    const payload = { nodes, connections, userId: userIdRef.current, ...extra };
    const bytes = JSON.stringify(payload).length;
    if (bytes > REALTIME_PAYLOAD_WARN_BYTES) {
      console.error(
        `Canvas broadcast is ${Math.round(bytes / 1024)}KB, at or over the Realtime message limit — collaborators won't receive it. Usually means a node is carrying inline image data instead of a storage path.`
      );
    }
    channelRef.current.send({ type: "broadcast", event: "canvas-update", payload }).catch((err) => {
      console.error("Broadcast error:", err);
    });
  }, []);

  const broadcastNodeLock = useCallback((nodeId: string, field: string, username: string) => {
    if (!channelRef.current || !userIdRef.current) return;
    channelRef.current.send({ type: "broadcast", event: "node-lock", payload: { nodeId, field, odataUserId: userIdRef.current, username } });
  }, []);

  const broadcastNodeUnlock = useCallback((nodeId: string) => {
    if (!channelRef.current || !userIdRef.current) return;
    channelRef.current.send({ type: "broadcast", event: "node-unlock", payload: { nodeId, odataUserId: userIdRef.current } });
  }, []);

  return { broadcastChange, broadcastNodeLock, broadcastNodeUnlock, connectionStatus };
}

export function useStoryCoordination(
  storyId: string | null,
  onSaveRequest?: () => void,
  onRoleChange?: (targetUserId: string, newRole: string) => void,
  onCollaboratorRemoved?: (targetUserId: string) => void,
  onCollaboratorsChanged?: () => void
) {
  const supabaseRef = useRef(createClient());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const userIdRef = useRef<string | null>(null);
  const [userIdLoaded, setUserIdLoaded] = useState(false);
  const onSaveRequestRef = useRef(onSaveRequest);
  const onRoleChangeRef = useRef(onRoleChange);
  const onCollaboratorRemovedRef = useRef(onCollaboratorRemoved);
  const onCollaboratorsChangedRef = useRef(onCollaboratorsChanged);

  useEffect(() => {
    onSaveRequestRef.current = onSaveRequest;
  }, [onSaveRequest]);
  useEffect(() => {
    onRoleChangeRef.current = onRoleChange;
  }, [onRoleChange]);
  useEffect(() => {
    onCollaboratorRemovedRef.current = onCollaboratorRemoved;
  }, [onCollaboratorRemoved]);
  useEffect(() => {
    onCollaboratorsChangedRef.current = onCollaboratorsChanged;
  }, [onCollaboratorsChanged]);

  useEffect(() => {
    supabaseRef.current.auth.getUser().then(({ data }) => {
      userIdRef.current = data.user?.id ?? null;
      setUserIdLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!storyId || !userIdLoaded) return;
    if (channelRef.current) {
      void supabaseRef.current.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    let cancelled = false;
    const supabase = supabaseRef.current;
    const topic = `story-coord:${storyId}`;
    const channel = supabase
      .channel(topic, { config: { private: true } })
      .on("broadcast", { event: "save-request" }, (payload) => {
        if (userIdRef.current && payload.payload?.userId === userIdRef.current) return;
        onSaveRequestRef.current?.();
      })
      .on("broadcast", { event: "role-change" }, (payload) => {
        if (payload.payload?.targetUserId === userIdRef.current) {
          onRoleChangeRef.current?.(payload.payload?.targetUserId, payload.payload?.newRole);
        }
      })
      .on("broadcast", { event: "collaborator-removed" }, (payload) => {
        if (payload.payload?.targetUserId === userIdRef.current) {
          onCollaboratorRemovedRef.current?.(payload.payload?.targetUserId);
        }
      })
      .on("broadcast", { event: "collaborators-changed" }, () => {
        onCollaboratorsChangedRef.current?.();
      });
    const gaveUp = guardPrivateJoin(supabase, channel, topic, () => {
      if (channelRef.current === channel) channelRef.current = null;
    });

    channelRef.current = channel;
    void authorizeRealtime(supabase).then(() => {
      if (!cancelled) channel.subscribe((status, err) => void gaveUp(status, err));
    });
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
      if (channelRef.current === channel) channelRef.current = null;
    };
  }, [storyId, userIdLoaded]);

  const broadcastSaveRequest = useCallback(() => {
    if (!channelRef.current || !userIdRef.current) return;
    channelRef.current.send({ type: "broadcast", event: "save-request", payload: { userId: userIdRef.current } });
  }, []);
  const broadcastRoleChange = useCallback((targetUserId: string, newRole: string) => {
    channelRef.current?.send({ type: "broadcast", event: "role-change", payload: { targetUserId, newRole, changedBy: userIdRef.current } });
  }, []);
  const broadcastCollaboratorRemoved = useCallback((targetUserId: string) => {
    channelRef.current?.send({ type: "broadcast", event: "collaborator-removed", payload: { targetUserId, removedBy: userIdRef.current } });
  }, []);
  const broadcastCollaboratorsChanged = useCallback(() => {
    channelRef.current?.send({ type: "broadcast", event: "collaborators-changed", payload: { changedBy: userIdRef.current } });
  }, []);

  return { broadcastSaveRequest, broadcastRoleChange, broadcastCollaboratorRemoved, broadcastCollaboratorsChanged };
}

// Who else is looking at this board right now — no cursor tracking, matching
// storycanvas's own tradeoff (removed there for performance).
export function usePresence(storyId: string | null, canvasType: string, username: string) {
  const supabaseRef = useRef(createClient());
  const [presenceState, setPresenceState] = useState<Record<string, PresenceState>>({});
  const channelRef = useRef<RealtimeChannel | null>(null);
  const userColorRef = useRef(randomColor());
  const currentUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!storyId) return;
    if (channelRef.current) {
      void supabaseRef.current.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    let channel: RealtimeChannel | null = null;
    let mounted = true;

    (async () => {
      const { data } = await supabaseRef.current.auth.getUser();
      if (!mounted) return;
      if (data.user) currentUserIdRef.current = data.user.id;

      await authorizeRealtime(supabaseRef.current);
      if (!mounted) return;
      const topic = `presence:${storyId}:${canvasType}`;
      channel = supabaseRef.current.channel(topic, { config: { private: true, presence: { key: "user" } } });
      const joined = channel;
      const gaveUp = guardPrivateJoin(supabaseRef.current, joined, topic, () => {
        if (channelRef.current === joined) channelRef.current = null;
        setPresenceState({});
      });

      function resync() {
        const state = channel!.presenceState();
        const next: Record<string, PresenceState> = {};
        Object.values(state).forEach((entries) => {
          const arr = entries as unknown as PresenceState[];
          if (arr.length > 0 && arr[0]!.odataUserId !== currentUserIdRef.current) next[arr[0]!.odataUserId] = arr[0]!;
        });
        setPresenceState(next);
      }

      channel
        .on("presence", { event: "sync" }, resync)
        .on("presence", { event: "join" }, resync)
        .on("presence", { event: "leave" }, resync)
        .subscribe(async (status, err) => {
          if (gaveUp(status, err)) return;
          if (status === "SUBSCRIBED" && data.user) {
            await channel!.track({ odataUserId: data.user.id, username: username || "Anonymous", color: userColorRef.current, lastSeen: Date.now() });
          }
        });

      channelRef.current = channel;
    })();

    const supabase = supabaseRef.current;
    return () => {
      mounted = false;
      setPresenceState({});
      if (channel) void supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [storyId, canvasType, username]);

  return { presenceState, userColor: userColorRef.current };
}
