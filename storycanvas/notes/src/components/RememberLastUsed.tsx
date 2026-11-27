"use client";
import { useEffect } from "react";
import { rememberLastUsed } from "@/lib/retention";

/** Notes the open story for "Continue writing" on bibliarch.com and the dashboard. */
export function RememberLastUsed({ storyId, title }: { storyId: string; title: string }) {
  useEffect(() => {
    rememberLastUsed("notes", `/notes/story/${encodeURIComponent(storyId)}`, title || "Untitled story");
  }, [storyId, title]);
  return null;
}
